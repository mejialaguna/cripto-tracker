import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ChatPanel } from './chat-panel';

const fetchMock = jest.fn();
const realFetch = globalThis.fetch;

function replyWith(body: unknown): { json: () => Promise<unknown> } {
  return { json: () => Promise.resolve(body) };
}

function input(): HTMLElement {
  return screen.getByLabelText('Your question');
}

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});

afterAll(() => {
  globalThis.fetch = realFetch;
});

describe('ChatPanel', () => {
  it('answers a suggestion, keeps focus, and opens sources in a new tab', async () => {
    fetchMock.mockResolvedValue(
      replyWith({
        ok: true,
        answer: 'Flat.',
        sources: [{ label: 'BTC data', href: '/coin/BTC' }],
      }),
    );
    render(<ChatPanel />);
    await userEvent.click(screen.getByRole('button', { name: /Bitcoin/ }));

    expect(input()).toHaveFocus();
    expect(await screen.findByText('Flat.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /BTC data/ })).toHaveAttribute(
      'target',
      '_blank',
    );
  });

  it('gives a failed question back only when the field is empty', async () => {
    let finish: (value: unknown) => void = () => undefined;
    fetchMock.mockImplementation(
      () => new Promise((resolve) => (finish = resolve)),
    );
    render(<ChatPanel />);

    await userEvent.type(input(), 'first{Enter}');
    finish(replyWith({ ok: false, reason: 'failed' }));
    await waitFor(() => expect(input()).toHaveValue('first'));

    await userEvent.type(input(), '{Enter}');
    await userEvent.type(input(), 'second');
    // Enter while a question is pending must not send another.
    await userEvent.type(input(), '{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    finish(replyWith({ ok: false, reason: 'failed' }));
    expect(await screen.findByText(/Something went wrong/)).toBeVisible();
    expect(input()).toHaveValue('second');
  });

  it('shows a message when the host answers with other JSON', async () => {
    fetchMock.mockResolvedValue(replyWith({ error: { code: '504' } }));
    render(<ChatPanel />);
    await userEvent.type(input(), 'hi{Enter}');

    expect(await screen.findByText(/Something went wrong/)).toBeVisible();
  });

  it('sends only the last three exchanges', async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(replyWith({ ok: true, answer: 'ok', sources: [] })),
    );
    render(<ChatPanel />);
    for (const count of [1, 2, 3, 4, 5]) {
      await userEvent.type(input(), `q${count}{Enter}`);
      await waitFor(() =>
        expect(screen.getAllByText('ok')).toHaveLength(count),
      );
    }

    const calls = fetchMock.mock.calls as [string, { body: string }][];
    const last = JSON.parse(calls.at(-1)?.[1].body ?? '{}') as {
      history: { question: string }[];
    };
    expect(last.history.map(({ question }) => question)).toEqual([
      'q2',
      'q3',
      'q4',
    ]);
  });
});
