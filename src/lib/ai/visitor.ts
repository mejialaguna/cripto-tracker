import { createHmac } from 'node:crypto';

/**
 * Turns a request into the anonymous id that daily question limits count
 * against. Pure. The IP itself is never stored, and because the day is part of
 * the hash, ids from different days can't be linked to each other.
 */

/** IPv6 customers get a whole /64, so count that rather than one address. */
function networkOf(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) {
    return ip;
  }
  const [head = '', tail] = ip.split('::');
  const groups = head === '' ? [] : head.split(':');
  if (tail !== undefined) {
    const tailGroups = tail === '' ? [] : tail.split(':');
    const missing = Math.max(0, 8 - groups.length - tailGroups.length);
    groups.push(...Array<string>(missing).fill('0'), ...tailGroups);
  }
  return groups
    .slice(0, 4)
    .map((group) => group.toLowerCase().replace(/^0+(?=.)/, ''))
    .join(':');
}

/**
 * Vercel sets `x-real-ip` and overwrites `x-forwarded-for`, so a visitor can't
 * forge either there. Requests with neither share one allowance.
 */
export function visitorId(headers: Headers, secret: string, now: Date): string {
  const ip =
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown';
  const day = now.toISOString().slice(0, 10);
  return createHmac('sha256', secret)
    .update(`ai-visitor|${day}|${networkOf(ip)}`)
    .digest('hex')
    .slice(0, 32);
}
