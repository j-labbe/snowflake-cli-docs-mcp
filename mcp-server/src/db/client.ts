import { Pool, PoolClient } from 'pg';

const DATABASE_URL = process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/snowflake_docs';

export const pool = new Pool({
    connectionString: DATABASE_URL,
});

export async function query<T>(text: string, params?: unknown[]): Promise<T[]> {
    const result = await pool.query(text, params);
    return result.rows as T[];
}

export async function getClient(): Promise<PoolClient> {
    return pool.connect();
}

export async function closePool(): Promise<void> {
    await pool.end();
}
