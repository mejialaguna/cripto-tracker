/**
 * @jest-environment node
 */
import { logError } from '@/lib/log';

import {
  DailyBudgetReachedError,
  takeVisitorQuestion,
  UnpricedModelError,
  withDailyBudget,
} from './budget';
import * as ledger from './ledger';

import type { AiCall } from './budget';

jest.mock('./ledger');
jest.mock('@/lib/log');
// Fixed caps, so a value exported in the shell can't change the results.
jest.mock('@/env', () => ({
  env: {
    AI_DAILY_CAP_USD: 1,
    AI_PREDICTOR_DAILY_CAP_USD: 0.5,
    AI_VISITOR_DAILY_QUESTIONS: 10,
    // Automocking loads the real module once, which builds the client.
    DATABASE_URL: 'postgres://user:pass@localhost/test',
  },
}));
const mocked = jest.mocked(ledger);

const call: AiCall = {
  feature: 'chat',
  model: 'claude-haiku-5-5',
  maxInputTokens: 10_000,
  maxOutputTokens: 1_000,
};
const usage = { inputTokens: 2_000, outputTokens: 200 };

beforeEach(() => {
  jest.resetAllMocks();
  mocked.reserveSpend.mockResolvedValue(true);
  mocked.openUsage.mockResolvedValue(7);
  mocked.settleUsage.mockResolvedValue(undefined);
  mocked.markUsageFailed.mockResolvedValue(undefined);
  mocked.releaseSpend.mockResolvedValue(undefined);
});

describe('withDailyBudget', () => {
  it('never runs the call when the budget is used up', async () => {
    mocked.reserveSpend.mockResolvedValue(false);
    const run = jest.fn();

    await expect(withDailyBudget(call, run)).rejects.toThrow(
      DailyBudgetReachedError,
    );
    expect(run).not.toHaveBeenCalled();
    expect(mocked.openUsage).not.toHaveBeenCalled();
  });

  it('reserves the worst case first, then settles at the real cost', async () => {
    const run = jest.fn().mockImplementation(() => {
      expect(mocked.reserveSpend).toHaveBeenCalledWith(
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        1_500,
        1_000_000,
        'app',
      );
      return Promise.resolve({ result: 'hi', usage });
    });

    await expect(withDailyBudget(call, run)).resolves.toBe('hi');
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        reservedMicroUsd: 1_500,
        actualMicroUsd: 300,
      }),
    );
  });

  it('uses a saved price before the one in the code', async () => {
    mocked.savedPrice.mockResolvedValue({ input: 10, output: 50 });

    await withDailyBudget(call, () => Promise.resolve({ result: 'hi', usage }));
    expect(mocked.savedPrice).toHaveBeenCalledWith('claude-haiku-5-5');
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        reservedMicroUsd: 150_000,
        actualMicroUsd: 30_000,
      }),
    );
  });

  it('never runs a model without a price', async () => {
    const run = jest.fn();

    await expect(
      withDailyBudget({ ...call, model: 'claude-new-9' }, run),
    ).rejects.toBeInstanceOf(UnpricedModelError);
    expect(run).not.toHaveBeenCalled();
    expect(mocked.reserveSpend).not.toHaveBeenCalled();
  });

  it('keeps the reservation and rethrows when the call fails', async () => {
    const failure = new Error('provider down');

    await expect(
      withDailyBudget(call, () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(mocked.markUsageFailed).toHaveBeenCalledWith(7);
    expect(mocked.settleUsage).not.toHaveBeenCalled();
  });

  it('still returns a paid answer when its cost cannot be recorded', async () => {
    mocked.settleUsage.mockRejectedValue(new Error('db down'));

    await expect(
      withDailyBudget(call, () => Promise.resolve({ result: 'hi', usage })),
    ).resolves.toBe('hi');
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('gives the money back and does not run a call it cannot log', async () => {
    mocked.openUsage.mockRejectedValue(new Error('db down'));
    const run = jest.fn();

    await expect(withDailyBudget(call, run)).rejects.toThrow('db down');
    expect(run).not.toHaveBeenCalled();
    expect(mocked.releaseSpend).toHaveBeenCalledWith(
      expect.any(String),
      1_500,
      'app',
    );
  });

  it('keeps the predictor on its own cap from start to end', async () => {
    const predictorCall: AiCall = { ...call, budget: 'predictor' };
    await withDailyBudget(predictorCall, () =>
      Promise.resolve({ result: 'hi', usage }),
    );
    expect(mocked.reserveSpend).toHaveBeenCalledWith(
      expect.any(String),
      1_500,
      500_000,
      'predictor',
    );
    expect(mocked.settleUsage).toHaveBeenCalledWith(
      expect.objectContaining({ budget: 'predictor' }),
    );

    mocked.openUsage.mockRejectedValue(new Error('db down'));
    await expect(withDailyBudget(predictorCall, jest.fn())).rejects.toThrow();
    expect(mocked.releaseSpend).toHaveBeenCalledWith(
      expect.any(String),
      1_500,
      'predictor',
    );
  });
});

describe('takeVisitorQuestion', () => {
  it('checks the visitor against the configured daily limit', async () => {
    mocked.countVisitorQuestion.mockResolvedValue(false);

    await expect(takeVisitorQuestion('visitor-a')).resolves.toBe(false);
    expect(mocked.countVisitorQuestion).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      'visitor-a',
      10,
    );
  });
});
