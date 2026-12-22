import type { ReactNode } from 'react';

import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PriceChart } from '@/components/market/price-chart';
import { RangeToggle } from '@/components/market/range-toggle';
import { trendStyle } from '@/components/market/trend';
import { CoinForecastCard } from '@/components/predictions/coin-forecast-card';
import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatUpdated,
} from '@/lib/format';
import { isPredictable } from '@/lib/predictions/predict';
import { getCoinForecast } from '@/lib/predictions/read';
import { getCoinDetail, parseRange } from '@/lib/prices/detail';

import type { Metadata } from 'next';

// Live data — render per request rather than freezing at build time.
export const dynamic = 'force-dynamic';

type CoinPageProps = {
  params: Promise<{ symbol: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({
  params,
}: CoinPageProps): Promise<Metadata> {
  const { symbol } = await params;
  return { title: `${symbol.toUpperCase()} — Cripto Tracker` };
}

function Stat({ label, value }: { label: string; value: string }): ReactNode {
  return (
    <div className='rounded-lg border border-line bg-surface p-4'>
      <p className='text-[10px] uppercase tracking-widest text-faint'>
        {label}
      </p>
      <p className='mt-1 font-mono text-lg tabular-nums text-ink'>{value}</p>
    </div>
  );
}

export default async function CoinPage({
  params,
  searchParams,
}: CoinPageProps): Promise<ReactNode> {
  const { symbol } = await params;
  const range = parseRange((await searchParams).range);
  const detail = await getCoinDetail(symbol, range);
  if (detail === null) {
    notFound();
  }

  const { coin, history, changePct, missingHours } = detail;
  const predictable = isPredictable(coin.coingeckoId);
  const forecast = predictable ? await getCoinForecast(coin.assetId) : null;
  const { color, textClass, arrow } = trendStyle(changePct);
  const prices = history.map((point) => point.price);
  const high = prices.length > 0 ? Math.max(...prices) : null;
  const low = prices.length > 0 ? Math.min(...prices) : null;

  return (
    <main className='relative z-10 mx-auto min-h-screen max-w-4xl px-5 py-12 sm:px-8 sm:py-16'>
      <Link
        href='/'
        className='font-mono text-xs uppercase tracking-widest text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-signal'
      >
        ← Market
      </Link>

      <header className='rise mt-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6'>
        <div className='flex items-center gap-4'>
          <span className='flex size-12 items-center justify-center rounded-lg border border-line bg-surface-2 font-display text-2xl text-ink'>
            {coin.symbol.slice(0, 1)}
          </span>
          <div>
            <p className='font-mono text-sm uppercase tracking-wide text-muted'>
              {coin.symbol}
            </p>
            <h1 className='font-display text-4xl leading-none text-ink'>
              {coin.name}
            </h1>
          </div>
        </div>
        <div className='text-right'>
          <p className='font-mono text-3xl font-medium tabular-nums text-ink'>
            {formatPrice(coin.price)}
          </p>
          <p className={`font-mono text-sm tabular-nums ${textClass}`}>
            <span aria-hidden='true'>{arrow}</span> {formatPercent(changePct)}
            <span className='text-faint'> · {range}</span>
          </p>
        </div>
      </header>

      <div className='rise mt-6 flex items-center justify-between gap-4'>
        <p className='font-mono text-xs uppercase tracking-widest text-faint'>
          Price history
        </p>
        <RangeToggle symbol={coin.symbol} active={range} />
      </div>

      <section className='rise mt-4'>
        {history.length > 0 ? (
          <PriceChart points={history} color={color} rangeLabel={range} />
        ) : (
          <div className='flex h-48 items-center justify-center rounded-lg border border-dashed border-line bg-surface/50 text-center text-sm text-muted'>
            No price history recorded for this range yet.
          </div>
        )}
      </section>

      <section className='rise mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4'>
        <Stat label='High' value={high === null ? '—' : formatPrice(high)} />
        <Stat label='Low' value={low === null ? '—' : formatPrice(low)} />
        <Stat label='Mkt Cap' value={formatCompactUsd(coin.marketCap)} />
        <Stat label='Vol 24h' value={formatCompactUsd(coin.volume24h)} />
      </section>

      {predictable && <CoinForecastCard forecast={forecast} />}

      <footer className='mt-8 border-t border-line pt-4 font-mono text-[11px] leading-relaxed text-faint'>
        Updated {formatUpdated(coin.bucketTs)} ·{' '}
        {missingHours === 0
          ? 'complete hourly coverage'
          : `${missingHours} missing hourly buckets`}{' '}
        in this window · derived from one canonical hourly series.
      </footer>
    </main>
  );
}
