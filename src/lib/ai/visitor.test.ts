/**
 * @jest-environment node
 */
import { visitorId } from './visitor';

const now = new Date('2026-12-22T20:00:00Z');

function idFor(ip: string, at = now, secret = 'secret'): string {
  return visitorId(new Headers({ 'x-real-ip': ip }), secret, at);
}

describe('visitorId', () => {
  it('is stable for a visitor within a day and hides the IP', () => {
    const id = idFor('203.0.113.7');

    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(id).toBe(idFor('203.0.113.7', new Date('2026-12-22T01:00:00Z')));
    expect(id).not.toContain('203');
  });

  it('changes with the visitor, the day and the secret', () => {
    const id = idFor('203.0.113.7');

    expect(idFor('203.0.113.8')).not.toBe(id);
    expect(idFor('203.0.113.7', new Date('2026-12-23T00:00:00Z'))).not.toBe(id);
    expect(idFor('203.0.113.7', now, 'other')).not.toBe(id);
  });

  it('counts one IPv6 /64 as one visitor, however it is written', () => {
    const id = idFor('2001:db8:1:2:aaaa::1');

    expect(idFor('2001:0DB8:0001:0002:bbbb:0:0:9')).toBe(id);
    expect(idFor('2001:db8:1:3::1')).not.toBe(id);
    expect(idFor('2001:db8::1')).toBe(idFor('2001:db8:0:0:5::1'));
  });

  it('falls back to the first forwarded address', () => {
    const headers = new Headers({
      'x-forwarded-for': '203.0.113.7, 10.0.0.1',
    });

    expect(visitorId(headers, 'secret', now)).toBe(idFor('203.0.113.7'));
  });
});
