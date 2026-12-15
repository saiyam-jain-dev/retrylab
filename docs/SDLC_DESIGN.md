# How RetryLab counts requests

The [simulator](../src/engine/simulator.ts) runs in fixed ticks. All presets use 100 ms ticks. Each policy starts with the same seed and arrival schedule. Different retry and throttle decisions can consume different random numbers.

## What happens in a tick

1. Due retries enter before new arrivals. Adaptive throttling checks only new arrivals. The circuit breaker checks both.
2. The queue rejects attempts when it fills. A rejection can schedule a retry immediately, subject to the backoff and retry budget.
3. The service takes attempts in queue order. Its capacity per tick depends on concurrency and base latency. The outage changes latency and error probability. Capacity stays fixed.
4. The engine records each outcome in the service tick. For a service error, backoff starts at the modeled response time. For a timeout, it starts at the client deadline. A retry runs on the first eligible later tick.

For example, an attempt that starts at 0 ms and times out at 350 ms with 200 ms of backoff can retry at 600 ms. The model records the timeout in the original service tick. It does not track individual in-flight completions.

## Reading the comparison

- **Goodput** measures the percentage of original requests that succeed. Outstanding requests at the end count as failures.
- **Retry amplification** divides serviced attempts by original requests. It can fall below 1 when the client rejects requests before service.
- **Peak queue** measures depth before service. The timeline shows the queue left after service.
- **p95 latency** includes queue wait and modeled service time per serviced attempt. It can exceed the client timeout. It excludes backoff and fast rejections.
- **Recovery** measures time until the first nonempty tick after the outage with at least 90% successful outcomes and queue depth at or below service concurrency. A value of 0 ms means the first eligible tick passed.

The [engine tests](../src/engine/__tests__/engine.test.ts) cover the timing rules, seeded replay, backoff bounds, breaker probes, throttling and policy comparisons.
