import { isAuthorized } from './auth';

describe('isAuthorized', () => {
  const secret = 'super-secret-value';

  it('accepts a matching Bearer token', () => {
    expect(isAuthorized(`Bearer ${secret}`, secret)).toBe(true);
  });

  it('rejects a wrong token', () => {
    expect(isAuthorized('Bearer nope', secret)).toBe(false);
  });

  it('rejects a missing header', () => {
    expect(isAuthorized(null, secret)).toBe(false);
  });

  it('rejects a token without the Bearer scheme', () => {
    expect(isAuthorized(secret, secret)).toBe(false);
  });

  it('rejects an empty Bearer token', () => {
    expect(isAuthorized('Bearer ', secret)).toBe(false);
  });
});
