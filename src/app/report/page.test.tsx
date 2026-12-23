import { render, screen } from '@testing-library/react';

import { getLatestReport } from '@/lib/ai/report/store';
import { isNewsEnabled } from '@/lib/news/enabled';

import ReportPage from './page';

jest.mock('@/lib/ai/report/store', () => ({ getLatestReport: jest.fn() }));
jest.mock('@/lib/news/enabled', () => ({ isNewsEnabled: jest.fn() }));

const report = {
  day: '2026-12-23',
  headline: 'Bitcoin slips',
  paragraphs: ['One.', 'Two.'],
  dataAsOf: new Date('2026-12-23T00:00:00Z'),
  model: 'claude-opus-5-6',
  sources: [{ label: 'Example Times: Fall', href: 'https://news.example/a' }],
};

async function show(sources = report.sources, hasNews = true): Promise<void> {
  jest.mocked(getLatestReport).mockResolvedValue({ ...report, sources });
  jest.mocked(isNewsEnabled).mockReturnValue(hasNews);
  render(await ReportPage());
}

describe('ReportPage', () => {
  it('links the stories and credits GDELT', async () => {
    await show();
    expect(
      screen.getByRole('link', { name: 'Example Times: Fall' }),
    ).toHaveAttribute('href', 'https://news.example/a');
    expect(screen.getByRole('link', { name: /GDELT/ })).toBeVisible();
  });

  it('shows no credit without stories', async () => {
    await show([]);
    expect(screen.queryByRole('link', { name: /GDELT/ })).toBeNull();
  });

  it('still says where the news of a saved report is from once news is off', async () => {
    await show(report.sources, false);
    expect(screen.queryByText(/It has no news\./)).toBeNull();
    expect(
      screen.getByText(/nobody checks what those stories say/),
    ).toBeVisible();
  });

  it('says that it has no news on a site without news', async () => {
    await show([], false);
    expect(screen.getByText(/It has no news\./)).toBeVisible();
    expect(screen.queryByText(/several outlets/)).toBeNull();
  });

  it('says that AI wrote it, but not which one', async () => {
    await show();
    expect(screen.getByText(/Written by AI/)).toBeVisible();
    expect(document.body).not.toHaveTextContent(/claude|opus/i);
  });
});
