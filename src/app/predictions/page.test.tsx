import { render, screen } from '@testing-library/react';

import { isPredictorEnabled } from '@/lib/ai/predictor/settings';
import {
  getPublicName,
  getScoreboard,
  getSharedHourScores,
} from '@/lib/predictions/read';

import PredictionsPage from './page';

jest.mock('@/lib/ai/predictor/settings', () => ({
  isPredictorEnabled: jest.fn(),
  predictorVersion: (name: string) => `claude-test-${name}`,
}));
jest.mock('@/lib/predictions/read', () => ({
  getPublicName: jest.fn(),
  getScoreboard: jest.fn(),
  getSharedHourScores: jest.fn(),
}));

const model = {
  modelVersion: 'logistic-v1',
  made: 30,
  scored: 20,
  correct: 9,
  accuracyPct: 45,
};
const shared = {
  symbol: 'BTC',
  modelVersion: 'logistic-v1',
  scored: 3,
  correct: 2,
};

async function show(
  hasAiModel: boolean,
  scores = [shared],
  learnerName?: string,
): Promise<void> {
  jest.mocked(getPublicName).mockResolvedValue(learnerName);
  jest.mocked(isPredictorEnabled).mockReturnValue(hasAiModel);
  jest.mocked(getScoreboard).mockResolvedValue([
    {
      assetId: 1,
      symbol: 'BTC',
      name: 'Bitcoin',
      models: [model],
      recent: [],
    },
  ]);
  jest.mocked(getSharedHourScores).mockResolvedValue(scores);
  render(await PredictionsPage());
}

describe('PredictionsPage', () => {
  it('says that an AI model runs and compares it when it is on', async () => {
    await show(true);
    expect(screen.getByText(/two AI models run in shadow/)).toBeVisible();
    expect(getSharedHourScores).toHaveBeenCalledWith([
      'claude-test-plain',
      'claude-test-learning',
    ]);
  });

  it('says which AI model learns, once it has made a guess', async () => {
    await show(true, [shared], 'ai-model-3');
    expect(screen.getByText(/AI model 3 also learns/)).toBeVisible();
    expect(getPublicName).toHaveBeenCalledWith('claude-test-learning');
  });

  it('leaves the AI out of the text and the comparison when it is off', async () => {
    await show(false);
    expect(screen.getByText(/A logistic model runs in shadow/)).toBeVisible();
    expect(screen.queryByText(/AI model/)).toBeNull();
    expect(getSharedHourScores).toHaveBeenLastCalledWith([]);
  });

  it('says that the percents cover different hours', async () => {
    await show(true);
    expect(screen.getByText(/same hours below\./)).toBeVisible();
    expect(screen.getByText('2/3 right')).toBeVisible();
  });

  it('does not point to a comparison that is not there yet', async () => {
    await show(true, []);
    expect(screen.getByText(/once every model has some\./)).toBeVisible();
    expect(screen.queryByText(/Fair comparison/)).toBeNull();
  });
});
