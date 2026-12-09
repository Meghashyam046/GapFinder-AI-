import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';
import type { StoredChunk, StoredCitation } from './store.ts';

const GENERATION_MODEL = process.env.GEMINI_GENERATION_MODEL || 'gemini-4-hydrogen';
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-2';
const EMBEDDING_BATCH_SIZE = 40;
const MAX_RETRY_ATTEMPTS = 3;

let cachedClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets.',
    );
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedClient;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|ETIMEDOUT|ECONNRESET/i.test(msg);
}

async function withRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt === MAX_RETRY_ATTEMPTS - 1 || !isTransientError(err)) {
        throw err;
      }
      const delayMs = 600 * 2 ** attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

function parseJsonResponse<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const unwrapped = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    : trimmed;
  return JSON.parse(unwrapped) as T;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (!texts.length) return [];
  const ai = getAiClient();
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    const response = await withRetry(() =>
      ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: batch.map((text) => ({ role: 'user', parts: [{ text }] })),
      }),
    );

    const embeddings = response.embeddings ?? [];
    if (embeddings.length === batch.length) {
      for (const item of embeddings) {
        vectors.push(Array.from(item.values ?? []));
      }
      continue;
    }

    for (const text of batch) {
      const single = await withRetry(() =>
        ai.models.embedContent({ model: EMBEDDING_MODEL, contents: text }),
      );
      const values = single.embeddings?.[0]?.values;
      if (!values?.length) {
        throw new Error('Gemini returned an empty embedding vector.');
      }
      vectors.push(Array.from(values));
    }
  }

  return vectors;
}

export async function embedQuery(query: string): Promise<number[]> {
  const vectors = await embedTexts([query]);
  if (!vectors.length || !vectors[0].length) {
    throw new Error('Failed to generate query embedding.');
  }
  return vectors[0];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface RetrievedChunkHit {
  chunk: StoredChunk;
  similarity: number;
}

export function toCitation(chunk: StoredChunk, maxChars = 220): StoredCitation {
  const clean = chunk.content.replace(/\s+/g, ' ').trim();
  const excerpt = clean.length > maxChars ? `${clean.slice(0, maxChars - 3).trimEnd()}...` : clean;
  return {
    chunk_id: chunk.id,
    filename: chunk.filename,
    page_number: chunk.page_number,
    document_type: chunk.document_type,
    excerpt,
  };
}

export function resolveCitations(citedIds: number[], chunks: StoredChunk[]): StoredCitation[] {
  const byId = new Map<number, StoredChunk>(chunks.map((c) => [c.id, c]));
  const result: StoredCitation[] = [];
  const seen = new Set<number>();

  for (const cid of citedIds) {
    const matched = byId.get(cid);
    if (matched && !seen.has(cid)) {
      result.push(toCitation(matched));
      seen.add(cid);
    }
  }
  if (!result.length && chunks.length > 0) {
    result.push(toCitation(chunks[0]));
  }
  return result;
}

export async function retrieveUserChunks(options: {
  chunks: StoredChunk[];
  query: string;
  topK?: number;
  minSimilarity?: number;
  topicId?: number | null;
  documentId?: number | null;
}): Promise<RetrievedChunkHit[]> {
  const {
    chunks,
    query,
    topK = 6,
    minSimilarity = 0.58,
    topicId = null,
    documentId = null,
  } = options;

  let pool = chunks;
  if (documentId !== null) {
    pool = pool.filter((c) => c.document_id === documentId);
  }
  if (topicId !== null) {
    const topicFiltered = pool.filter((c) => c.topic_id === topicId);
    if (topicFiltered.length > 0) {
      pool = topicFiltered;
    }
  }
  if (!pool.length) return [];

  const chunksNeedingVectors = pool.filter((c) => !c.embedding?.length);
  if (chunksNeedingVectors.length > 0) {
    const newVectors = await embedTexts(chunksNeedingVectors.map((c) => c.content));
    chunksNeedingVectors.forEach((chunk, idx) => {
      chunk.embedding = newVectors[idx] ?? [];
    });
  }

  const queryVec = await embedQuery(query);
  return pool
    .map((chunk) => ({ chunk, similarity: cosineSimilarity(queryVec, chunk.embedding) }))
    .filter((hit) => hit.similarity >= minSimilarity)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);
}

const STRICT_GROUNDED_INSTRUCTION =
  'You are GapFinder AI, a clinical diagnostic study assistant. ' +
  'You MUST rely EXCLUSIVELY on the provided retrieved study material chunks. ' +
  'NEVER use outside knowledge, internet facts, or unstated assumptions. ' +
  'If the retrieved passages do not contain enough evidence to answer a point, ' +
  'explicitly state that the uploaded materials do not cover it. ' +
  'Every claim, question, evaluation, or explanation MUST cite the exact supporting chunk_id(s).';

function formatContextBlock(chunks: StoredChunk[]): string {
  return chunks
    .map(
      (chunk) =>
        `[CHUNK_ID=${chunk.id} | Source: ${chunk.filename} | Page: ${chunk.page_number} | Type: ${chunk.document_type} | Topic: ${chunk.topic_name ?? 'General'}]\n${chunk.content}`,
    )
    .join('\n\n---\n\n');
}

export async function generateGroundedJson<T>(
  chunks: StoredChunk[],
  taskPrompt: string,
  responseSchema: Schema,
): Promise<T> {
  if (!chunks.length) {
    throw new Error('Cannot generate without retrieved study material chunks.');
  }

  const ai = getAiClient();
  const contents = `RETRIEVED STUDY MATERIAL CHUNKS:\n\n${formatContextBlock(chunks)}\n\n---\n\nTASK:\n${taskPrompt}`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GENERATION_MODEL,
      contents,
      config: {
        systemInstruction: STRICT_GROUNDED_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
  );

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty structured response.');
  }
  return parseJsonResponse<T>(rawText);
}
