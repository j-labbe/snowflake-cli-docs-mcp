import * as cheerio from 'cheerio';
import type { AnyNode, Element as CheerioElement } from 'domhandler';
import TurndownService from 'turndown';
import { DocCategory, CommandGroup, ParsedDocument, ParsedSection } from './types';

export class SnowflakeDocParser {
    private turndown: TurndownService;

    constructor() {
        this.turndown = new TurndownService({
            headingStyle: 'atx',
            codeBlockStyle: 'fenced'
        });

        // Preserve code blocks
        this.turndown.addRule('codeBlocks', {
            filter: ['pre'],
            replacement: (_content, node) => {
                const code = node.textContent || '';
                return `\n\`\`\`\n${code}\n\`\`\`\n`;
            }
        });

        // Handle inline code
        this.turndown.addRule('inlineCode', {
            filter: ['code'],
            replacement: (content) => {
                if (content.includes('\n')) {
                    return `\`\`\`\n${content}\n\`\`\``;
                }
                return `\`${content}\``;
            }
        });

        // Handle tables better
        this.turndown.addRule('tables', {
            filter: ['table'],
            replacement: (_content, node) => {
                return this.convertTableToMarkdown(node);
            }
        });
    }

    private convertTableToMarkdown(table: TurndownService.Node): string {
        const $ = cheerio.load((table as unknown as { outerHTML?: string }).outerHTML || '');
        const rows: string[][] = [];

        $('tr').each((_, row) => {
            const cells: string[] = [];
            $(row).find('th, td').each((_, cell) => {
                cells.push($(cell).text().trim().replace(/\|/g, '\\|'));
            });
            if (cells.length > 0) {
                rows.push(cells);
            }
        });

        if (rows.length === 0) return '';

        const maxCols = Math.max(...rows.map(r => r.length));
        const normalizedRows = rows.map(row => {
            while (row.length < maxCols) row.push('');
            return row;
        });

        let markdown = '\n';
        markdown += '| ' + normalizedRows[0].join(' | ') + ' |\n';
        markdown += '| ' + normalizedRows[0].map(() => '---').join(' | ') + ' |\n';

        for (let i = 1; i < normalizedRows.length; i++) {
            markdown += '| ' + normalizedRows[i].join(' | ') + ' |\n';
        }

        return markdown + '\n';
    }

    parse(url: string, html: string): ParsedDocument {
        const $ = cheerio.load(html);

        // Remove navigation, headers, footers, and other non-content elements
        $('nav, header, footer, .sidebar, .toc, script, style, .breadcrumb, .feedback, .edit-page, .prev-next').remove();

        // Get main content
        const mainContent = $('article, .main-content, [role="main"], main').first();
        const title = $('h1').first().text().trim() || $('title').text().trim().split('|')[0].trim();

        // Determine category and command info
        const { category, commandGroup, parentCommand, fullCommand } = this.categorize(url, title, $);

        // Convert to markdown
        const markdown = this.turndown.turndown(mainContent.html() || '');

        // Parse sections
        const sections = this.parseSections($, mainContent);

        // Extract synopsis and syntax for commands
        const synopsis = this.extractSynopsis(sections);
        const syntax = this.extractSyntax(sections);

        return {
            url,
            title,
            category,
            commandGroup,
            parentCommand,
            fullCommand,
            markdown,
            synopsis,
            syntax,
            sections
        };
    }

