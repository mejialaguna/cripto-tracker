import type { ReactNode } from 'react';

type SkeletonProps = {
  className?: string;
};

/** Muted placeholder block for loading states; stilled under reduced motion. */
export function Skeleton({ className }: SkeletonProps): ReactNode {
  return (
    <div
      aria-hidden='true'
      className={`animate-pulse rounded bg-surface-2 motion-reduce:animate-none ${className ?? ''}`}
    />
  );
}
