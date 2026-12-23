import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SiteHeader } from './site-header';
import { THEME_KEY, THEME_SCRIPT } from './theme';

let mockPathname = '/';
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname }));

const root = document.documentElement;

function deviceIsDark(matches: boolean): void {
  window.matchMedia = jest.fn().mockReturnValue({ matches });
}

/** What the browser does with the script in the page's head. */
function loadPage(): void {
  delete root.dataset.theme;
  const script = document.createElement('script');
  script.textContent = THEME_SCRIPT;
  document.head.append(script);
  script.remove();
}

beforeEach(() => {
  mockPathname = '/';
  localStorage.clear();
  delete root.dataset.theme;
  deviceIsDark(false);
});

describe('the light and dark switch', () => {
  it.each([
    [false, 'dark', 'light'],
    [true, 'light', 'dark'],
  ])(
    'starts from the device (dark: %s) and remembers the choice',
    async (isDark, first, second) => {
      deviceIsDark(isDark);
      render(<SiteHeader hasChat />);
      const button = screen.getByRole('button', { name: /light and dark/ });
      await userEvent.click(button);
      expect(root.dataset.theme).toBe(first);
      expect(localStorage.getItem(THEME_KEY)).toBe(first);
      await userEvent.click(button);
      expect(root.dataset.theme).toBe(second);
    },
  );

  it('still switches when the browser blocks storage', async () => {
    const setItem = jest
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });
    render(<SiteHeader hasChat />);
    await userEvent.click(screen.getByRole('button'));
    expect(root.dataset.theme).toBe('dark');
    setItem.mockRestore();
  });
});

describe('the script before the first paint', () => {
  it.each([
    ['dark', 'dark'],
    ['light', 'light'],
    ['something else', undefined],
    [null, undefined],
  ])('with %s saved, sets %s', (saved, expected) => {
    if (saved !== null) {
      localStorage.setItem(THEME_KEY, saved);
    }
    loadPage();
    expect(root.dataset.theme).toBe(expected);
  });
});

describe('the menu', () => {
  it.each([
    ['/', 'Market', 'page'],
    ['/coin/btc', 'Market', 'true'],
    ['/report', 'Report', 'page'],
  ])('on %s marks %s', (pathname, label, current) => {
    mockPathname = pathname;
    render(<SiteHeader hasChat />);
    const marked = screen
      .getAllByRole('link')
      .filter((link) => link.hasAttribute('aria-current'));
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent(label);
    expect(marked[0]).toHaveAttribute('aria-current', current);
  });

  it('has no chat when the AI is off', () => {
    render(<SiteHeader hasChat={false} />);
    expect(screen.queryByRole('link', { name: 'Ask' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Report' })).toBeInTheDocument();
  });
});
