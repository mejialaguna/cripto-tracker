/**
 * @jest-environment node
 */
import { embed, EmbeddingLimitError, maxEmbeddingTokens } from './embeddings';
import * as ledger from './ledger';

jest.mock('./ledger');
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 1,
    VOYAGE_API_KEY: 'test-key',
    VOYAGE_API_URL: 'https://api.voyageai.com/v1/embeddings',
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));

const mocked = jest.mocked(ledger);
const fetchMock = jest.spyOn(globalThis, 'fetch');
const vector = (value: number) => Array<number>(512).fill(value);

beforeEach(() => {
  jest.resetAllMocks();
  mocked.reserveSpend.mockResolvedValue(true);
  mocked.openUsage.mockResolvedValue(7);
  mocked.markUsageFailed.mockResolvedValue(undefined);
});

afterAll(() => {
  fetchMock.mockRestore();
});

describe('embed', () => {
  it('returns the embeddings in the order of the texts and pays for them', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        data: [
          { index: 1, embedding: vector(0.2) },
          { index: 0, embedding: vector(0.1) },
        ],
        usage: { total_tokens: 120 },
      }),
    );

    await expect(embed(['a', 'b'], 'document', 'news')).resolves.toEqual([
      vector(0.1),
      vector(0.2),
    ]);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      model: 'voyage-4-lite',
      input: ['a', 'b'],
      input_type: 'document',
      output_dimension: 512,
    });
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        actualMicroUsd: 3,
        usage: { inputTokens: 120, outputTokens: 0 },
      }),
    );
  });

  it('does not repeat a failed request', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 500 }));

    await expect(embed(['a'], 'query', 'news')).rejects.toThrow('500');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mocked.markUsageFailed).toHaveBeenCalledWith(7);
  });

  it('tells a reached request limit apart from other failures', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 429 }));

    await expect(embed(['a'], 'query', 'news')).rejects.toBeInstanceOf(
      EmbeddingLimitError,
    );
  });

  it('refuses a reply with a missing or wrongly sized embedding', async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        data: [{ index: 0, embedding: vector(1) }],
        usage: { total_tokens: 1 },
      }),
    );
    await expect(embed(['a', 'b'], 'document', 'news')).rejects.toThrow(
      'no embedding for text 1',
    );

    fetchMock.mockResolvedValueOnce(
      Response.json({
        data: [{ index: 0, embedding: [1, 2] }],
        usage: { total_tokens: 1 },
      }),
    );
    await expect(embed(['a'], 'document', 'news')).rejects.toThrow();
  });
});

describe('maxEmbeddingTokens', () => {
  it('counts bytes and the instruction added to each text', () => {
    expect(maxEmbeddingTokens(['€', 'ab'])).toBe(3 + 2 + 200);
  });
});
