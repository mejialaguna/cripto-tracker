/**
 * @jest-environment node
 */
import { after } from 'next/server';

import { env } from '@/env';
import { runPredictor } from '@/lib/ai/predictor/predictor';
import { runPredictionCycle } from '@/lib/predictions/cycle';
import { collectPrices } from '@/lib/prices/collect';

import { GET } from './route';

jest.mock('next/server', () => ({ after: jest.fn() }));
jest.mock('@/env', () => ({
  env: {
    CRON_SECRET: 'secret',
    ANTHROPIC_API_KEY: 'key',
    AI_PREDICTOR_DAILY_CAP_USD: 1,
  },
}));
jest.mock('@/lib/ai/predictor/predictor', () => ({ runPredictor: jest.fn() }));
jest.mock('@/lib/predictions/cycle', () => ({ runPredictionCycle: jest.fn() }));
jest.mock('@/lib/prices/collect', () => ({ collectPrices: jest.fn() }));
jest.mock('@/lib/log');

const bucketTs = new Date('2026-12-23T17:00:00Z');

const call = (secret = 'secret'): Promise<Response> =>
  GET(
    new Request('http://localhost/api/cron/collect', {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );

beforeEach(() => {
  jest.resetAllMocks();
  env.AI_PREDICTOR_DAILY_CAP_USD = 1;
  jest
    .mocked(collectPrices)
    .mockResolvedValue({ bucketTs } as Awaited<
      ReturnType<typeof collectPrices>
    >);
  jest.mocked(runPredictionCycle).mockResolvedValue(undefined);
});

describe('GET /api/cron/collect', () => {
  it('answers first and runs the predictor for the same hour later', async () => {
    const response = await call();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ predictions: 'ok' });
    expect(runPredictor).not.toHaveBeenCalled();

    const [later] = jest.mocked(after).mock.calls[0] ?? [];
    await (later as () => Promise<void>)();
    expect(runPredictor).toHaveBeenCalledWith(bucketTs);
  });

  it('collects without the predictor when its cap is 0', async () => {
    env.AI_PREDICTOR_DAILY_CAP_USD = 0;

    await expect(call()).resolves.toMatchObject({ status: 200 });
    expect(after).not.toHaveBeenCalled();
  });

  it('does not guess without fresh prices', async () => {
    jest.mocked(collectPrices).mockRejectedValue(new Error('source down'));

    await expect(call()).resolves.toMatchObject({ status: 500 });
    expect(after).not.toHaveBeenCalled();
  });

  it('rejects a wrong secret', async () => {
    await expect(call('wrong')).resolves.toMatchObject({ status: 401 });
    expect(collectPrices).not.toHaveBeenCalled();
  });
});
