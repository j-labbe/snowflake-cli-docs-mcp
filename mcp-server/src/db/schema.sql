-- Enable extensions
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Document categories enum
CREATE TYPE doc_category AS ENUM (
    'overview',
    'installation',
    'configuration',
    'command_reference',
    'guide',
    'tutorial',
    'release_notes',
    'troubleshooting'
);

-- Command groups for organization
CREATE TYPE command_group AS ENUM (
    'snow',
    'app',
    'connection',
    'cortex',
    'git',
    'notebook',
    'object',
    'snowpark',
    'spcs',
    'sql',
    'stage',
    'streamlit',
    'helpers',
    'logs',
    'bootstrap'
);

-- Main documents table (one row per page)
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    url VARCHAR(500) UNIQUE NOT NULL,
    title VARCHAR(500) NOT NULL,
    category doc_category NOT NULL,
    command_group command_group,
    parent_command VARCHAR(100),
    full_command VARCHAR(200),
    raw_content TEXT NOT NULL,
    last_scraped TIMESTAMP DEFAULT NOW(),
    content_hash VARCHAR(64),
    metadata JSONB DEFAULT '{}'
);

-- Chunks table (multiple per document)
CREATE TABLE chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    chunk_type VARCHAR(50) NOT NULL,
    heading_path TEXT[],
    content TEXT NOT NULL,
    embedding vector(768),
    token_count INTEGER,
    metadata JSONB DEFAULT '{}',
    UNIQUE(document_id, chunk_index)
);

-- Command quick reference table (denormalized for fast lookups)
CREATE TABLE commands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_command VARCHAR(200) UNIQUE NOT NULL,
    command_group command_group NOT NULL,
    parent_command VARCHAR(100),
    synopsis TEXT,
    syntax TEXT,
    document_id UUID REFERENCES documents(id),
    options_count INTEGER DEFAULT 0,
    has_examples BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Create indexes
CREATE INDEX idx_chunks_embedding ON chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_chunks_document ON chunks(document_id);
CREATE INDEX idx_chunks_type ON chunks(chunk_type);
CREATE INDEX idx_documents_category ON documents(category);
CREATE INDEX idx_documents_command_group ON documents(command_group);
CREATE INDEX idx_documents_full_command ON documents(full_command);
CREATE INDEX idx_commands_group ON commands(command_group);
CREATE INDEX idx_commands_parent ON commands(parent_command);

-- Full text search index
CREATE INDEX idx_chunks_content_fts ON chunks USING gin(to_tsvector('english', content));

-- Similarity search function
CREATE OR REPLACE FUNCTION search_chunks(
    query_embedding vector(768),
    match_count INT DEFAULT 5,
    filter_category doc_category DEFAULT NULL,
    filter_command_group command_group DEFAULT NULL,
    filter_chunk_type VARCHAR(50) DEFAULT NULL
)
RETURNS TABLE (
    chunk_id UUID,
    document_id UUID,
    document_title VARCHAR(500),
    document_url VARCHAR(500),
    full_command VARCHAR(200),
    chunk_type VARCHAR(50),
    heading_path TEXT[],
    content TEXT,
    similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        c.id AS chunk_id,
        c.document_id,
        d.title AS document_title,
        d.url AS document_url,
        d.full_command,
        c.chunk_type,
        c.heading_path,
        c.content,
        1 - (c.embedding <=> query_embedding) AS similarity
    FROM chunks c
    JOIN documents d ON c.document_id = d.id
    WHERE
        c.embedding IS NOT NULL
        AND (filter_category IS NULL OR d.category = filter_category)
        AND (filter_command_group IS NULL OR d.command_group = filter_command_group)
        AND (filter_chunk_type IS NULL OR c.chunk_type = filter_chunk_type)
    ORDER BY c.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

-- Get command with all its chunks
CREATE OR REPLACE FUNCTION get_command_details(cmd VARCHAR(200))
RETURNS TABLE (
    command VARCHAR(200),
    synopsis TEXT,
    syntax TEXT,
    chunk_type VARCHAR(50),
    content TEXT,
    heading_path TEXT[]
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT
        d.full_command AS command,
        cmd_ref.synopsis,
        cmd_ref.syntax,
        c.chunk_type,
        c.content,
        c.heading_path
    FROM documents d
    JOIN chunks c ON c.document_id = d.id
    LEFT JOIN commands cmd_ref ON cmd_ref.document_id = d.id
    WHERE d.full_command = cmd
    ORDER BY c.chunk_index;
END;
$$;
