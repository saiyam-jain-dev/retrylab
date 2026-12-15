# RetryLab

RetryLab is a browser-based simulator for retry storms, backoff jitter, circuit breakers, and client-side adaptive throttling. I built it for the **Silicon Valley Buildathon** so developers can test how client retry policies behave during a downstream brownout before pushing config changes to production.

By Saiyam Jain ([`saiyam-jain-dev`](https://github.com/saiyam-jain-dev)).

## Why RetryLab

Most retry helpers look harmless in unit tests (`maxRetries: 3`, exponential delay) until a database slows down in production. Synchronized callers amplify load (`2x` to `4x` normal traffic), fill bounded worker queues, and keep the downstream service pinned even after the initial outage ends.

RetryLab runs a deterministic discrete-event simulation (`Client -> Circuit Breaker -> Bounded Queue -> Downstream Postgres`) in TypeScript so you can scrub millisecond-by-millisecond through an outage, compare four policies against the exact same traffic seed, and export JSON traces.

## What Is Implemented

The simulation engine in `src/engine/` is separate from React so every formula runs identically in Vitest and the browser:

- Six backoff formulas (`none`, `fixed`, `exponential`, `full_jitter`, `equal_jitter`, `decorrelated_jitter`) powered by a seedable 32-bit Mulberry32 PRNG.
- A three-state circuit breaker (`CLOSED`, `OPEN`, `HALF_OPEN`) with failure threshold counting, cooldown windows, and bounded concurrent half-open probes.
- Google SRE adaptive client-side throttling combined with a retry token-bucket budget to cap retry amplification.
- Side-by-side policy comparison across goodput percentage, retry amplification ratio, peak queue depth, p95 latency, and recovery time after the outage clears.
- Timeline scrubbing, animated trace playback, dark/light themes, and JSON report export.

See [docs/SDLC_DESIGN.md](docs/SDLC_DESIGN.md) for the architecture and [docs/ITERATION_LOG.md](docs/ITERATION_LOG.md) for how testing shaped the simulator.

## Run Locally

Requires Node.js 20 or newer.

```bash
git clone https://github.com/saiyam-jain-dev/retrylab.git
cd retrylab
npm install
npm test
npm run dev
```

Open `http://localhost:5173`. To verify types and produce the static `dist/` bundle:

```bash
npm run typecheck
npm run build
```

## License

MIT ([LICENSE](LICENSE))
