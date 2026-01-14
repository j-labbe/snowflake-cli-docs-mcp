export interface SearchResult {
    chunk_id: string;
    document_id: string;
    document_title: string;
    document_url: string;
    full_command: string | null;
    chunk_type: string;
    heading_path: string[];
    content: string;
    similarity: number;
}

export interface CommandDetail {
    command: string;
    synopsis: string | null;
    syntax: string | null;
    chunk_type: string;
    content: string;
    heading_path: string[];
}

export interface CommandSummary {
    full_command: string;
    synopsis: string | null;
    command_group: string;
    has_examples: boolean;
}

export function formatSearchResults(results: SearchResult[]): string {
    if (results.length === 0) {
        return 'No results found.';
    }

    const formatted = results.map((r, i) => {
        const header = r.full_command
            ? `### ${i + 1}. ${r.document_title} (${r.full_command})`
            : `### ${i + 1}. ${r.document_title}`;

        const metadata = [
            `**Relevance:** ${(r.similarity * 100).toFixed(1)}%`,
            `**Type:** ${r.chunk_type}`,
            `**URL:** ${r.document_url}`
        ].join(' | ');

        return `${header}\n${metadata}\n\n${r.content}`;
    });

    return formatted.join('\n\n---\n\n');
}

export function formatCommandHelp(details: CommandDetail[]): string {
    if (details.length === 0) {
        return 'Command not found.';
    }

    const command = details[0].command;
    const synopsis = details[0].synopsis;
    const syntax = details[0].syntax;

    let output = `# ${command}\n\n`;

    if (synopsis) {
        output += `${synopsis}\n\n`;
    }

    if (syntax) {
        output += `## Syntax\n\n${syntax}\n\n`;
    }

    // Group by chunk type
    const byType: Record<string, CommandDetail[]> = {};
    for (const detail of details) {
        if (!byType[detail.chunk_type]) {
            byType[detail.chunk_type] = [];
        }
        byType[detail.chunk_type].push(detail);
    }

    // Output in logical order
    const typeOrder = ['description', 'arguments', 'options', 'example', 'usage_notes', 'other'];

    for (const type of typeOrder) {
        const typeDetails = byType[type];
        if (!typeDetails) continue;

        const typeName = type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ');
        output += `## ${typeName}\n\n`;

        for (const detail of typeDetails) {
            output += `${detail.content}\n\n`;
        }
    }

    return output.trim();
}

export function formatCommandList(commands: CommandSummary[], groupBy: boolean = true): string {
    if (commands.length === 0) {
        return 'No commands found.';
    }

    if (!groupBy) {
        return commands.map(c => {
            const line = `- \`${c.full_command}\``;
            return c.synopsis ? `${line}: ${c.synopsis}` : line;
        }).join('\n');
    }

    // Group by command_group
    const groups: Record<string, CommandSummary[]> = {};
    for (const cmd of commands) {
        if (!groups[cmd.command_group]) {
            groups[cmd.command_group] = [];
        }
        groups[cmd.command_group].push(cmd);
    }

    const output: string[] = [];
    for (const [group, cmds] of Object.entries(groups).sort()) {
        output.push(`## snow ${group}\n`);

        for (const cmd of cmds.sort((a, b) => a.full_command.localeCompare(b.full_command))) {
            const line = `- \`${cmd.full_command}\``;
            const entry = cmd.synopsis ? `${line}: ${cmd.synopsis}` : line;
            const examples = cmd.has_examples ? ' (has examples)' : '';
            output.push(entry + examples);
        }

        output.push('');
    }

    return output.join('\n');
}

export function formatExamples(results: SearchResult[]): string {
    if (results.length === 0) {
        return 'No examples found.';
    }

    const formatted = results.map((r, i) => {
        const header = r.full_command
            ? `### Example ${i + 1}: ${r.full_command}`
            : `### Example ${i + 1}: ${r.document_title}`;

        return `${header}\n\n${r.content}`;
    });

    return formatted.join('\n\n---\n\n');
}
