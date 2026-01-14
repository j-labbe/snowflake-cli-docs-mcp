import { query } from '../db/client';
import { getEmbedding } from '../embeddings';
import { formatExamples, SearchResult } from '../utils/formatting';

export interface GetExamplesArgs {
    topic: string;
    limit?: number;
}

export async function getExamples(args: GetExamplesArgs): Promise<string> {
    const { topic, limit = 5 } = args;

    // Validate limit
    const resultLimit = Math.min(Math.max(1, limit), 20);

    // First, check if topic is a specific command
    const normalizedTopic = topic.toLowerCase().trim().replace(/\s+/g, ' ');

    const commandExamples = await query<SearchResult>(`
        SELECT
            c.id AS chunk_id,
            c.document_id,
            d.title AS document_title,
            d.url AS document_url,
            d.full_command,
            c.chunk_type,
            c.heading_path,
            c.content,
            1.0 AS similarity
        FROM chunks c
        JOIN documents d ON c.document_id = d.id
        WHERE LOWER(d.full_command) = $1
          AND c.chunk_type = 'example'
        ORDER BY c.chunk_index
        LIMIT $2
    `, [normalizedTopic, resultLimit]);

    if (commandExamples.length > 0) {
        return formatExamples(commandExamples);
    }

    // Try semantic search for examples
    try {
        const embedding = await getEmbedding(`${topic} example usage`);
        const embeddingStr = `[${embedding.join(',')}]`;

        const results = await query<SearchResult>(`
            SELECT
                c.id AS chunk_id,
                c.document_id,
                d.title AS document_title,
                d.url AS document_url,
                d.full_command,
                c.chunk_type,
                c.heading_path,
                c.content,
                1 - (c.embedding <=> $1::vector) AS similarity
            FROM chunks c
            JOIN documents d ON c.document_id = d.id
            WHERE c.embedding IS NOT NULL
              AND c.chunk_type = 'example'
            ORDER BY c.embedding <=> $1::vector
            LIMIT $2
        `, [embeddingStr, resultLimit]);

        if (results.length > 0) {
            return formatExamples(results);
        }
    } catch (error) {
        console.error('Embedding search failed, falling back to text search:', error);
    }

    // Fall back to text search
    const textResults = await query<SearchResult>(`
        SELECT
            c.id AS chunk_id,
            c.document_id,
            d.title AS document_title,
            d.url AS document_url,
            d.full_command,
            c.chunk_type,
            c.heading_path,
            c.content,
            ts_rank(to_tsvector('english', c.content), plainto_tsquery('english', $1)) AS similarity
        FROM chunks c
        JOIN documents d ON c.document_id = d.id
        WHERE c.chunk_type = 'example'
          AND to_tsvector('english', c.content) @@ plainto_tsquery('english', $1)
        ORDER BY similarity DESC
        LIMIT $2
    `, [topic, resultLimit]);

    if (textResults.length > 0) {
        return formatExamples(textResults);
    }

    return `No examples found for "${topic}". Try searching with different keywords or use search_snowflake_cli_docs for broader results.`;
}
