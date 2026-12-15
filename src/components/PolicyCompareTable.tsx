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
            <th>Retry amp</th>
            <th>Peak queue</th>
            <th>p95 latency</th>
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
                tabIndex={0}
                onClick={() => onSelectPolicy(r.policy.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPolicy(r.policy.id);
                  }
                }}
              >
                <td style={{ fontWeight: isSelected ? 600 : 400 }}>{r.policy.label}</td>
                <td className="num">{r.summary.goodputPct.toFixed(1)}%</td>
                <td className="num">{r.summary.retryAmplification.toFixed(2)}x</td>
                <td className="num">{r.summary.peakQueueDepth}</td>
                <td className="num">{r.summary.p95LatencyMs} ms</td>
                <td className="num">
                  {r.summary.recoveryTimeMs === null ? 'Unrecovered' : `${r.summary.recoveryTimeMs} ms`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
