# RetryLab Design & SDLC Notes

By Saiyam Jain ([`saiyam-jain-dev`](https://github.com/saiyam-jain-dev)).

## Problem Scope

Client retry logic is deceptively hard to test before production traffic hits an outage. Naive exponential retries synchronize across callers, multiply load against a struggling database, and keep the downstream service pinned even after the underlying fault clears (metastable retry storm).

RetryLab runs a deterministic discrete-event simulation in the browser so engineers can test backoff formulas, circuit breakers, and client-side adaptive throttling across a multi-hop service chain before shipping config changes.

## Architecture and Module Seams

The simulation engine (`src/engine/`) is completely independent of React and DOM APIs so the exact same code runs in Vitest, Node CLI exports, and the browser UI:

1. `src/engine/prng.ts`: deterministic 32-bit Mulberry32 PRNG keyed by a user-editable integer seed.
2. `src/engine/backoff.ts`: pure delay functions for `none`, `fixed`, `exponential`, `full_jitter`, `equal_jitter`, and `decorrelated_jitter` (AWS architecture formulas).
3. `src/engine/breaker.ts`: three-state circuit breaker (`CLOSED`, `OPEN`, `HALF_OPEN`) with failure-rate window, open cooldown, and bounded half-open probe permits.
4. `src/engine/throttler.ts`: Google SRE adaptive client-side throttling (`max(0, (requests - k * accepts) / (requests + 1))`) plus retry token-bucket budget (`maxRetryRatio`) to cap retry amplification.
5. `src/engine/simulator.ts`: tick-driven discrete-event pipeline (`Client -> API Gateway -> Auth/Orders -> Postgres`) modeling bounded concurrency pools, bounded FIFO queues, queueing delay (`queueDepth * serviceTime / concurrency`), downstream brownout windows, and per-tick telemetry frames.
6. `src/engine/comparator.ts`: runs four policies against the exact same seed and traffic curve to quantify goodput, retry amplification, tail p95 latency, dropped requests, and recovery time.

## Hard Edge Cases Handled

### Metastable Overload After Fault Ends

When a brownout ends, queued retries from earlier ticks can exceed `maxConcurrency` and keep the downstream service saturated. Separating the ingress token budget from downstream queue admission prevents unbounded retry amplification from starving fresh requests.

### Synchronized Retry Spikes

Pure exponential backoff (`base * 2^attempt`) clusters retries at identical millisecond boundaries. Full jitter (`rand(0, cap)`) and decorrelated jitter (`min(maxDelay, rand(base, prev * 3))`) spread retries across the window and reduce peak concurrent queue depth.

### Half-Open Probe Floods

Allowing unlimited concurrent callers during `HALF_OPEN` can trip the breaker again on a single slow packet. The state machine tracks `halfOpenInFlight` separately and permits at most `halfOpenMaxProbes` simultaneous probes before closing or reopening.

## Verification Seams

Tests live at public seams rather than mocking internal state:

- Backoff bounds and decorrelated progression (`backoff.test.ts`).
- Circuit breaker state transitions (`CLOSED -> OPEN -> HALF_OPEN -> CLOSED` and probe cap enforcement in `breaker.test.ts`).
- Adaptive throttler rejection probability scaling (`throttler.test.ts`).
- End-to-end deterministic simulation invariants: identical seeds produce identical results, brownout triggers retry amplification without jitter, and full jitter + adaptive budget improves goodput and recovery time over naive retries (`simulator.test.ts`).
