import { encode } from 'gpt-tokenizer';
import { ParsedSection, Chunk, ChunkOptions } from './types';

const DEFAULT_OPTIONS: ChunkOptions = {
    maxTokens: 512,
    overlapTokens: 50,
    minChunkTokens: 100
};

export function chunkDocument(
    sections: ParsedSection[],
    fullCommand: string | null,
    options: Partial<ChunkOptions> = {}
): Chunk[] {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    const chunks: Chunk[] = [];

    // Group sections by type for smarter chunking
    const groupedSections = groupSectionsByType(sections);

    // Process each section type
    for (const [type, typeSections] of Object.entries(groupedSections)) {
        const typeChunks = chunkSectionType(type, typeSections, fullCommand, opts);
        chunks.push(...typeChunks);
    }

    return chunks;
}

function groupSectionsByType(sections: ParsedSection[]): Record<string, ParsedSection[]> {
    const grouped: Record<string, ParsedSection[]> = {};

    for (const section of sections) {
        if (!grouped[section.type]) {
            grouped[section.type] = [];
        }
        grouped[section.type].push(section);
    }

    return grouped;
}

function chunkSectionType(
    type: string,
    sections: ParsedSection[],
    fullCommand: string | null,
    opts: ChunkOptions
): Chunk[] {
    const chunks: Chunk[] = [];

    // Combine all content for this type
    const combinedContent = sections.map(s => s.content).join('\n\n');
    const headingPath = sections[0]?.headingPath || [];

    // Special handling for different section types
    switch (type) {
        case 'options':
            chunks.push(...chunkOptions(combinedContent, headingPath, fullCommand, opts));
            break;

        case 'example':
            chunks.push(...chunkExamples(combinedContent, headingPath, fullCommand, opts));
            break;

        default:
            chunks.push(...chunkWithOverlap(combinedContent, type, headingPath, fullCommand, opts));
    }

    return chunks;
}

function chunkOptions(
    content: string,
    headingPath: string[],
    fullCommand: string | null,
    opts: ChunkOptions
): Chunk[] {
    const chunks: Chunk[] = [];

    // Split on option patterns (--flag, -f)
    const optionPattern = /(?=\n--[a-z][-a-z]*|\n-[a-z]\s)/gi;
    const optionBlocks = content.split(optionPattern).filter(Boolean);

    let currentChunk = '';
    let currentTokens = 0;

    for (const block of optionBlocks) {
        const blockTokens = encode(block).length;

        if (currentTokens + blockTokens > opts.maxTokens && currentChunk) {
            // Save current chunk
            const chunkContent = fullCommand
                ? `Command: ${fullCommand}\n\nOptions:\n${currentChunk}`
                : currentChunk;

            chunks.push({
                content: chunkContent,
                chunkType: 'options',
                headingPath: [...headingPath, 'Options'],
                tokenCount: encode(chunkContent).length,
                metadata: { fullCommand }
            });
            currentChunk = '';
            currentTokens = 0;
        }

        currentChunk += block;
        currentTokens += blockTokens;
    }

    // Don't forget the last chunk
    if (currentChunk && currentTokens >= opts.minChunkTokens) {
        const chunkContent = fullCommand
            ? `Command: ${fullCommand}\n\nOptions:\n${currentChunk}`
            : currentChunk;

        chunks.push({
            content: chunkContent,
            chunkType: 'options',
            headingPath: [...headingPath, 'Options'],
            tokenCount: encode(chunkContent).length,
            metadata: { fullCommand }
        });
    } else if (currentChunk) {
        // Even if small, include it
        const chunkContent = fullCommand
            ? `Command: ${fullCommand}\n\nOptions:\n${currentChunk}`
            : currentChunk;

        chunks.push({
            content: chunkContent,
            chunkType: 'options',
            headingPath: [...headingPath, 'Options'],
            tokenCount: encode(chunkContent).length,
            metadata: { fullCommand }
        });
    }

    return chunks;
}

