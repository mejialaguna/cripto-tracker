import type { ReactNode } from 'react';

type GreetingProps = {
  name: string;
};

export function Greeting({ name }: GreetingProps): ReactNode {
  return (
    <h1 className='text-2xl font-bold'>
      Hello, {name}!
    </h1>
  );
}
