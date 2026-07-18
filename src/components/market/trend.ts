export type Trend = 'up' | 'down' | 'flat';

export type TrendStyle = {
  trend: Trend;
  /** CSS colour (a var) for SVG strokes/fills. */
  color: string;
  /** Tailwind text-colour utility. */
  textClass: string;
  /** Directional glyph — pairs with a sign so colour is never the only cue. */
  arrow: string;
};

/** Shared price-direction presentation for cards, badges, and charts. */
export function trendStyle(changePct: number | null): TrendStyle {
  if (changePct === null) {
    return {
      trend: 'flat',
      color: 'var(--color-faint)',
      textClass: 'text-faint',
      arrow: '◆',
    };
  }
  return changePct >= 0
    ? { trend: 'up', color: 'var(--color-up)', textClass: 'text-up', arrow: '▲' }
    : {
        trend: 'down',
        color: 'var(--color-down)',
        textClass: 'text-down',
        arrow: '▼',
      };
}
