# RetryLab

Compare four retry policies during a simulated Postgres slowdown. RetryLab runs in your browser and exports each run as JSON.

Built by [Saiyam Jain](https://github.com/saiyam-jain-dev) for the Silicon Valley Buildathon.

## Run locally

Use Node.js 22.12 or newer.

```bash
git clone https://github.com/saiyam-jain-dev/retrylab.git
cd retrylab
npm ci
npm run dev
```

Open [RetryLab](http://localhost:5173). Run `npm test` for the engine tests and `npm run build` to check types and build the site in `dist/`.

## Try a six-second outage

1. Keep the default scenario and seed 42. Select **Naive Exponential Retries** in the comparison table.
2. Click **Play trace**. At 4 seconds the database slows down. Watch the queue and retry count until the outage ends at 10 seconds.
3. Select **Full Jitter + Circuit Breaker**. Compare the peak queue and the share of requests that succeeded.

| Policy | Peak queue | Goodput | p95 latency |
| --- | ---: | ---: | ---: |
| Naive Exponential Retries | 120 | 79.4% | 588 ms |
| Full Jitter + Circuit Breaker | 43 | 69.6% | 74 ms |

With jitter and the breaker, peak queue depth fell by 77 requests and goodput fell by 9.8 percentage points. The dashboard uses pp for percentage points. The latency figure only covers attempts that reached the service. A fast rejection never enters that sample.

Change the timeout or retry budget to add a custom row. **Export JSON** saves the selected policy, scenario, summary and trace. The [simulation notes](docs/SDLC_DESIGN.md) explain how to read the metrics.

## License

MIT ([LICENSE](LICENSE))
