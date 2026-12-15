import { useEffect, useMemo, useState } from 'react';
import { PolicyCompareTable } from './components/PolicyCompareTable';
import { TimelineChart } from './components/TimelineChart';
import { comparePolicies } from './engine/comparator';
import { PRESET_POLICIES, PRESET_SCENARIOS } from './engine/presets';
import { runSimulation } from './engine/simulator';
import type { BackoffStrategy, PolicyConfig, ScenarioConfig } from './engine/types';

const BACKOFF_LABELS: Array<{ value: BackoffStrategy; label: string }> = [
  { value: 'none', label: 'None (0 ms)' },
  { value: 'fixed', label: 'Fixed Delay' },
  { value: 'exponential', label: 'Exponential (No Jitter)' },
  { value: 'full_jitter', label: 'Full Jitter' },
  { value: 'equal_jitter', label: 'Equal Jitter' },
  { value: 'decorrelated_jitter', label: 'Decorrelated Jitter' },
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

  const activeResult = useMemo(() => runSimulation(scenario, policy), [scenario, policy]);

  const comparisonRows = useMemo(() => {
    const basePresets = PRESET_POLICIES.map((p) => (p.id === policy.id ? policy : p));
    const hasCustom = !basePresets.some((p) => p.id === policy.id);
    return comparePolicies(scenario, hasCustom ? [...basePresets, policy] : basePresets);
  }, [scenario, policy]);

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

  const exportTrace = () => {
    const blob = new Blob([JSON.stringify(activeResult, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `retrylab-${scenario.id}-${policy.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <h1>RetryLab</h1>
          <p>Discrete-event retry storm, jitter, circuit breaker, and adaptive throttling simulator</p>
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
            {playing ? 'Pause' : 'Play Trace'}
          </button>
          <button onClick={exportTrace}>Export JSON</button>
          <button onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
            {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>
      </header>

      <section className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Goodput</div>
          <div className={`kpi-value ${activeResult.summary.goodputPct >= 80 ? 'ok' : 'warn'}`}>
            {activeResult.summary.goodputPct}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Retry Amplification</div>
          <div className={`kpi-value ${activeResult.summary.retryAmplification > 1.8 ? 'bad' : 'ok'}`}>
            {activeResult.summary.retryAmplification.toFixed(2)}x
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Peak Queue Depth</div>
          <div className="kpi-value">{activeResult.summary.peakQueueDepth}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">p95 Latency</div>
          <div className="kpi-value">{activeResult.summary.p95LatencyMs} ms</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Rejected Fast</div>
          <div className="kpi-value">{activeResult.summary.rejectedFastRequests}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Recovery Time</div>
          <div className="kpi-value">
            {activeResult.summary.recoveryTimeMs === null
              ? 'Unrecovered'
              : `${activeResult.summary.recoveryTimeMs} ms`}
          </div>
        </div>
      </section>

      <div className="grid-main">
        <aside className="card controls-stack">
          <h2>Policy & Traffic Controls</h2>

          <div className="field">
            <div className="field-head">
              <span>Backoff Formula</span>
            </div>
            <select
              aria-label="Backoff formula"
              value={policy.backoff}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, id: 'custom', label: 'Custom Policy', backoff: e.target.value as BackoffStrategy }))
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
              <span>Traffic Load</span>
              <strong>{scenario.rps} RPS</strong>
            </div>
            <input
              type="range"
              min={100}
              max={800}
              step={20}
              value={scenario.rps}
              onChange={(e) => setScenario((s) => ({ ...s, rps: Number(e.target.value) }))}
            />
          </div>

          <div className="field">
            <div className="field-head">
              <span>Max Retries</span>
              <strong>{policy.maxRetries}</strong>
            </div>
            <input
              type="range"
              min={0}
              max={5}
              step={1}
              value={policy.maxRetries}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, id: 'custom', label: 'Custom Policy', maxRetries: Number(e.target.value) }))
              }
            />
          </div>

          <div className="field">
            <div className="field-head">
              <span>Client Timeout</span>
              <strong>{policy.timeoutMs} ms</strong>
            </div>
            <input
              type="range"
              min={120}
              max={1000}
              step={20}
              value={policy.timeoutMs}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, id: 'custom', label: 'Custom Policy', timeoutMs: Number(e.target.value) }))
              }
            />
          </div>

          <div className="field">
            <div className="field-head">
              <span>Retry Token Budget Ratio</span>
              <strong>{policy.retryBudgetRatio.toFixed(2)}</strong>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={policy.retryBudgetRatio}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, id: 'custom', label: 'Custom Policy', retryBudgetRatio: Number(e.target.value) }))
              }
            />
          </div>

          <label className="toggle-row">
            <span>Circuit Breaker</span>
            <input
              type="checkbox"
              checked={policy.breakerEnabled}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, id: 'custom', label: 'Custom Policy', breakerEnabled: e.target.checked }))
              }
            />
          </label>

          <label className="toggle-row">
            <span>Adaptive Client Throttling</span>
            <input
              type="checkbox"
              checked={policy.adaptiveThrottleEnabled}
              onChange={(e) =>
                setPolicy((p) => ({
                  ...p,
                  id: 'custom',
                  label: 'Custom Policy',
                  adaptiveThrottleEnabled: e.target.checked,
                }))
              }
            />
          </label>

          <div className="field">
            <div className="field-head">
              <span>Deterministic Seed</span>
              <strong>{scenario.seed}</strong>
            </div>
            <input
              type="number"
              value={scenario.seed}
              onChange={(e) => setScenario((s) => ({ ...s, seed: Number(e.target.value) || 1 }))}
            />
          </div>
        </aside>

        <main className="controls-stack">
          <div className="card">
            <h2>
              <span>Service Chain & Tick Snapshot</span>
              {tick && <span className={`pill ${tick.breakerState}`}>{tick.breakerState}</span>}
            </h2>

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
                  Postgres ({tick.inOutage ? 'BROWNOUT' : 'OK'})
                </span>
              </div>
            )}

            <div className="chart-legend" style={{ marginTop: 14 }}>
              <span><i className="swatch" style={{ background: '#22c55e' }} />Succeeded</span>
              <span><i className="swatch" style={{ background: '#f59e0b' }} />Scheduled Retries</span>
              <span><i className="swatch" style={{ background: '#3b82f6' }} />Queue Depth</span>
              <span><i className="swatch" style={{ background: '#ef4444' }} />Rejected Fast</span>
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
                  min={0}
                  max={Math.max(0, activeResult.ticks.length - 1)}
                  value={safeCursor}
                  onChange={(e) => {
                    setPlaying(false);
                    setCursorIndex(Number(e.target.value));
                  }}
                />
                <span>ok={tick.succeeded} retry={tick.scheduledRetries} drop={tick.droppedQueueFull}</span>
              </div>
            )}
          </div>

          <div className="card">
            <h2>
              <span>Policy Comparison (Same Seed)</span>
              <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>
                Click any row to load its policy
              </span>
            </h2>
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
