import { modelLabel } from './direction';

describe('modelLabel', () => {
  it.each([
    ['ai-model', 'AI model'],
    ['ai-model-2', 'AI model 2'],
    ['baseline-flat', 'flat'],
    ['logistic-v1', 'logistic-v1'],
  ])('shows %s as %s', (modelVersion, label) => {
    expect(modelLabel(modelVersion)).toBe(label);
  });
});