function chunkExamples(
    content: string,
    headingPath: string[],
    fullCommand: string | null,
    opts: ChunkOptions
): Chunk[] {
    const chunks: Chunk[] = [];

    // Split on example boundaries (code blocks or numbered examples)
    const examplePattern = /(?=```|Example \d+|#{2,}\s*Example)/gi;
    const examples = content.split(examplePattern).filter(Boolean);

    let currentExample = '';
    let exampleIndex = 0;

    for (const example of examples) {
        const trimmedExample = example.trim();
        if (!trimmedExample) continue;

        const tokens = encode(trimmedExample).length;

        // If example is too large, split it
        if (tokens > opts.maxTokens) {
            // First, flush any accumulated content
            if (currentExample) {
                const chunkContent = fullCommand
                    ? `Command: ${fullCommand}\n\nExample:\n${currentExample}`
                    : currentExample;

                chunks.push({
                    content: chunkContent,
                    chunkType: 'example',
                    headingPath: [...headingPath, 'Examples'],
                    tokenCount: encode(chunkContent).length,
                    metadata: { fullCommand, exampleIndex: exampleIndex++ }
                });
                currentExample = '';
            }

            // Split large example
            const splitChunks = chunkWithOverlap(trimmedExample, 'example', headingPath, fullCommand, opts);
            chunks.push(...splitChunks);
        } else if (tokens >= opts.minChunkTokens) {
            // Flush accumulated and add this one
            if (currentExample) {
                const chunkContent = fullCommand
                    ? `Command: ${fullCommand}\n\nExample:\n${currentExample}`
                    : currentExample;

                chunks.push({
                    content: chunkContent,
                    chunkType: 'example',
                    headingPath: [...headingPath, 'Examples'],
                    tokenCount: encode(chunkContent).length,
                    metadata: { fullCommand, exampleIndex: exampleIndex++ }
                });
                currentExample = '';
            }

            const chunkContent = fullCommand
                ? `Command: ${fullCommand}\n\nExample:\n${trimmedExample}`
                : trimmedExample;

            chunks.push({
                content: chunkContent,
                chunkType: 'example',
                headingPath: [...headingPath, 'Examples'],
                tokenCount: encode(chunkContent).length,
                metadata: { fullCommand, exampleIndex: exampleIndex++ }
            });
        } else {
            // Accumulate small examples
            currentExample += (currentExample ? '\n\n' : '') + trimmedExample;

            // Check if accumulated is now large enough
            const accumulatedTokens = encode(currentExample).length;
            if (accumulatedTokens >= opts.maxTokens) {
                const chunkContent = fullCommand
                    ? `Command: ${fullCommand}\n\nExample:\n${currentExample}`
                    : currentExample;

                chunks.push({
                    content: chunkContent,
                    chunkType: 'example',
                    headingPath: [...headingPath, 'Examples'],
                    tokenCount: encode(chunkContent).length,
                    metadata: { fullCommand, exampleIndex: exampleIndex++ }
                });
                currentExample = '';
            }
        }
    }

    // Flush remaining
    if (currentExample) {
        const chunkContent = fullCommand
            ? `Command: ${fullCommand}\n\nExample:\n${currentExample}`
            : currentExample;

        chunks.push({
            content: chunkContent,
            chunkType: 'example',
            headingPath: [...headingPath, 'Examples'],
            tokenCount: encode(chunkContent).length,
            metadata: { fullCommand, exampleIndex: exampleIndex++ }
        });
    }

    return chunks;
}

function chunkWithOverlap(
    content: string,
    type: string,
    headingPath: string[],
    fullCommand: string | null,
    opts: ChunkOptions
): Chunk[] {
    const chunks: Chunk[] = [];
    const contextPrefix = fullCommand ? `Command: ${fullCommand}\n\n` : '';
    const prefixTokens = encode(contextPrefix).length;
    const effectiveMaxTokens = opts.maxTokens - prefixTokens;

    // Split content into paragraphs for better chunking
    const paragraphs = content.split(/\n\n+/);
    let currentChunk = '';
    let currentTokens = 0;
    let chunkIndex = 0;

    for (const paragraph of paragraphs) {
        const paragraphTokens = encode(paragraph).length;

        // If single paragraph is too large, split by sentences
        if (paragraphTokens > effectiveMaxTokens) {
            // Flush current chunk first
            if (currentChunk) {
                chunks.push({
                    content: contextPrefix + currentChunk,
                    chunkType: type,
                    headingPath,
                    tokenCount: currentTokens + prefixTokens,
                    metadata: { fullCommand, chunkIndex: chunkIndex++ }
                });
                currentChunk = '';
                currentTokens = 0;
            }

            // Split large paragraph by sentences
            const sentences = paragraph.match(/[^.!?]+[.!?]+/g) || [paragraph];
            for (const sentence of sentences) {
                const sentenceTokens = encode(sentence).length;

                if (currentTokens + sentenceTokens > effectiveMaxTokens && currentChunk) {
                    chunks.push({
                        content: contextPrefix + currentChunk,
                        chunkType: type,
                        headingPath,
                        tokenCount: currentTokens + prefixTokens,
                        metadata: { fullCommand, chunkIndex: chunkIndex++ }
                    });
                    currentChunk = '';
                    currentTokens = 0;
                }

                currentChunk += (currentChunk ? ' ' : '') + sentence.trim();
                currentTokens += sentenceTokens;
            }
        } else if (currentTokens + paragraphTokens > effectiveMaxTokens) {
            // Would exceed limit, flush current chunk
            if (currentChunk) {
                chunks.push({
                    content: contextPrefix + currentChunk,
                    chunkType: type,
                    headingPath,
                    tokenCount: currentTokens + prefixTokens,
                    metadata: { fullCommand, chunkIndex: chunkIndex++ }
                });
            }
            currentChunk = paragraph;
            currentTokens = paragraphTokens;
        } else {
            // Add to current chunk
            currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
            currentTokens += paragraphTokens;
        }
    }

    // Flush remaining content
    if (currentChunk && currentTokens >= opts.minChunkTokens) {
        chunks.push({
            content: contextPrefix + currentChunk,
            chunkType: type,
            headingPath,
            tokenCount: currentTokens + prefixTokens,
            metadata: { fullCommand, chunkIndex: chunkIndex++ }
        });
    } else if (currentChunk) {
        // Include even small chunks
        chunks.push({
            content: contextPrefix + currentChunk,
            chunkType: type,
            headingPath,
            tokenCount: currentTokens + prefixTokens,
            metadata: { fullCommand, chunkIndex: chunkIndex++ }
        });
    }

    return chunks;
}
