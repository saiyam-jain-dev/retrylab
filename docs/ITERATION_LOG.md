# Iteration & Testing Log

By Saiyam Jain ([`saiyam-jain-dev`](https://github.com/saiyam-jain-dev)).

### 1. Flat Latency Hid Retry Amplification

Early runs simulated fixed error probabilities without queueing delay (`queueDepth * serviceTime`). Adding bounded queue capacity and load-dependent service latency exposed the real metastable overload behavior when brownouts end.

### 2. Half-Open Probe Bursts Tripped Recovered Breakers

Allowing all arriving requests through during `HALF_OPEN` caused a single slow response to reopen the breaker repeatedly. Adding `halfOpenProbesInFlight` caps concurrent probes until `halfOpenMaxProbes` succeed.

### 3. Deterministic Seed Replay

Replacing `Math.random()` with Mulberry32 (`createPrng(seed)`) made all 4-policy comparisons reproducible across browser refreshes and Vitest assertions.
