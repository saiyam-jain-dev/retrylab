import { useEffect, useMemo, useState } from 'react';
import { PolicyCompareTable } from './components/PolicyCompareTable';
import { TimelineChart } from './components/TimelineChart';
import { comparePolicies } from './engine/comparator';
import { PRESET_POLICIES, PRESET_SCENARIOS } from './engine/presets';
import { runSimulation } from './engine/simulator';
import type { BackoffStrategy, PolicyConfig, ScenarioConfig } from './engine/types';

const BACKOFF_LABELS: Array<{ value: BackoffStrategy; label: string }> = [
  { value: 'none', label: 'None (0 ms)' },
  { value: 'fixed', label: 'Fixed delay' },
  { value: 'exponential', label: 'Exponential (no jitter)' },
  { value: 'full_jitter', label: 'Full jitter' },
  { value: 'equal_jitter', label: 'Equal jitter' },
  { value: 'decorrelated_jitter', label: 'Decorrelated jitter' },
];

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [scenario, setScenario] = useState<ScenarioConfig>(() => ({ ...PRESET_SCENARIOS[0] }));
  const [policy, setPolicy] = useState<PolicyConfig>(() => ({ ...PRESET_POLICIES[2] }));
  const [cursorIndex, setCursorIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const presets = useMemo(() => comparePolicies(scenario), [scenario]);
  const activeResult = useMemo(
    () => presets.find(row => row.policy.id === policy.id) ?? runSimulation(scenario, policy),
    [presets, scenario, policy]
  );
  const comparisonRows = policy.id === 'custom' ? [...presets, activeResult] : presets;

  const naiveBaseline = comparisonRows.find((r) => r.policy.id === 'naive-exp')?.summary;
  const safeCursor = Math.min(activeResult.ticks.length - 1, Math.max(0, cursorIndex));
  const tick = activeResult.ticks[safeCursor];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCursorIndex((prev) => {
        if (prev + 1 >= activeResult.ticks.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 60);
    return () => window.clearInterval(timer);
  }, [playing, activeResult.ticks.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (e.defaultPrevented || (e.code === 'Space' && tag === 'BUTTON') || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => {
          if (!p && safeCursor >= activeResult.ticks.length - 1) setCursorIndex(0);
          return !p;
        });
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setPlaying(false);
        setCursorIndex((c) => Math.min(activeResult.ticks.length - 1, c + 5));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setPlaying(false);
        setCursorIndex((c) => Math.max(0, c - 5));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeResult.ticks.length, safeCursor]);

  const exportTrace = () => {
    const blob = new Blob([JSON.stringify(activeResult, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retrylab-${scenario.id}-${policy.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const goodputDelta = naiveBaseline
    ? activeResult.summary.goodputPct - naiveBaseline.goodputPct
    : 0;
  const ampDelta = naiveBaseline
    ? activeResult.summary.retryAmplification - naiveBaseline.retryAmplification
    : 0;
  const p95Delta = naiveBaseline
    ? activeResult.summary.p95LatencyMs - naiveBaseline.p95LatencyMs
    : 0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
            </svg>
          </div>
          <div>
            <h1>RetryLab</h1>
            <p>Simulate client backoff, circuit breakers, and retry storms during brownouts</p>
          </div>
        </div>
        <div className="toolbar">
          <select
            aria-label="Scenario preset"
            value={scenario.id}
            onChange={(e) => {
              const found = PRESET_SCENARIOS.find((s) => s.id === e.target.value);
              if (found) {
                setScenario({ ...found });
                setCursorIndex(0);
                setPlaying(false);
              }
            }}
          >
            {PRESET_SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            className="primary"
            onClick={() => {
              if (safeCursor >= activeResult.ticks.length - 1) setCursorIndex(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? 'Pause' : 'Play trace'}
            <span className="kbd">Space</span>
          </button>
          <button onClick={exportTrace}>Export JSON</button>
          <button onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <div className="workspace">
        <aside className="sidebar">
          <div className="control-group">
            <h2 className="group-title">Backoff policy</h2>
            <div className="field">
              <div className="field-head">
                <span>Formula</span>
              </div>
              <select
                aria-label="Backoff formula"
                value={policy.backoff}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    backoff: e.target.value as BackoffStrategy,
                  }))
                }
              >
                {BACKOFF_LABELS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <div className="field-head">
                <span>Max retries</span>
                <strong>{policy.maxRetries}</strong>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={1}
                aria-label="Max retries"
                value={policy.maxRetries}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    maxRetries: Number(e.target.value),
                  }))
                }
              />
            </div>

            <div className="field">
              <div className="field-head">
                <span>Client timeout</span>
                <strong>{policy.timeoutMs} ms</strong>
              </div>
              <input
                type="range"
                min={120}
                max={1000}
                step={10}
                aria-label="Client timeout"
                value={policy.timeoutMs}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    timeoutMs: Number(e.target.value),
                  }))
                }
              />
            </div>
          </div>

          <div className="control-group">
            <h2 className="group-title">Protection</h2>
            <div className="field">
              <div className="field-head">
                <span>Retry token budget</span>
                <strong>{policy.retryBudgetRatio.toFixed(2)}</strong>
              </div>
              <input
                type="range"
                min={0}
                max={10}
                step={0.05}
                aria-label="Retry token budget"
                value={policy.retryBudgetRatio}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    retryBudgetRatio: Number(e.target.value),
                  }))
                }
              />
            </div>

            <label className="toggle-row">
              <span>Circuit breaker</span>
              <input
                type="checkbox"
                checked={policy.breakerEnabled}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    breakerEnabled: e.target.checked,
                  }))
                }
              />
            </label>

            <label className="toggle-row">
              <span>Adaptive throttling</span>
              <input
                type="checkbox"
                checked={policy.adaptiveThrottleEnabled}
                onChange={(e) =>
                  setPolicy((p) => ({
                    ...p,
                    id: 'custom',
                    label: 'Custom policy',
                    adaptiveThrottleEnabled: e.target.checked,
                  }))
                }
              />
            </label>
          </div>

          <div className="control-group">
            <h2 className="group-title">Traffic & seed</h2>
            <div className="field">
              <div className="field-head">
                <span>Load rate</span>
                <strong>{scenario.rps} rps</strong>
              </div>
              <input
                type="range"
                min={100}
                max={800}
                step={20}
                aria-label="Load rate"
                value={scenario.rps}
                onChange={(e) => setScenario((s) => ({ ...s, rps: Number(e.target.value) }))}
              />
            </div>

            <div className="field">
              <div className="field-head">
                <span>Deterministic seed</span>
                <strong>{scenario.seed}</strong>
              </div>
              <input
                type="number"
                aria-label="Deterministic seed"
                value={scenario.seed}
                onChange={(e) => setScenario((s) => ({ ...s, seed: Number(e.target.value) || 1 }))}
              />
            </div>
          </div>
        </aside>

        <main className="main-column">
          <section className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Goodput</div>
              <div className="kpi-value">{activeResult.summary.goodputPct.toFixed(1)}%</div>
              <div className={`kpi-delta ${goodputDelta >= 0 ? 'ok' : 'bad'}`}>
                {goodputDelta >= 0 ? '+' : ''}{goodputDelta.toFixed(1)} pp vs naive exp
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Retry amplification</div>
              <div className="kpi-value">{activeResult.summary.retryAmplification.toFixed(2)}x</div>
              <div className={`kpi-delta ${ampDelta <= 0 ? 'ok' : 'bad'}`}>
                {ampDelta >= 0 ? '+' : ''}{ampDelta.toFixed(2)}x vs naive exp
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">p95 latency</div>
              <div className="kpi-value">{activeResult.summary.p95LatencyMs} ms</div>
              <div className={`kpi-delta ${p95Delta <= 0 ? 'ok' : 'bad'}`}>
                {p95Delta >= 0 ? '+' : ''}{p95Delta} ms vs naive exp
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Recovery after outage</div>
              <div className="kpi-value">
                {activeResult.summary.recoveryTimeMs === null
                  ? 'Unrecovered'
                  : `${activeResult.summary.recoveryTimeMs} ms`}
              </div>
              <div className="kpi-delta">
                Peak queue {activeResult.summary.peakQueueDepth} | Fast reject {activeResult.summary.rejectedFastRequests}
              </div>
            </div>
          </section>

          <div className="card">
            <div className="card-header">
              <h2>Service chain &amp; tick trace</h2>
              {tick && (
                <div className="status-inline">
                  <span className={`dot ${tick.breakerState}`} />
                  <span>Breaker {tick.breakerState.toLowerCase()}</span>
                </div>
              )}
            </div>

            {tick && (
              <div className="topology">
                <span className="hop">Client ({tick.freshArrivals} req/tick)</span>
                <span>-&gt;</span>
                <span className={`hop ${tick.breakerState === 'OPEN' ? 'open' : ''}`}>
                  Breaker ({tick.breakerState})
                </span>
                <span>-&gt;</span>
                <span className="hop">Queue ({tick.queueDepth}/{scenario.queueCapacity})</span>
                <span>-&gt;</span>
                <span className={`hop ${tick.inOutage ? 'outage' : ''}`}>
                  Postgres ({tick.inOutage ? 'Brownout' : 'Healthy'})
                </span>
              </div>
            )}

            <div className="chart-legend">
              <span><i className="swatch" style={{ background: 'var(--ok)' }} />Succeeded</span>
              <span><i className="swatch" style={{ background: 'var(--warn)' }} />Scheduled retries</span>
              <span><i className="swatch" style={{ background: 'var(--accent)' }} />Queue depth</span>
              <span><i className="swatch" style={{ background: 'var(--bad)' }} />Rejected fast</span>
            </div>

            <TimelineChart
              ticks={activeResult.ticks}
              cursorIndex={safeCursor}
              outageStartMs={scenario.outageStartMs}
              outageEndMs={scenario.outageEndMs}
              queueCapacity={scenario.queueCapacity}
              onSelectTick={(idx) => {
                setPlaying(false);
                setCursorIndex(idx);
              }}
            />

            {tick && (
              <div className="scrub-bar">
                <span>t = {(tick.timeMs / 1000).toFixed(1)}s</span>
                <input
                  type="range"
                  aria-label="Scrub simulation timeline"
                  min={0}
                  max={Math.max(0, activeResult.ticks.length - 1)}
                  value={safeCursor}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursorIndex(Number(e.target.value));
                  }}
                />
                <span>
                  <span className="kbd">&larr;</span> <span className="kbd">&rarr;</span> step &middot; ok {tick.succeeded} &middot; retry {tick.scheduledRetries} &middot; drop {tick.droppedQueueFull}
                </span>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Policy comparison (seed {scenario.seed})</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Select a row to apply its policy
              </span>
            </div>
            <PolicyCompareTable
              rows={comparisonRows}
              activePolicyId={policy.id}
              onSelectPolicy={(id) => {
                const found = PRESET_POLICIES.find((p) => p.id === id);
                if (found) setPolicy({ ...found });
              }}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
