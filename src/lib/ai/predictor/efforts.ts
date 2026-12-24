/** The thinking efforts that `AI_PREDICTOR_EFFORT` can choose, for `src/env.ts` too. */
export const PREDICTOR_EFFORTS = ['low', 'medium', 'high'] as const;

export type PredictorEffort = (typeof PREDICTOR_EFFORTS)[number];
