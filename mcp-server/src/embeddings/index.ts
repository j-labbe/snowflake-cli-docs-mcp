import { getOllamaEmbedding } from './ollama';
import { getOpenAIEmbedding } from './openai';

const EMBEDDING_PROVIDER = process.env.EMBEDDING_PROVIDER || 'ollama';

export async function getEmbedding(text: string): Promise<number[]> {
    switch (EMBEDDING_PROVIDER) {
        case 'openai':
            return getOpenAIEmbedding(text);
        case 'ollama':
        default:
            return getOllamaEmbedding(text);
    }
}
