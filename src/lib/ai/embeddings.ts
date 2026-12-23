import { z } from 'zod';

import { env } from '@/env';

import { withDailyBudget } from './budget';
import { EMBEDDING_DIMENSIONS } from './embedding-size';

import type { AiModel } from './pricing';

/**
 * Text to embeddings, through the shared daily budget. Stories and questions
 * must use the same model and size, or their distances mean nothing.
 */

const EMBEDDING_MODEL: AiModel = 'voyage-4-lite';

/** A visitor waits for a query, and one question can take three of them. */
const REQUEST_TIMEOUT_MS = { document: 15_000, query: 5_000 };

/** Voyage puts a short instruction (under 80 bytes) before each text. */
const INSTRUCTION_BYTES = 100;

/** Too many requests this minute, by our own count or Voyage's. Waiting helps. */
export class EmbeddingLimitError extends Error {
  constructor() {
    super('Embedding request limit reached');
    this.name = 'EmbeddingLimitError';
  }
}

const responseSchema = z.object({
  data: z.array(
    z.object({
      index: z.number().int(),
      embedding: z.array(z.number()).length(EMBEDDING_DIMENSIONS),
    }),
  ),
  usage: z.object({ total_tokens: z.number().int().nonnegative() }),
});

/** The most tokens a request can be billed for: a token covers a byte or more. */
export function maxEmbeddingTokens(texts: readonly string[]): number {
  return texts.reduce(
    (total, text) => total + Buffer.byteLength(text) + INSTRUCTION_BYTES,
    0,
  );
}

/**
 * Embed texts in one request, in the order given. `kind` says which side of a
 * search they are on. A failed request is not repeated, because it may have been
 * billed. `feature` names the spending in `ai_usage`.
 */
export async function embed(
  texts: readonly string[],
  kind: 'document' | 'query',
  feature: string,
): Promise<number[][]> {
  const apiKey = env.VOYAGE_API_KEY;
  if (apiKey === undefined) {
    throw new Error('VOYAGE_API_KEY is not set');
  }

  return withDailyBudget(
    {
      feature,
      model: EMBEDDING_MODEL,
      maxInputTokens: maxEmbeddingTokens(texts),
      maxOutputTokens: 0,
    },
    async () => {
      const response = await fetch(env.VOYAGE_API_URL, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: EMBEDDING_MODEL,
          input: texts,
          input_type: kind,
          output_dimension: EMBEDDING_DIMENSIONS,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS[kind]),
      });
      if (response.status === 429) {
        throw new EmbeddingLimitError();
      }
      if (!response.ok) {
        throw new Error(`Voyage embeddings request failed: ${response.status}`);
      }

      const { data, usage } = responseSchema.parse(await response.json());
      const byIndex = new Map(
        data.map(({ index, embedding }) => [index, embedding] as const),
      );
      const result = texts.map((_text, index) => {
        const embedding = byIndex.get(index);
        if (embedding === undefined) {
          throw new Error(`Voyage returned no embedding for text ${index}`);
        }
        return embedding;
      });
      return {
        result,
        usage: { inputTokens: usage.total_tokens, outputTokens: 0 },
      };
    },
  );
}
