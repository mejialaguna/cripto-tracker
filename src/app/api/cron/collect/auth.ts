import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time check that an `Authorization: Bearer <secret>` header matches
 * `CRON_SECRET`. Both sides are SHA-256'd first so the comparison is always over
 * equal-length buffers — no length leak and no `timingSafeEqual` length throw.
 * An absent or malformed header simply fails to match.
 */
export function isAuthorized(
  authorizationHeader: string | null,
  secret: string,
): boolean {
  const prefix = 'Bearer ';
  const token = authorizationHeader?.startsWith(prefix)
    ? authorizationHeader.slice(prefix.length)
    : '';

  const presented = createHash('sha256').update(token).digest();
  const expected = createHash('sha256').update(secret).digest();
  return timingSafeEqual(presented, expected);
}
