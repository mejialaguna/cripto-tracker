import { render, screen } from '@testing-library/react';

import { Greeting } from './greeting';

describe('Greeting', () => {
  it('renders the provided name', () => {
    render(<Greeting name='world' />);
    expect(
      screen.getByRole('heading', { name: /hello, world/i }),
    ).toBeInTheDocument();
  });
});
