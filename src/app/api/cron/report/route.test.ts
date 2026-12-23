/**
 * @jest-environment node
 */
import { after } from 'next/server';

import { env } from '@/env';
import { countReportAttempt } from '@/lib/ai/ledger';
import { hasReport, saveReport } from '@/lib/ai/report/store';
import { writeReport } from '@/lib/ai/report/writer';
import { updatePrices } from '@/lib/ai/update-prices';
import { logError } from '@/lib/log';

import { GET } from './route';

jest.mock('next/server', () => ({ after: jest.fn() }));
jest.mock('@/lib/log');
jest.mock('@/lib/ai/ledger', () => ({ countReportAttempt: jest.fn() }));
jest.mock('@/lib/ai/report/store', () => ({
  hasReport: jest.fn(),
  saveReport: jest.fn(),
}));
jest.mock('@/lib/ai/report/writer', () => ({
  writeReport: jest.fn(),
}));
jest.mock('@/lib/ai/update-prices', () => ({ updatePrices: jest.fn() }));
jest.mock('@/env', () => ({
  env: {
    ANTHROPIC_API_KEY: 'test-key',
    AI_DAILY_CAP_USD: 1,
    // Not the default, so a test fails when the setting is ignored.
    AI_REPORT_MODEL: 'claude-sonnet-5-6',
    CRON_SECRET: 'secret',
  },
}));

const report = {
  headline: 'Flat day',
  paragraphs: ['One.', 'Two.'],
  dataAsOf: new Date('2026-12-23T00:00:00Z'),
  sources: [],
};

async function call(
  secret = 'secret',
): Promise<{ status: number; body: string }> {
  const response = await GET(
    new Request('https://app.example/api/cron/report', {
      headers: { authorization: `Bearer ${secret}` },
    }),
  );
  return { status: response.status, body: await response.text() };
}

/** Runs what the route left for after the response. */
async function runLater(): Promise<void> {
  const task = jest.mocked(after).mock.calls[0]?.[0];
  await (typeof task === 'function' ? task() : task);
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-23T00:05:00Z') });
  env.AI_DAILY_CAP_USD = 1;
  jest.mocked(hasReport).mockResolvedValue(false);
  jest.mocked(countReportAttempt).mockResolvedValue(true);
  jest.mocked(writeReport).mockResolvedValue(report);
});

afterEach(() => {
  jest.useRealTimers();
});

describe('GET /api/cron/report', () => {
  it('answers first, then updates the prices, writes and saves the report', async () => {
    const steps: string[] = [];
    jest.mocked(updatePrices).mockImplementation(async () => {
      await Promise.resolve();
      steps.push('prices saved');
      return [];
    });
    jest.mocked(writeReport).mockImplementation(() => {
      steps.push('report written');
      return Promise.resolve(report);
    });

    await expect(call()).resolves.toEqual({
      status: 202,
      body: '{"day":"2026-12-23","status":"started"}',
    });
    expect(countReportAttempt).toHaveBeenCalledWith('2026-12-23', 2);
    expect(writeReport).not.toHaveBeenCalled();

    await runLater();
    expect(steps).toEqual(['prices saved', 'report written']);
    expect(saveReport).toHaveBeenCalledWith({
      ...report,
      day: '2026-12-23',
      model: 'claude-sonnet-5-6',
    });
  });

  it('still writes the report when the prices cannot be updated', async () => {
    jest.mocked(updatePrices).mockRejectedValue(new Error('list down'));

    await call();
    await runLater();
    expect(saveReport).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('logs a failed report and saves nothing', async () => {
    jest.mocked(writeReport).mockRejectedValue(new Error('no'));

    await call();
    await runLater();
    expect(saveReport).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('rejects a wrong secret before anything else', async () => {
    await expect(call('wrong')).resolves.toMatchObject({ status: 401 });
    expect(hasReport).not.toHaveBeenCalled();
  });

  it('does not start when AI is off', async () => {
    env.AI_DAILY_CAP_USD = 0;
    await expect(call()).resolves.toMatchObject({ status: 503 });
    expect(after).not.toHaveBeenCalled();
  });

  it('does not write a second report for the day', async () => {
    jest.mocked(hasReport).mockResolvedValue(true);

    await expect(call()).resolves.toMatchObject({ status: 200 });
    expect(countReportAttempt).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it('reports a failure once the attempts are used up', async () => {
    jest.mocked(countReportAttempt).mockResolvedValue(false);

    await expect(call()).resolves.toMatchObject({ status: 500 });
    expect(after).not.toHaveBeenCalled();
  });
});
