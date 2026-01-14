import { Pool } from 'pg';
import * as crypto from 'crypto';
import { SnowflakeCLICrawler } from './crawler';
import { SnowflakeDocParser } from './parser';
import { chunkDocument } from './chunker';
import { ParsedDocument, Chunk, CommandGroup } from './types';

// Configuration from environment
const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/snowflake_docs';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'nomic-embed-text';
const RATE_LIMIT_MS = parseInt(process.env.SCRAPE_RATE_LIMIT_MS || '500', 10);
const MAX_PAGES = parseInt(process.env.SCRAPE_MAX_PAGES || '500', 10);

// Database pool
const pool = new Pool({
    connectionString: DATABASE_URL,
});

async function getEmbedding(text: string): Promise<number[]> {
    const response = await fetch(`${OLLAMA_URL}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: OLLAMA_MODEL,
            prompt: text
        })
    });

    if (!response.ok) {
        throw new Error(`Ollama embedding failed: ${response.statusText}`);
    }

    const data = await response.json() as { embedding: number[] };
    return data.embedding;
}

async function waitForOllama(): Promise<void> {
    console.log('Waiting for Ollama to be ready...');
    const maxRetries = 30;
    let retries = 0;

    while (retries < maxRetries) {
        try {
            const response = await fetch(`${OLLAMA_URL}/api/tags`);
            if (response.ok) {
                console.log('Ollama is ready');

                // Check if model is available
                const data = await response.json() as { models: Array<{ name: string }> };
                const hasModel = data.models?.some(m => m.name.includes(OLLAMA_MODEL));

                if (!hasModel) {
                    console.log(`Pulling model ${OLLAMA_MODEL}...`);
                    const pullResponse = await fetch(`${OLLAMA_URL}/api/pull`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: OLLAMA_MODEL })
                    });

                    if (!pullResponse.ok) {
                        throw new Error(`Failed to pull model: ${pullResponse.statusText}`);
                    }

                    // Wait for model to be pulled (stream response)
                    const reader = pullResponse.body?.getReader();
                    if (reader) {
                        while (true) {
                            const { done } = await reader.read();
                            if (done) break;
                        }
                    }
                    console.log(`Model ${OLLAMA_MODEL} is ready`);
                }

                return;
            }
        } catch {
            // Ignore errors, retry
        }

        retries++;
        await new Promise(resolve => setTimeout(resolve, 2000));
    }

    throw new Error('Ollama did not become ready in time');
}

async function waitForDatabase(): Promise<void> {
    console.log('Waiting for database to be ready...');
    const maxRetries = 30;
    let retries = 0;

    while (retries < maxRetries) {
        try {
            const client = await pool.connect();
            await client.query('SELECT 1');
            client.release();
            console.log('Database is ready');
            return;
        } catch {
            retries++;
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
    }

    throw new Error('Database did not become ready in time');
}

async function saveDocument(doc: ParsedDocument): Promise<string> {
    const contentHash = crypto.createHash('sha256').update(doc.markdown).digest('hex');

    const result = await pool.query(
        `INSERT INTO documents (url, title, category, command_group, parent_command, full_command, raw_content, content_hash, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (url) DO UPDATE SET
           title = EXCLUDED.title,
           category = EXCLUDED.category,
           command_group = EXCLUDED.command_group,
           parent_command = EXCLUDED.parent_command,
           full_command = EXCLUDED.full_command,
           raw_content = EXCLUDED.raw_content,
           content_hash = EXCLUDED.content_hash,
           metadata = EXCLUDED.metadata,
           last_scraped = NOW()
         RETURNING id`,
        [
            doc.url,
            doc.title,
            doc.category,
            doc.commandGroup,
            doc.parentCommand,
            doc.fullCommand,
            doc.markdown,
            contentHash,
            JSON.stringify({ synopsis: doc.synopsis, syntax: doc.syntax })
        ]
    );

    return result.rows[0].id;
}

async function saveChunks(documentId: string, chunks: Chunk[]): Promise<void> {
    // Delete existing chunks for this document
    await pool.query('DELETE FROM chunks WHERE document_id = $1', [documentId]);

    for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];

        console.log(`  Generating embedding for chunk ${i + 1}/${chunks.length}...`);
        let embedding: number[] | null = null;

        try {
            embedding = await getEmbedding(chunk.content);
        } catch (error) {
            console.error(`  Failed to generate embedding for chunk ${i + 1}:`, error);
        }

        await pool.query(
            `INSERT INTO chunks (document_id, chunk_index, chunk_type, heading_path, content, embedding, token_count, metadata)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
                documentId,
                i,
                chunk.chunkType,
                chunk.headingPath,
                chunk.content,
                embedding ? `[${embedding.join(',')}]` : null,
                chunk.tokenCount,
                JSON.stringify(chunk.metadata)
            ]
        );
    }
}

