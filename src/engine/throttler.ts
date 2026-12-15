/**
 * Google SRE client-side adaptive throttling + retry token-bucket budget.
 * Rejection probability: max(0, (requests - K * accepts) / (requests + 1)).
 */
export class AdaptiveThrottler {
  private readonly enabled: boolean;
  private readonly k: number;
  private readonly maxRetryRatio: number;
  private readonly windowMs: number;
  private readonly events: Array<{ timeMs: number; accepted: boolean }> = [];
  private accepts = 0;
  private retryTokens = 10;
  private readonly maxTokens = 100;

  constructor(opts: { enabled: boolean; k: number; maxRetryRatio: number; windowMs?: number }) {
    this.enabled = opts.enabled;
    this.k = Math.max(1.1, opts.k);
    this.maxRetryRatio = Math.max(0, opts.maxRetryRatio);
    this.windowMs = opts.windowMs ?? 10000;
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    while (this.events.length > 0 && this.events[0].timeMs < cutoff) {
      if (this.events.shift()?.accepted) this.accepts -= 1;
    }
  }

  getRejectionProbability(nowMs: number): number {
    if (!this.enabled) {
      return 0;
    }
    this.prune(nowMs);
    const requests = this.events.length;
    if (requests < 10) {
      return 0;
    }
    const prob = (requests - this.k * this.accepts) / (requests + 1);
    return Math.max(0, Math.min(0.95, prob));
  }

  shouldAllowFresh(nowMs: number, rand: () => number): boolean {
    if (!this.enabled) {
      return true;
    }
    const p = this.getRejectionProbability(nowMs);
    return rand() >= p;
  }

  consumeRetryBudget(): boolean {
    if (this.maxRetryRatio <= 0) {
      return false;
    }
    if (this.retryTokens >= 1) {
      this.retryTokens -= 1;
      return true;
    }
    return false;
  }

  recordOutcome(nowMs: number, accepted: boolean): void {
    if (this.enabled) {
      this.prune(nowMs);
      this.events.push({ timeMs: nowMs, accepted });
      if (accepted) this.accepts += 1;
    }
    if (accepted) {
      this.retryTokens = Math.min(this.maxTokens, this.retryTokens + this.maxRetryRatio);
    }
  }
}
