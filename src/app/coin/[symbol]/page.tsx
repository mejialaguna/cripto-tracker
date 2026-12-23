import type { ReactNode } from 'react';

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
    <div>
      <dt className='text-sm text-muted'>{label}</dt>
      <dd className='text-xl font-medium tabular-nums text-ink'>{value}</dd>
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

  const { coin, history, extremes, changePct, missingHours } = detail;
  const predictable = isPredictable(coin.coingeckoId);
  const forecast = predictable ? await getCoinForecast(coin.assetId) : null;
  const { color, textClass, arrow } = trendStyle(changePct);
  const rangeLabel = range.replace('d', ' days');

  return (
    <main>
      <header className='rise flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
        <div>
          <p className='text-muted'>{coin.symbol}</p>
          <h1 className='font-display text-[2.625rem] leading-none font-medium text-ink'>
            {coin.name}
          </h1>
        </div>
        <p className='flex flex-wrap items-baseline gap-x-4 tabular-nums'>
          <span className='text-[2.625rem] leading-none font-medium text-ink'>
            {formatPrice(coin.price)}
          </span>
          <span className={`text-lg font-semibold ${textClass}`}>
            <span aria-hidden='true'>{arrow}</span> {formatPercent(changePct)}{' '}
            in {rangeLabel}
          </span>
        </p>
      </header>

      <section className='rise mt-6 flex flex-col gap-4 rounded-xl border border-line bg-surface p-5'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h2 className='text-lg font-semibold text-ink'>
            Price over {rangeLabel}
          </h2>
          <RangeToggle symbol={coin.symbol} active={range} />
        </div>

        {history.length > 0 ? (
          <PriceChart points={history} color={color} rangeLabel={rangeLabel} />
        ) : (
          <div className='flex h-48 items-center justify-center rounded-lg border border-dashed border-line text-center text-muted'>
            No price history recorded for this range yet.
          </div>
        )}

        <dl className='grid grid-cols-2 gap-4 border-t border-line pt-4 md:grid-cols-4'>
          <Stat
            label='Highest'
            value={extremes === null ? '—' : formatPrice(extremes.high)}
          />
          <Stat
            label='Lowest'
            value={extremes === null ? '—' : formatPrice(extremes.low)}
          />
          <Stat label='Market cap' value={formatCompactUsd(coin.marketCap)} />
          <Stat
            label='Volume in 24 hours'
            value={formatCompactUsd(coin.volume24h)}
          />
        </dl>
      </section>

      {predictable && <CoinForecastCard forecast={forecast} />}

      <footer className='mt-8 border-t border-line pt-4 text-sm text-muted'>
        Updated {formatUpdated(coin.bucketTs)}.{' '}
        {missingHours === 0
          ? 'No hour is missing'
          : `${missingHours} ${missingHours === 1 ? 'hour is' : 'hours are'} missing`}{' '}
        in this window.
      </footer>
    </main>
  );
}
