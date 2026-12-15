import type { SimulationResult } from '../engine/types';

interface Props {
  rows: SimulationResult[];
  activePolicyId: string;
  onSelectPolicy: (policyId: string) => void;
}

export function PolicyCompareTable({ rows, activePolicyId, onSelectPolicy }: Props) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th>Policy</th>
            <th>Goodput</th>
            <th>Retry Amp</th>
            <th>Peak Queue</th>
            <th>p95 Latency</th>
            <th>Recovery</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const isSelected = r.policy.id === activePolicyId;
            return (
              <tr
                key={r.policy.id}
                className={isSelected ? 'active-row' : undefined}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectPolicy(r.policy.id)}
              >
                <td>
                  <strong>{r.policy.label}</strong>
                </td>
                <td>{r.summary.goodputPct}%</td>
                <td>{r.summary.retryAmplification.toFixed(2)}x</td>
                <td>{r.summary.peakQueueDepth}</td>
                <td>{r.summary.p95LatencyMs} ms</td>
                <td>{r.summary.recoveryTimeMs === null ? 'unrecovered' : `${r.summary.recoveryTimeMs} ms`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
