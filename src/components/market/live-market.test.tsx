import { act, fireEvent, render, screen } from '@testing-library/react';

import type { LivePricesResponse } from '@/lib/prices/live-contract';
import type { CoinOverview } from '@/lib/prices/overview';

import { LiveMarket } from './live-market';

const mockRefresh = jest.fn();
const mockRouter = { refresh: mockRefresh };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));

const HOUR_MS = 60 * 60 * 1000;
const NOW = new Date('2026-12-23T19:30:00Z');
const savedAt = new Date('2026-12-23T19:00:00Z');

const bitcoin: CoinOverview = {
  assetId: 1,
  symbol: 'BTC',
  name: 'Bitcoin',
  price: 110,
  updatedAt: savedAt,
  history: Array.from({ length: 25 }, (_, index) => ({
    bucketTs: new Date(savedAt.getTime() - (24 - index) * HOUR_MS),
    price: index === 24 ? 110 : 100 + index / 10,
  })),
  marketCap: null,
  volume24h: null,
};

/** The same coin after the server saved more hours. */
function hoursLater(coin: CoinOverview, hours: number): CoinOverview {
  const added = Array.from({ length: hours }, (_, index) => ({
    bucketTs: new Date(coin.updatedAt.getTime() + (index + 1) * HOUR_MS),
    price: 111 + index,
  }));
  return {
    ...coin,
    price: 110 + hours,
    updatedAt: new Date(coin.updatedAt.getTime() + hours * HOUR_MS),
    history: [...coin.history.slice(hours), ...added],
  };
}

/** jsdom has no pointer events, and without one the position is lost. */
class FakePointerEvent extends MouseEvent {
  readonly pointerType: string;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? '';
  }
}
Object.defineProperty(window, 'PointerEvent', { value: FakePointerEvent });

const fetchMock = jest.fn();
const realFetch = globalThis.fetch;

function answer(price: number, updatedAt: string): void {
  const body: LivePricesResponse = {
    prices: [{ symbol: 'BTC', price, updatedAt }],
  };
  fetchMock.mockResolvedValue({ ok: true, json: () => Promise.resolve(body) });
}

async function pass(ms: number): Promise<void> {
  await act(() => jest.advanceTimersByTimeAsync(ms));
}

/** jsdom has no layout, so the chart gets a width of 240 px: 10 px an hour. */
function chart(): HTMLElement {
  const element = screen.getByTestId('chart-BTC');
  jest
    .spyOn(element, 'getBoundingClientRect')
    .mockReturnValue({ left: 0, width: 240 } as DOMRect);
  return element;
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  fetchMock.mockReset();
  mockRefresh.mockReset();
  globalThis.fetch = fetchMock;
  window.matchMedia = jest.fn().mockReturnValue({ matches: false });
});

afterEach(() => {
  jest.useRealTimers();
  globalThis.fetch = realFetch;
});

