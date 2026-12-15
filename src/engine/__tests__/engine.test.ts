import { describe, expect, it } from 'vitest';
import { computeBackoffDelayMs } from '../backoff';
import { CircuitBreaker } from '../breaker';
import { comparePolicies } from '../comparator';
import { PRESET_POLICIES, PRESET_SCENARIOS } from '../presets';
import { createPrng } from '../prng';
import { runSimulation } from '../simulator';
import { AdaptiveThrottler } from '../throttler';

describe('backoff formulas', () => {
  it('bounds full, equal, and decorrelated jitter within maxDelayMs', () => {
    const rand = createPrng(99);
    for (let attempt = 0; attempt < 6; attempt++) {
      const full = computeBackoffDelayMs('full_jitter', attempt, 100, 1500, 100, rand);
      const equal = computeBackoffDelayMs('equal_jitter', attempt, 100, 1500, 100, rand);
      const decorr = computeBackoffDelayMs('decorrelated_jitter', attempt, 100, 1500, 300, rand);
      expect(full).toBeGreaterThanOrEqual(0);
      expect(full).toBeLessThanOrEqual(1500);
      expect(equal).toBeGreaterThanOrEqual(50);
      expect(equal).toBeLessThanOrEqual(1500);
      expect(decorr).toBeGreaterThanOrEqual(100);
      expect(decorr).toBeLessThanOrEqual(1500);
    }
  });
});

describe('CircuitBreaker statechart', () => {
  it('opens after threshold failures, gates half-open probes, and closes on probe success', () => {
    const breaker = new CircuitBreaker({
      enabled: true,
      failureThreshold: 3,
      cooldownMs: 1000,
      halfOpenMaxProbes: 2,
    });

    expect(breaker.getState(0)).toBe('CLOSED');
    breaker.recordFailure(100);
    breaker.recordFailure(200);
    expect(breaker.getState(200)).toBe('CLOSED');
    breaker.recordFailure(300);
    expect(breaker.getState(300)).toBe('OPEN');
    expect(breaker.tryAcquire(500)).toBe(false);

    // Cooldown elapses -> HALF_OPEN allows at most 2 concurrent probes
    expect(breaker.getState(1300)).toBe('HALF_OPEN');
    expect(breaker.tryAcquire(1300)).toBe(true);
    expect(breaker.tryAcquire(1300)).toBe(true);
    expect(breaker.tryAcquire(1300)).toBe(false);

    breaker.recordSuccess(1400);
    breaker.recordSuccess(1450);
    expect(breaker.getState(1450)).toBe('CLOSED');
  });

  it('re-opens immediately if a half-open probe fails', () => {
    const breaker = new CircuitBreaker({
      enabled: true,
      failureThreshold: 2,
      cooldownMs: 500,
      halfOpenMaxProbes: 2,
    });

    breaker.recordFailure(100);
    breaker.recordFailure(200);
    expect(breaker.getState(700)).toBe('HALF_OPEN');
    expect(breaker.tryAcquire(700)).toBe(true);
    breaker.recordFailure(750);
    expect(breaker.getState(750)).toBe('OPEN');
  });
});

describe('AdaptiveThrottler', () => {
  it('expires successes only after the rolling window boundary', () => {
    const throttler = new AdaptiveThrottler({ enabled: true, k: 2, maxRetryRatio: 0.2, windowMs: 100 });
    for (let i = 0; i < 10; i++) throttler.recordOutcome(0, true);
    for (let i = 0; i < 10; i++) throttler.recordOutcome(50, false);
    expect(throttler.getRejectionProbability(100)).toBe(0);
    expect(throttler.getRejectionProbability(101)).toBeCloseTo(10 / 11);
    expect(throttler.getRejectionProbability(151)).toBe(0);
  });

  it('increases rejection probability when failures outpace accepts beyond K', () => {
    const throttler = new AdaptiveThrottler({ enabled: true, k: 2.0, maxRetryRatio: 0.2 });
    for (let i = 0; i < 20; i++) {
      throttler.recordOutcome(i * 50, i < 4);
    }
    const prob = throttler.getRejectionProbability(1000);
    expect(prob).toBeGreaterThan(0.4);
    expect(prob).toBeLessThanOrEqual(0.95);
  });
});

describe('runSimulation & comparePolicies', () => {
  it('waits for the timeout and backoff before retrying a slow request', () => {
    const scenario = {
      ...PRESET_SCENARIOS[0], durationMs: 700, rps: 10, baseServiceLatencyMs: 500,
    };
    const result = runSimulation(scenario, PRESET_POLICIES[1]);
    expect(result.ticks[0].timedOut).toBe(1);
    // 350 ms timeout plus 200 ms backoff rounds up to the 600 ms tick.
    expect(result.ticks.map(t => t.scheduledRetries)).toEqual([0, 0, 0, 0, 0, 0, 1]);
  });

  it('starts backoff when the service returns an error', () => {
    const scenario = {
      ...PRESET_SCENARIOS[0], durationMs: 400, rps: 10, outageStartMs: 0,
      outageErrorRate: 1, outageLatencyMultiplier: 1,
    };
    const result = runSimulation(scenario, PRESET_POLICIES[1]);
    expect(result.ticks[0].timedOut).toBe(0);
    expect(result.ticks.map(t => t.scheduledRetries)).toEqual([0, 0, 0, 1]);
  });

  it('delivers one request per second at ten ticks per second', () => {
    const scenario = { ...PRESET_SCENARIOS[0], durationMs: 2000, rps: 1 };
    const result = runSimulation(scenario, PRESET_POLICIES[0]);
    expect(result.summary.totalFreshRequests).toBe(2);
    expect(result.ticks.filter(t => t.freshArrivals).map(t => t.timeMs)).toEqual([900, 1900]);
  });

  it('replays identical results for the same deterministic seed', () => {
    const scenario = PRESET_SCENARIOS[0];
    const policy = PRESET_POLICIES[2];
    const a = runSimulation(scenario, policy);
    const b = runSimulation(scenario, policy);
    expect(a.summary).toEqual(b.summary);
    expect(a.ticks.length).toBe(b.ticks.length);
  });

  it('reduces retry amplification and peak queue depth with adaptive budget vs naive exponential', () => {
    const scenario = PRESET_SCENARIOS[0];
    const results = comparePolicies(scenario, PRESET_POLICIES);
    const naive = results.find((r) => r.policy.id === 'naive-exp')!;
    const adaptive = results.find((r) => r.policy.id === 'adaptive-budget')!;

    expect(naive.summary.retryAmplification).toBeGreaterThan(adaptive.summary.retryAmplification);
    expect(adaptive.summary.peakQueueDepth).toBeLessThanOrEqual(naive.summary.peakQueueDepth);
  });
});
