/**
 * @jest-environment node
 */
import { logError } from '@/lib/log';

import { savePrices } from './ledger';
import { OPENROUTER_URL } from './price-lists';
import { updatePrices } from './update-prices';

jest.mock('./ledger', () => ({ savePrices: jest.fn() }));
jest.mock('@/lib/log');
jest.mock('@/env', () => ({
  env: {
    AI_CHAT_MODEL: 'claude-sonnet-5-6',
    // All different, so a test fails when one of them is not checked.
    AI_REPORT_MODEL: 'claude-opus-5-6',
    AI_PREDICTOR_MODEL: 'claude-haiku-5-5',
  },
}));

const litellm = (input: number): object => ({
  'claude-opus-5-6': {
    litellm_provider: 'anthropic',
    input_cost_per_token: input,
    output_cost_per_token: 2e-5,
  },
  'claude-sonnet-5-6': {
    litellm_provider: 'anthropic',
    input_cost_per_token: 2e-6,
    output_cost_per_token: 1e-5,
  },
  'claude-haiku-5-5': {
    litellm_provider: 'anthropic',
    input_cost_per_token: 1e-7,
    output_cost_per_token: 5e-7,
  },
});
const openRouter = {
  data: [
    {
      id: 'anthropic/claude-opus-5.6',
      pricing: { prompt: '0.000004', completion: '0.00002' },
    },
    {
      id: 'anthropic/claude-sonnet-5.6',
      pricing: { prompt: '0.000002', completion: '0.00001' },
    },
    {
      id: 'anthropic/claude-haiku-5.5',
      pricing: { prompt: '0.0000001', completion: '0.0000005' },
    },
  ],
};

let fetchMock: jest.SpyInstance;

function answer(first: object, second: object, secondStatus = 200): void {
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(
      url === OPENROUTER_URL
        ? Response.json(second, { status: secondStatus })
        : Response.json(first),
    ),
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  fetchMock = jest.spyOn(globalThis, 'fetch');
});

afterEach(() => {
  fetchMock.mockRestore();
});

describe('updatePrices', () => {
  it('saves the prices that both lists have', async () => {
    answer(litellm(4e-6), openRouter);

    await expect(updatePrices()).resolves.toEqual([
      'claude-opus-5-6',
      'claude-sonnet-5-6',
      'claude-haiku-5-5',
    ]);
    expect(savePrices).toHaveBeenCalledWith(
      new Map([
        ['claude-opus-5-6', { input: 4, output: 20 }],
        ['claude-sonnet-5-6', { input: 2, output: 10 }],
        ['claude-haiku-5-5', { input: 0.1, output: 0.5 }],
      ]),
    );
    expect(logError).not.toHaveBeenCalled();
  });

  it('keeps the old price of a model the lists disagree on, and logs it', async () => {
    answer(litellm(1e-6), openRouter);

    await expect(updatePrices()).resolves.toEqual([
      'claude-sonnet-5-6',
      'claude-haiku-5-5',
    ]);
    expect(savePrices).toHaveBeenCalledWith(
      new Map([
        ['claude-sonnet-5-6', { input: 2, output: 10 }],
        ['claude-haiku-5-5', { input: 0.1, output: 0.5 }],
      ]),
    );
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('disagree'),
      'claude-opus-5-6',
    );
  });

  it('logs every model in use that a list does not have', async () => {
    const price = {
      litellm_provider: 'anthropic',
      input_cost_per_token: 2e-6,
      output_cost_per_token: 1e-5,
    };
    answer(
      { 'claude-other-1': price },
      {
        data: [
          ...openRouter.data,
          {
            id: 'anthropic/claude-other-1',
            pricing: { prompt: '0.000002', completion: '0.00001' },
          },
        ],
      },
    );

    await expect(updatePrices()).resolves.toEqual(['claude-other-1']);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining('no usable price'),
      'claude-sonnet-5-6, claude-opus-5-6, claude-haiku-5-5',
    );
  });

  it('saves nothing when a list is down or they share no model', async () => {
    answer(litellm(4e-6), {}, 500);
    await expect(updatePrices()).rejects.toThrow('answered 500');

    answer({}, openRouter);
    await expect(updatePrices()).rejects.toThrow('no Claude price in common');
    expect(savePrices).not.toHaveBeenCalled();
  });
});