    private categorize(url: string, _title: string, _$: cheerio.CheerioAPI): {
        category: DocCategory;
        commandGroup: CommandGroup | null;
        parentCommand: string | null;
        fullCommand: string | null;
    } {
        let category: DocCategory = 'guide';
        let commandGroup: CommandGroup | null = null;
        let parentCommand: string | null = null;
        let fullCommand: string | null = null;

        if (url.includes('/command-reference/')) {
            category = 'command_reference';

            // Extract command info from URL
            const commandMatch = url.match(/command-reference\/([^\/]+)\/([^\/]+)/);
            if (commandMatch) {
                const groupPart = commandMatch[1];
                const subcommand = commandMatch[2];

                // Map URL group to command group
                const groupMapping: Record<string, CommandGroup> = {
                    'native-apps-commands': 'app',
                    'stage-commands': 'stage',
                    'sql-commands': 'sql',
                    'snowpark-commands': 'snowpark',
                    'spcs-commands': 'spcs',
                    'git-commands': 'git',
                    'object-commands': 'object',
                    'connection-commands': 'connection',
                    'notebook-commands': 'notebook',
                    'streamlit-commands': 'streamlit',
                    'cortex-commands': 'cortex',
                    'helpers-commands': 'helpers',
                    'logs-commands': 'logs',
                    'bootstrap-commands': 'bootstrap',
                };

                commandGroup = groupMapping[groupPart] || null;

                if (commandGroup) {
                    if (commandGroup === 'app') {
                        parentCommand = 'snow app';
                        fullCommand = `snow app ${subcommand.replace(/-/g, ' ')}`;
                    } else {
                        parentCommand = `snow ${commandGroup}`;
                        fullCommand = `snow ${commandGroup} ${subcommand.replace(/-/g, ' ')}`;
                    }
                }
            }

            // Check for base command pages
            if (url.includes('/command-reference/snow')) {
                commandGroup = 'snow';
                fullCommand = 'snow';
            }
        } else if (url.includes('/installation/')) {
            category = 'installation';
        } else if (url.includes('/connecting/') || url.includes('/configure')) {
            category = 'configuration';
        } else if (url.includes('/introduction/') || url.includes('/index')) {
            category = 'overview';
        } else if (url.includes('/release-notes/') || url.includes('/release_notes/')) {
            category = 'release_notes';
        } else if (url.includes('/tutorial')) {
            category = 'tutorial';
        } else if (url.includes('/troubleshoot')) {
            category = 'troubleshooting';
        }

        return { category, commandGroup, parentCommand, fullCommand };
    }

    private parseSections($: cheerio.CheerioAPI, content: cheerio.Cheerio<CheerioElement>): ParsedSection[] {
        const sections: ParsedSection[] = [];
        const headingStack: string[] = [];
        let currentContent: string[] = [];
        let currentHeading = 'Overview';

        const flushSection = () => {
            if (currentContent.length > 0) {
                const combinedContent = currentContent.join('\n\n').trim();
                if (combinedContent) {
                    sections.push({
                        heading: currentHeading,
                        headingPath: [...headingStack],
                        content: combinedContent,
                        type: this.determineSectionType(currentHeading)
                    });
                }
                currentContent = [];
            }
        };

        content.find('h1, h2, h3, h4, p, pre, ul, ol, table, div.highlight').each((_, elem) => {
            const $elem = $(elem);
            const tagName = (elem as CheerioElement).tagName?.toLowerCase() || '';

            if (tagName.match(/^h[1-4]$/)) {
                flushSection();

                const level = parseInt(tagName[1]);
                const heading = $elem.text().trim();

                // Update heading stack
                headingStack.length = level - 1;
                headingStack.push(heading);
                currentHeading = heading;

            } else {
                // Content element
                const elemHtml = $elem.html();
                if (elemHtml) {
                    const markdown = this.turndown.turndown(elemHtml);
                    if (markdown.trim()) {
                        currentContent.push(markdown.trim());
                    }
                }
            }
        });

        // Flush any remaining content
        flushSection();

        return sections;
    }

    private determineSectionType(heading: string): ParsedSection['type'] {
        const h = heading.toLowerCase();

        if (h.includes('syntax') || h === 'usage') return 'syntax';
        if (h.includes('synopsis') || h === 'description' || h === 'overview') return 'description';
        if (h.includes('argument') || h === 'arguments') return 'arguments';
        if (h.includes('option') || h.includes('parameter') || h.includes('flag')) return 'options';
        if (h.includes('example')) return 'example';
        if (h.includes('usage note') || h.includes('notes') || h.includes('important')) return 'usage_notes';

        return 'other';
    }

    private extractSynopsis(sections: ParsedSection[]): string | null {
        const descSection = sections.find(s =>
            s.type === 'description' ||
            s.heading.toLowerCase() === 'overview' ||
            s.heading.toLowerCase() === 'synopsis'
        );

        if (descSection) {
            // Take first paragraph, limited to 300 chars
            const firstPara = descSection.content.split('\n\n')[0];
            return firstPara.slice(0, 300);
        }
        return null;
    }

    private extractSyntax(sections: ParsedSection[]): string | null {
        const syntaxSection = sections.find(s =>
            s.type === 'syntax' ||
            s.heading.toLowerCase().includes('syntax')
        );

        if (syntaxSection) {
            // Look for code block in syntax section
            const codeMatch = syntaxSection.content.match(/```[\s\S]*?```/);
            if (codeMatch) {
                return codeMatch[0];
            }
            return syntaxSection.content.slice(0, 500);
        }
        return null;
    }
}
