/**
 * @jest-environment node
 */
import { env } from '@/env';
import { logError } from '@/lib/log';
import { collectNews } from '@/lib/news/collect';
import type { NewsResult } from '@/lib/news/collect';

import { GET } from './route';

jest.mock('@/lib/log');
jest.mock('@/lib/news/collect', () => ({ collectNews: jest.fn() }));
jest.mock('@/env', () => ({
  env: { VOYAGE_API_KEY: 'key', AI_DAILY_CAP_USD: 1, CRON_SECRET: 'secret' },
}));

const collected: NewsResult = {
  files: 8,
  failedFiles: 0,
  added: 5,
  embedded: 5,
  status: 'ok',
};

async function call(
  secret = 'secret',
): Promise<{ status: number; body: string }> {
  const response = await GET(
    new Request('https://app.example/api/cron/news', {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
  return { status: response.status, body: await response.text() };
}

beforeEach(() => {
  jest.resetAllMocks();
  env.VOYAGE_API_KEY = 'key';
  jest.mocked(collectNews).mockResolvedValue(collected);
});

describe('GET /api/cron/news', () => {
  it('collects three hours with one embedding request', async () => {
    await expect(call()).resolves.toEqual({
      status: 200,
      body: JSON.stringify(collected),
    });
    expect(collectNews).toHaveBeenCalledWith(expect.any(Date), 3, 1);
  });

  it('rejects a wrong secret before anything else', async () => {
    await expect(call('wrong')).resolves.toMatchObject({ status: 401 });
    expect(collectNews).not.toHaveBeenCalled();
  });

  it('does nothing when news is off', async () => {
    env.VOYAGE_API_KEY = undefined;
    await expect(call()).resolves.toMatchObject({ status: 503 });
    expect(collectNews).not.toHaveBeenCalled();
  });

  it('reports a failure without its details', async () => {
    jest.mocked(collectNews).mockRejectedValue(new Error('secret detail'));

    await expect(call()).resolves.toEqual({
      status: 500,
      body: '{"status":"failed"}',
    });
    expect(logError).toHaveBeenCalledTimes(1);
  });
});
