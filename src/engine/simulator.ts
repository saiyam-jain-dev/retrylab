import { computeBackoffDelayMs } from './backoff';
import { CircuitBreaker } from './breaker';
import { createPrng } from './prng';
import { AdaptiveThrottler } from './throttler';
import type {
  PolicyConfig,
  ScenarioConfig,
  SimulationResult,
  TickTelemetry,
} from './types';

interface QueuedAttempt {
  requestId: number;
  attempt: number;
  prevDelayMs: number;
  enqueuedAtMs: number;
}

interface ScheduledRetry {
  dueAtMs: number;
  requestId: number;
  attempt: number;
  prevDelayMs: number;
}

function percentile95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Math.round(sorted[idx]);
}

export function runSimulation(
  scenario: ScenarioConfig,
  policy: PolicyConfig
): SimulationResult {
  const rand = createPrng(scenario.seed);
  const breaker = new CircuitBreaker({
    enabled: policy.breakerEnabled,
    failureThreshold: policy.breakerFailureThreshold,
    cooldownMs: policy.breakerCooldownMs,
    halfOpenMaxProbes: policy.halfOpenMaxProbes,
  });
  const throttler = new AdaptiveThrottler({
    enabled: policy.adaptiveThrottleEnabled,
    k: policy.adaptiveK,
    maxRetryRatio: policy.retryBudgetRatio,
  });

  const tickMs = Math.max(20, scenario.tickMs);
  const totalTicks = Math.max(1, Math.floor(scenario.durationMs / tickMs));
  const arrivalsPerTick = (scenario.rps * tickMs) / 1000;

  let nextRequestId = 1;
  let arrivalCarry = 0;
  const queue: QueuedAttempt[] = [];
  const retryWheel: ScheduledRetry[] = [];
  const ticks: TickTelemetry[] = [];
  const allLatencies: number[] = [];

  let totalFreshRequests = 0;
  let totalAttempts = 0;
  let succeededRequests = 0;
  let failedRequests = 0;
  let rejectedFastRequests = 0;
  let peakQueueDepth = 0;

  const scheduleRetry = (
    nowMs: number,
    requestId: number,
    attempt: number,
    prevDelayMs: number
  ): boolean => {
    if (attempt > policy.maxRetries) {
      return false;
    }
    if (!throttler.consumeRetryBudget()) {
      return false;
    }
    const delay = computeBackoffDelayMs(
      policy.backoff,
      attempt - 1,
      policy.baseDelayMs,
      policy.maxDelayMs,
      prevDelayMs,
      rand
    );
    retryWheel.push({
      dueAtMs: nowMs + delay,
      requestId,
      attempt,
      prevDelayMs: delay,
    });
    return true;
  };

  for (let i = 0; i < totalTicks; i++) {
    const nowMs = i * tickMs;
    const inOutage = nowMs >= scenario.outageStartMs && nowMs < scenario.outageEndMs;

    arrivalCarry += arrivalsPerTick;
    const freshArrivals = Math.floor(arrivalCarry);
    arrivalCarry -= freshArrivals;
    totalFreshRequests += freshArrivals;

    let rejectedByBreaker = 0;
    let rejectedByThrottle = 0;
    let droppedQueueFull = 0;
    let scheduledRetries = 0;
    let succeeded = 0;
    let failed = 0;
    let timedOut = 0;
    const tickLatencies: number[] = [];

    const tryEnqueue = (item: QueuedAttempt, isRetry: boolean) => {
      if (!isRetry && !throttler.shouldAllowFresh(nowMs, rand)) {
        rejectedByThrottle += 1;
        rejectedFastRequests += 1;
        return;
      }
      if (!breaker.tryAcquire(nowMs)) {
        rejectedByBreaker += 1;
        rejectedFastRequests += 1;
        throttler.recordOutcome(nowMs, false);
        return;
      }
      if (queue.length >= scenario.queueCapacity) {
        droppedQueueFull += 1;
        breaker.recordFailure(nowMs);
        throttler.recordOutcome(nowMs, false);
        const queuedNext = scheduleRetry(nowMs, item.requestId, item.attempt + 1, item.prevDelayMs);
        if (!queuedNext) failedRequests += 1;
        return;
      }
      queue.push(item);
    };

    // Process retries due at or before nowMs first
    for (let r = retryWheel.length - 1; r >= 0; r--) {
      if (retryWheel[r].dueAtMs <= nowMs) {
        const due = retryWheel.splice(r, 1)[0];
        scheduledRetries += 1;
        tryEnqueue(
          {
            requestId: due.requestId,
            attempt: due.attempt,
            prevDelayMs: due.prevDelayMs,
            enqueuedAtMs: nowMs,
          },
          true
        );
      }
    }

    for (let f = 0; f < freshArrivals; f++) {
      tryEnqueue(
        {
          requestId: nextRequestId++,
          attempt: 0,
          prevDelayMs: policy.baseDelayMs,
          enqueuedAtMs: nowMs,
        },
        false
      );
    }

    peakQueueDepth = Math.max(peakQueueDepth, queue.length);

    // Service up to `serviceConcurrency` slots per tick scaled to base latency
    const slotCapacity = Math.max(
      1,
      Math.round((scenario.serviceConcurrency * tickMs) / Math.max(10, scenario.baseServiceLatencyMs))
    );
    const toServe = Math.min(slotCapacity, queue.length);

    for (let s = 0; s < toServe; s++) {
      const item = queue.shift()!;
      totalAttempts += 1;

      const queueWaitMs = nowMs - item.enqueuedAtMs;
      const overloadFactor = 1 + queue.length / Math.max(1, scenario.serviceConcurrency);
      const jitterNoise = 0.8 + rand() * 0.4;
      const svcLatency =
        scenario.baseServiceLatencyMs *
        (inOutage ? scenario.outageLatencyMultiplier : 1) *
        overloadFactor *
        jitterNoise;
      const totalLatency = Math.round(queueWaitMs + svcLatency);
      tickLatencies.push(totalLatency);
      allLatencies.push(totalLatency);

      if (totalLatency > policy.timeoutMs) {
        timedOut += 1;
        failed += 1;
        breaker.recordFailure(nowMs);
        throttler.recordOutcome(nowMs, false);
        const queuedNext = scheduleRetry(nowMs, item.requestId, item.attempt + 1, item.prevDelayMs);
        if (!queuedNext) failedRequests += 1;
        continue;
      }

      const failProb = inOutage ? scenario.outageErrorRate : 0.01;
      if (rand() < failProb) {
        failed += 1;
        breaker.recordFailure(nowMs);
        throttler.recordOutcome(nowMs, false);
        const queuedNext = scheduleRetry(nowMs, item.requestId, item.attempt + 1, item.prevDelayMs);
        if (!queuedNext) failedRequests += 1;
        continue;
      }

      succeeded += 1;
      succeededRequests += 1;
      breaker.recordSuccess(nowMs);
      throttler.recordOutcome(nowMs, true);
    }

    ticks.push({
      timeMs: nowMs,
      inOutage,
      freshArrivals,
      scheduledRetries,
      succeeded,
      failed,
      rejectedByBreaker,
      rejectedByThrottle,
      droppedQueueFull,
      timedOut,
      queueDepth: queue.length,
      activeInFlight: toServe,
      p95LatencyMs: percentile95(tickLatencies),
      breakerState: breaker.getState(nowMs),
    });
  }

  // Remaining queued items at horizon count as unfinished failures
  failedRequests += queue.length + retryWheel.length;

  let recoveryTimeMs: number | null = null;
  for (const t of ticks) {
    if (t.timeMs >= scenario.outageEndMs) {
      const totalHandled = t.succeeded + t.failed + t.rejectedByBreaker + t.rejectedByThrottle + t.droppedQueueFull;
      if (totalHandled > 0 && t.succeeded / totalHandled >= 0.9 && t.queueDepth <= scenario.serviceConcurrency) {
        recoveryTimeMs = t.timeMs - scenario.outageEndMs;
        break;
      }
    }
  }

  const goodputPct =
    totalFreshRequests > 0 ? Math.round((succeededRequests / totalFreshRequests) * 1000) / 10 : 0;
  const retryAmplification =
    totalFreshRequests > 0 ? Math.round((totalAttempts / totalFreshRequests) * 100) / 100 : 1;

  return {
    policy,
    scenario,
    ticks,
    summary: {
      totalFreshRequests,
      totalAttempts,
      succeededRequests,
      failedRequests,
      rejectedFastRequests,
      goodputPct,
      retryAmplification,
      peakQueueDepth,
      p95LatencyMs: percentile95(allLatencies),
      recoveryTimeMs,
    },
  };
}
