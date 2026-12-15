import type { BackoffStrategy } from './types';

export function computeBackoffDelayMs(
  strategy: BackoffStrategy,
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  prevDelayMs: number,
  rand: () => number
): number {
  const safeBase = Math.max(1, baseDelayMs);
  const safeMax = Math.max(safeBase, maxDelayMs);
  const expCap = Math.min(safeMax, safeBase * Math.pow(2, Math.max(0, attempt)));

  switch (strategy) {
    case 'none':
      return 0;
    case 'fixed':
      return Math.min(safeMax, safeBase);
    case 'exponential':
      return Math.round(expCap);
    case 'full_jitter':
      return Math.round(rand() * expCap);
    case 'equal_jitter': {
      const half = expCap / 2;
      return Math.round(half + rand() * half);
    }
    case 'decorrelated_jitter': {
      const prev = Math.max(safeBase, prevDelayMs || safeBase);
      const upper = Math.min(safeMax, prev * 3);
      return Math.round(safeBase + rand() * Math.max(0, upper - safeBase));
    }
  }
}
