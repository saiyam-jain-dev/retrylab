import type { BreakerState } from './types';

export interface BreakerOptions {
  enabled: boolean;
  failureThreshold: number;
  cooldownMs: number;
  halfOpenMaxProbes: number;
}

export class CircuitBreaker {
  private state: BreakerState = 'CLOSED';
  private consecutiveFailures = 0;
  private openedAtMs = 0;
  private halfOpenProbesInFlight = 0;
  private halfOpenSuccesses = 0;
  private readonly opts: BreakerOptions;

  constructor(opts: BreakerOptions) {
    this.opts = opts;
  }

  getState(nowMs: number): BreakerState {
    if (!this.opts.enabled) {
      return 'CLOSED';
    }
    if (this.state === 'OPEN' && nowMs - this.openedAtMs >= this.opts.cooldownMs) {
      this.state = 'HALF_OPEN';
      this.halfOpenProbesInFlight = 0;
      this.halfOpenSuccesses = 0;
    }
    return this.state;
  }

  tryAcquire(nowMs: number): boolean {
    if (!this.opts.enabled) {
      return true;
    }
    const current = this.getState(nowMs);
    if (current === 'CLOSED') {
      return true;
    }
    if (current === 'OPEN') {
      return false;
    }
    if (this.halfOpenProbesInFlight < Math.max(1, this.opts.halfOpenMaxProbes)) {
      this.halfOpenProbesInFlight += 1;
      return true;
    }
    return false;
  }

  recordSuccess(nowMs: number): void {
    if (!this.opts.enabled) {
      return;
    }
    const current = this.getState(nowMs);
    if (current === 'HALF_OPEN') {
      this.halfOpenProbesInFlight = Math.max(0, this.halfOpenProbesInFlight - 1);
      this.halfOpenSuccesses += 1;
      if (this.halfOpenSuccesses >= Math.max(1, this.opts.halfOpenMaxProbes)) {
        this.state = 'CLOSED';
        this.consecutiveFailures = 0;
        this.halfOpenProbesInFlight = 0;
        this.halfOpenSuccesses = 0;
      }
      return;
    }
    this.consecutiveFailures = 0;
  }

  recordFailure(nowMs: number): void {
    if (!this.opts.enabled) {
      return;
    }
    const current = this.getState(nowMs);
    if (current === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.openedAtMs = nowMs;
      this.halfOpenProbesInFlight = 0;
      this.halfOpenSuccesses = 0;
      return;
    }
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= Math.max(1, this.opts.failureThreshold)) {
      this.state = 'OPEN';
      this.openedAtMs = nowMs;
    }
  }
}
