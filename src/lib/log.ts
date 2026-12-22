/**
 * Server-side error log, for failures the caller handles without rethrowing.
 * Pass what failed, never a secret or a visitor's text.
 */
export function logError(what: string, error: unknown): void {
  // eslint-disable-next-line no-console -- the one place app code writes a log
  console.error(`[cripto-tracker] ${what}`, error);
}
