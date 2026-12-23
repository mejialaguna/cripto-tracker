/**
 * Numbers on their way to and from a model. The app computes and rounds them,
 * the model only copies them, and the text it writes can be checked against
 * them. Pure.
 */

/**
 * Rounded to what a visitor should read, so the model copies instead of rounding
 * (it once turned 63697.285 into 63,698). Values below 1 are USDT and XRP prices
 * and probabilities; they keep 4 decimals, like prices on the pages.
 */
function roundForReading(value: number): number {
  const size = Math.abs(value);
  const decimals = size >= 10_000 ? 0 : size >= 1 ? 2 : 4;
  return Number(value.toFixed(decimals));
}

/** Compact JSON for the model, with every number already rounded. */
export function toModelJson(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) =>
    typeof field === 'number' ? roundForReading(field) : field,
  );
}

export type Amount = {
  text: string;
  value: number;
  /** Half of the last digit shown: how far correct rounding can move it. */
  tolerance: number;
  /** With a unit it is a claim about the data; "30 days" has none. */
  unit: '$' | '%' | null;
};

const SCALES: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  t: 1e12,
  tn: 1e12,
  trillion: 1e12,
};

const AMOUNT =
  /(\$\s?)?(\d+(?:,\d{3})*(?:\.\d+)?)(?:[\s-]?(thousand|million|billion|trillion|[mbt]n|[kmbt])\b)?(\s?(?:%|percent(?:age points?)?\b|(?:US )?dollars\b|USD\b)|-(?:dollar|percent(?:age-point)?)\b)?/gi;

/** Every number in a text, unsigned: "down 5%" and "-5%" say the same thing. */
export function amountsIn(text: string): Amount[] {
  return [...text.matchAll(AMOUNT)].map((match) => {
    const [whole, dollar, digits = '', scaleWord, unitWord] = match;
    const scale = SCALES[scaleWord?.toLowerCase() ?? ''] ?? 1;
    const plain = digits.replaceAll(',', '');
    const decimals = plain.split('.')[1]?.length ?? 0;
    return {
      text: whole.trim(),
      value: Number(plain) * scale,
      tolerance: 0.5 * 10 ** -decimals * scale,
      unit: /%|percent/i.test(unitWord ?? '')
        ? '%'
        : (dollar ?? unitWord) === undefined
          ? null
          : '$',
    };
  });
}

/** Whether an amount is this value, correctly rounded to the digits it shows. */
export function matchesValue(amount: Amount, value: number): boolean {
  const slack = 1e-9 * Math.max(1, Math.abs(value));
  return Math.abs(amount.value - Math.abs(value)) <= amount.tolerance + slack;
}

/** Every number inside a value, however deep. */
export function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') {
    return [value];
  }
  if (typeof value === 'object' && value !== null && !(value instanceof Date)) {
    return Object.values(value).flatMap(numbersIn);
  }
  return [];
}

/** The amounts that match none of the known values, as they were written. */
export function unbackedAmounts(
  amounts: readonly Amount[],
  known: readonly number[],
): string[] {
  return amounts
    .filter((amount) => !known.some((value) => matchesValue(amount, value)))
    .map(({ text }) => text);
}
