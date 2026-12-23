import { readChatResponse } from './contract';

describe('readChatResponse', () => {
  it('passes the route’s own replies through', () => {
    const answer = {
      ok: true,
      answer: 'Flat.',
      sources: [],
      newsLimitReached: true,
    };
    const failure = { ok: false, reason: 'visitor_limit' };

    expect(readChatResponse(answer)).toEqual(answer);
    expect(readChatResponse(failure)).toEqual(failure);
  });

  it('treats any other JSON as a failure', () => {
    const failed = { ok: false, reason: 'failed' };

    expect(readChatResponse(null)).toEqual(failed);
    expect(readChatResponse('timeout')).toEqual(failed);
    expect(readChatResponse({ error: { code: '504' } })).toEqual(failed);
    expect(readChatResponse({ ok: false, reason: 'new' })).toEqual(failed);
    expect(readChatResponse({ ok: true })).toEqual(failed);
  });
});
