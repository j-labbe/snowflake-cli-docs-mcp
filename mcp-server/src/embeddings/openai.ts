const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

export async function getOpenAIEmbedding(text: string): Promise<number[]> {
    if (!OPENAI_API_KEY) {
        throw new Error('OPENAI_API_KEY environment variable is not set');
    }

    const response = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${OPENAI_API_KEY}`
        },
        body: JSON.stringify({
            model: 'text-embedding-3-small',
            input: text,
            dimensions: 768  // Match nomic-embed-text dimensions
        })
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`OpenAI embedding failed: ${error}`);
    }

    const data = await response.json() as { data: Array<{ embedding: number[] }> };
    return data.data[0].embedding;
}
