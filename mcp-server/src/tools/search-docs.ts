import { query } from '../db/client';
import { getEmbedding } from '../embeddings';
import { formatSearchResults, SearchResult } from '../utils/formatting';

export interface SearchDocsArgs {
    query: string;
    category?: string;
    command_group?: string;
    limit?: number;
}

export async function searchDocs(args: SearchDocsArgs): Promise<string> {
    const { query: searchQuery, category, command_group, limit = 5 } = args;

    // Validate limit
    const resultLimit = Math.min(Math.max(1, limit), 20);

    try {
        // Get embedding for the query
        const embedding = await getEmbedding(searchQuery);
        const embeddingStr = `[${embedding.join(',')}]`;

        // Build the search query
        let sql = `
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
        `;

        const params: unknown[] = [embeddingStr];
        let paramIndex = 2;

        if (category) {
            sql += ` AND d.category = $${paramIndex}::doc_category`;
            params.push(category);
            paramIndex++;
        }

        if (command_group) {
            sql += ` AND d.command_group = $${paramIndex}::command_group`;
            params.push(command_group);
            paramIndex++;
        }

        sql += ` ORDER BY c.embedding <=> $1::vector LIMIT $${paramIndex}`;
        params.push(resultLimit);

        const results = await query<SearchResult>(sql, params);

        if (results.length === 0) {
            // Fall back to text search
            return await textSearch(searchQuery, category, command_group, resultLimit);
        }

        return formatSearchResults(results);

    } catch (error) {
        console.error('Search error:', error);
        // Fall back to text search
        return await textSearch(searchQuery, category, command_group, resultLimit);
    }
}

async function textSearch(
    searchQuery: string,
    category?: string,
    command_group?: string,
    limit: number = 5
): Promise<string> {
    let sql = `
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
        WHERE to_tsvector('english', c.content) @@ plainto_tsquery('english', $1)
    `;

    const params: unknown[] = [searchQuery];
    let paramIndex = 2;

    if (category) {
        sql += ` AND d.category = $${paramIndex}::doc_category`;
        params.push(category);
        paramIndex++;
    }

    if (command_group) {
        sql += ` AND d.command_group = $${paramIndex}::command_group`;
        params.push(command_group);
        paramIndex++;
    }

    sql += ` ORDER BY similarity DESC LIMIT $${paramIndex}`;
    params.push(limit);

    const results = await query<SearchResult>(sql, params);
    return formatSearchResults(results);
}
