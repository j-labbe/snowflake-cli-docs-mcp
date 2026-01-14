export type DocCategory =
    | 'overview'
    | 'installation'
    | 'configuration'
    | 'command_reference'
    | 'guide'
    | 'tutorial'
    | 'release_notes'
    | 'troubleshooting';

export type CommandGroup =
    | 'snow'
    | 'app'
    | 'connection'
    | 'cortex'
    | 'git'
    | 'notebook'
    | 'object'
    | 'snowpark'
    | 'spcs'
    | 'sql'
    | 'stage'
    | 'streamlit'
    | 'helpers'
    | 'logs'
    | 'bootstrap';

export interface CrawlResult {
    url: string;
    title: string;
    html: string;
    links: string[];
}

export interface ParsedSection {
    heading: string;
    headingPath: string[];
    content: string;
    type: 'synopsis' | 'description' | 'syntax' | 'arguments' | 'options' | 'example' | 'usage_notes' | 'other';
}

export interface ParsedDocument {
    url: string;
    title: string;
    category: DocCategory;
    commandGroup: CommandGroup | null;
    parentCommand: string | null;
    fullCommand: string | null;
    markdown: string;
    synopsis: string | null;
    syntax: string | null;
    sections: ParsedSection[];
}

export interface Chunk {
    content: string;
    chunkType: string;
    headingPath: string[];
    tokenCount: number;
    metadata: Record<string, unknown>;
}

export interface ChunkOptions {
    maxTokens: number;
    overlapTokens: number;
    minChunkTokens: number;
}

export interface DocumentRecord {
    id: string;
    url: string;
    title: string;
    category: DocCategory;
    commandGroup: CommandGroup | null;
    parentCommand: string | null;
    fullCommand: string | null;
    rawContent: string;
    contentHash: string;
}

export interface ChunkRecord {
    id: string;
    documentId: string;
    chunkIndex: number;
    chunkType: string;
    headingPath: string[];
    content: string;
    embedding: number[] | null;
    tokenCount: number;
    metadata: Record<string, unknown>;
}

export interface CommandRecord {
    id: string;
    fullCommand: string;
    commandGroup: CommandGroup;
    parentCommand: string | null;
    synopsis: string | null;
    syntax: string | null;
    documentId: string;
    optionsCount: number;
    hasExamples: boolean;
}