async function saveCommand(doc: ParsedDocument, documentId: string, chunks: Chunk[]): Promise<void> {
    if (!doc.fullCommand || !doc.commandGroup) return;

    const optionsCount = chunks.filter(c => c.chunkType === 'options').length;
    const hasExamples = chunks.some(c => c.chunkType === 'example');

    await pool.query(
        `INSERT INTO commands (full_command, command_group, parent_command, synopsis, syntax, document_id, options_count, has_examples)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (full_command) DO UPDATE SET
           command_group = EXCLUDED.command_group,
           parent_command = EXCLUDED.parent_command,
           synopsis = EXCLUDED.synopsis,
           syntax = EXCLUDED.syntax,
           document_id = EXCLUDED.document_id,
           options_count = EXCLUDED.options_count,
           has_examples = EXCLUDED.has_examples`,
        [
            doc.fullCommand,
            doc.commandGroup,
            doc.parentCommand,
            doc.synopsis,
            doc.syntax,
            documentId,
            optionsCount,
            hasExamples
        ]
    );
}

async function main(): Promise<void> {
    console.log('=== Snowflake CLI Documentation Scraper ===\n');

    // Wait for services
    await waitForDatabase();
    await waitForOllama();

    // Initialize crawler and parser
    const crawler = new SnowflakeCLICrawler(RATE_LIMIT_MS);
    const parser = new SnowflakeDocParser();

    try {
        await crawler.init();

        // Crawl all pages
        console.log('\n--- Crawling Documentation ---\n');
        const pages = await crawler.crawl(MAX_PAGES);
        console.log(`\nCrawled ${pages.length} pages\n`);

        // Process each page
        console.log('--- Processing Documents ---\n');
        let processed = 0;
        let errors = 0;

        for (const page of pages) {
            try {
                console.log(`[${processed + 1}/${pages.length}] Processing: ${page.title}`);

                // Parse the HTML
                const doc = parser.parse(page.url, page.html);

                // Create chunks
                const chunks = chunkDocument(doc.sections, doc.fullCommand);
                console.log(`  Created ${chunks.length} chunks`);

                // Save document
                const documentId = await saveDocument(doc);

                // Save chunks with embeddings
                await saveChunks(documentId, chunks);

                // Save command reference if applicable
                if (doc.fullCommand) {
                    await saveCommand(doc, documentId, chunks);
                    console.log(`  Saved command: ${doc.fullCommand}`);
                }

                processed++;
            } catch (error) {
                console.error(`  Error processing ${page.url}:`, error);
                errors++;
            }
        }

        console.log(`\n=== Scraping Complete ===`);
        console.log(`Processed: ${processed}`);
        console.log(`Errors: ${errors}`);

        // Print summary
        const docCount = await pool.query('SELECT COUNT(*) FROM documents');
        const chunkCount = await pool.query('SELECT COUNT(*) FROM chunks');
        const commandCount = await pool.query('SELECT COUNT(*) FROM commands');

        console.log(`\nDatabase Summary:`);
        console.log(`  Documents: ${docCount.rows[0].count}`);
        console.log(`  Chunks: ${chunkCount.rows[0].count}`);
        console.log(`  Commands: ${commandCount.rows[0].count}`);

    } finally {
        await crawler.close();
        await pool.end();
    }
}

main().catch(error => {
    console.error('Fatal error:', error);
    process.exit(1);
});
