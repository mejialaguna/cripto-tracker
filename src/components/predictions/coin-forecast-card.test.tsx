import { render, screen } from '@testing-library/react';

import type { CoinForecast } from '@/lib/predictions/forecast';

import { CoinForecastCard } from './coin-forecast-card';

const forecast: CoinForecast = {
  asOf: new Date('2026-12-23T19:00:00Z'),
  targetHour: new Date('2026-12-23T20:00:00Z'),
  basePrice: 48_719,
  direction: 'up',
  probabilities: { up: 0.416, flat: 0.17, down: 0.414 },
  confidencePct: 41.6,
  targetPrice: 48_730.5,
  targetLow: 48_300,
  targetHigh: 49_100,
};

describe('CoinForecastCard', () => {
  it('shows the chance of each direction and the price range', () => {
    const { container } = render(<CoinForecastCard forecast={forecast} />);

    expect(
      screen.getAllByRole('listitem').map(({ textContent }) => textContent),
    ).toEqual(['Up42%', 'Flat17%', 'Down41%']);
    expect(container).toHaveTextContent('Guessed price in one hour$48,730.50');
    expect(container).toHaveTextContent('Between $48,300.00 and $49,100.00');
  });

  it('says that it is an experiment, and from which hour it is', () => {
    const { container } = render(<CoinForecastCard forecast={forecast} />);

    expect(container).toHaveTextContent(
      'An experiment: the next hour is close to a coin flip. Not financial advice. Made from the price of Dec 23, 19:00 UTC, $48,719.00.',
    );
    expect(
      screen.getByRole('link', { name: 'See how often it is right' }),
    ).toHaveAttribute('href', '/predictions');
  });

  it('gives no numbers without a forecast', () => {
    const { container } = render(<CoinForecastCard forecast={null} />);

    expect(container).toHaveTextContent('Not enough recent hourly data');
    expect(container).toHaveTextContent('An experiment');
    expect(container).not.toHaveTextContent(/[$%]/);
  });
});