describe('LiveMarket', () => {
  it('glides from the saved price to each new live one', async () => {
    answer(120, '2026-12-23T19:29:50Z');
    render(<LiveMarket coins={[bitcoin]} />);
    expect(screen.getByText('$110.00')).toBeInTheDocument();
    expect(screen.getByText('Hourly prices')).toBeInTheDocument();
    expect(screen.getByText('+10.00%')).toBeInTheDocument();

    await pass(50);
    await pass(300);
    expect(screen.queryByText('$110.00')).not.toBeInTheDocument();
    expect(screen.queryByText('$120.00')).not.toBeInTheDocument();
    await pass(2_000);
    expect(screen.getByText('$120.00')).toHaveClass('flash-up');
    expect(screen.getByText('+20.00%')).toBeInTheDocument();
    expect(screen.getByText(/^Live · price from/)).toBeInTheDocument();

    answer(90, '2026-12-23T19:30:55Z');
    await pass(65_000);
    await pass(2_000);
    expect(screen.getByText('$90.00')).toHaveClass('flash-down');
  });

  it('keeps the saved price without live ones, or when they are older', async () => {
    answer(120, '2026-12-23T18:59:00Z');
    render(<LiveMarket coins={[bitcoin]} />);
    await pass(3_000);
    expect(screen.getByText('$110.00')).toBeInTheDocument();
    expect(screen.getByText('Hourly prices')).toBeInTheDocument();
  });

  it('keeps to 24 hours in a page that stays open, and asks for new hours', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    jest.setSystemTime(new Date('2026-12-23T19:59:00Z'));
    const { unmount } = render(<LiveMarket coins={[bitcoin]} />);
    await pass(60_000);
    expect(mockRefresh).not.toHaveBeenCalled();
    unmount();

    // Ten hours later the price 24 hours before is that of 05:00: $101.00.
    jest.setSystemTime(new Date('2026-12-24T05:10:00Z'));
    answer(202, '2026-12-24T05:09:50Z');
    render(<LiveMarket coins={[bitcoin]} />);
    await pass(50);
    await pass(2_000);
    expect(screen.getByText('+100.00%')).toBeInTheDocument();
    fireEvent.pointerMove(chart(), { clientX: 0, pointerType: 'mouse' });
    expect(screen.getByText(/Dec 23, 05:00 UTC/)).toBeInTheDocument();

    await pass(60_000);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('asks for prices only while the page is visible', async () => {
    const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    answer(120, '2026-12-23T19:29:50Z');
    render(<LiveMarket coins={[bitcoin]} />);
    await pass(5 * 60_000);
    expect(fetchMock).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    fireEvent(document, new Event('visibilitychange'));
    await pass(50);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    hidden.mockRestore();
  });

  it('says now only on the coins that have a live price', async () => {
    answer(120, '2026-12-23T19:29:50Z');
    render(
      <LiveMarket
        coins={[
          bitcoin,
          { ...bitcoin, assetId: 2, symbol: 'ETH', name: 'Ethereum' },
        ]}
      />,
    );
    await pass(3_000);
    expect(screen.getByRole('link', { name: /Bitcoin/ })).toHaveTextContent(
      'Now',
    );
    const ethereum = screen.getByRole('link', { name: /Ethereum/ });
    expect(ethereum).toHaveTextContent('Dec 23, 19:00 UTC');
    expect(ethereum).not.toHaveTextContent('Now');
  });

  it('stops saying live when no new price comes', async () => {
    answer(120, '2026-12-23T19:29:50Z');
    render(<LiveMarket coins={[bitcoin]} />);
    await pass(3_000);
    expect(screen.getByText(/^Live/)).toBeInTheDocument();
    await pass(6 * 60_000);
    expect(screen.getByText('Hourly prices')).toBeInTheDocument();
  });

  it('shows the price and hour under the pointer, and the last one after', () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<LiveMarket coins={[bitcoin]} />);
    fireEvent.pointerMove(chart(), { clientX: 51, pointerType: 'mouse' });
    expect(screen.getByText('$100.50')).toBeInTheDocument();
    expect(screen.getByText(/Dec 23, 00:00 UTC/)).toBeInTheDocument();
    fireEvent.pointerLeave(chart());
    expect(screen.getByText('$110.00')).toBeInTheDocument();
  });

  it.each([
    ['a tap', { endX: 52, heldMs: 100 }, false],
    ['a drag that ends outside the graph', { endX: 120, heldMs: 100 }, true],
    ['a long touch', { endX: 50, heldMs: 900 }, true],
  ])('handles the click after %s', (_, { endX, heldMs }, isStopped) => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<LiveMarket coins={[bitcoin]} />);
    const link = screen.getByRole('link');
    const at = (type: string, timeStamp: number, clientX: number): Event => {
      const event = new FakePointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX,
        pointerType: 'touch',
      });
      Object.defineProperty(event, 'timeStamp', { value: timeStamp });
      return event;
    };
    fireEvent(chart(), at('pointerdown', 1_000, 50));
    fireEvent(chart(), at('pointermove', 1_050, endX));
    // Without a router Next's link does nothing, so only the card can stop it.
    const click = at('click', 1_000 + heldMs, endX);
    fireEvent(link, click);
    expect(click.defaultPrevented).toBe(isStopped);
  });

  it('keeps the line in time order when several saved hours come at once', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    const { rerender } = render(<LiveMarket coins={[bitcoin]} />);
    const expectTimeOrder = (): void => {
      const line = chart().querySelector('path[fill="none"]');
      const xs = [
        ...(line?.getAttribute('d') ?? '').matchAll(/[ML]([\d.]+),/g),
      ].map(([, x]) => Number(x));
      expect(xs).toHaveLength(25);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      expect(xs.at(-1)).toBe(100);
    };
    expectTimeOrder();
    rerender(<LiveMarket coins={[hoursLater(bitcoin, 3)]} />);
    expectTimeOrder();
    await pass(50);
    expectTimeOrder();
    await pass(2_000);
    expectTimeOrder();
  });

  it('stays on the chosen hour when a new hour starts', async () => {
    jest.setSystemTime(new Date('2026-12-23T19:59:00Z'));
    answer(120, '2026-12-23T19:58:50Z');
    const { rerender } = render(<LiveMarket coins={[bitcoin]} />);
    await pass(2_000);
    const link = screen.getByRole('link');
    const spoken = link.querySelector('[aria-live]');
    fireEvent.keyDown(link, { key: 'ArrowLeft' });
    fireEvent.keyDown(link, { key: 'ArrowLeft' });
    expect(spoken).toHaveTextContent('$102.30, Dec 23, 18:00 UTC');

    answer(130, '2026-12-23T20:00:30Z');
    await pass(70_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(spoken).toHaveTextContent('$102.30, Dec 23, 18:00 UTC');

    rerender(<LiveMarket coins={[hoursLater(bitcoin, 1)]} />);
    expect(spoken).toHaveTextContent('$102.30, Dec 23, 18:00 UTC');
    fireEvent.keyDown(link, { key: 'ArrowRight' });
    expect(spoken).toHaveTextContent('$110.00, Dec 23, 19:00 UTC');
  });

  it('looks back with the arrow keys', () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<LiveMarket coins={[bitcoin]} />);
    const link = screen.getByRole('link');
    const spoken = link.querySelector('[aria-live]');
    fireEvent.keyDown(link, { key: 'ArrowLeft' });
    expect(spoken).toHaveTextContent('$102.30, Dec 23, 18:00 UTC');
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(spoken).toBeEmptyDOMElement();

    // Alt+Left is the browser's Back.
    expect(fireEvent.keyDown(link, { key: 'ArrowLeft', altKey: true })).toBe(
      true,
    );
    expect(spoken).toBeEmptyDOMElement();
  });
});
