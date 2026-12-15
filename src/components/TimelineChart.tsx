import type { TickTelemetry } from '../engine/types';

interface Props {
  ticks: TickTelemetry[];
  cursorIndex: number;
  outageStartMs: number;
  outageEndMs: number;
  queueCapacity: number;
  onSelectTick: (idx: number) => void;
}

export function TimelineChart({
  ticks,
  cursorIndex,
  outageStartMs,
  outageEndMs,
  queueCapacity,
  onSelectTick,
}: Props) {
  const width = 820;
  const height = 290;
  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  if (ticks.length === 0) {
    return null;
  }

  const maxLoad = Math.max(
    10,
    ...ticks.map((t) =>
      Math.max(
        t.freshArrivals + t.scheduledRetries,
        t.succeeded + t.failed + t.rejectedByBreaker + t.rejectedByThrottle
      )
    )
  );
  const maxQueue = Math.max(10, queueCapacity);
  const totalMs = Math.max(1, ticks[ticks.length - 1].timeMs);

  const xAt = (idx: number) => padL + (idx / Math.max(1, ticks.length - 1)) * plotW;
  const xAtMs = (ms: number) => padL + (Math.min(totalMs, Math.max(0, ms)) / totalMs) * plotW;
  const yLoad = (val: number) => padT + plotH - (val / maxLoad) * plotH;
  const yQueue = (val: number) => padT + plotH - (Math.min(maxQueue, val) / maxQueue) * plotH;

  const buildPath = (fn: (t: TickTelemetry) => number, yScale: (v: number) => number) =>
    ticks
      .map((t, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yScale(fn(t)).toFixed(1)}`)
      .join(' ');

  const outageX1 = xAtMs(outageStartMs);
  const outageX2 = xAtMs(outageEndMs);
  const cursorX = xAt(Math.min(ticks.length - 1, Math.max(0, cursorIndex)));
  const gridSteps = [0.25, 0.5, 0.75];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: '100%', height: 'auto', display: 'block', cursor: 'crosshair' }}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const relX = ((e.clientX - rect.left) / rect.width) * width - padL;
        const ratio = Math.min(1, Math.max(0, relX / plotW));
        onSelectTick(Math.round(ratio * (ticks.length - 1)));
      }}
      role="img"
      aria-label="Request throughput, scheduled retries, queue depth, and fast rejections over time"
    >
      {gridSteps.map((step) => {
        const y = padT + plotH * (1 - step);
        return (
          <g key={step}>
            <line
              x1={padL}
              y1={y}
              x2={width - padR}
              y2={y}
              stroke="currentColor"
              strokeOpacity="0.06"
              strokeDasharray="3 3"
            />
            <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="var(--mono)">
              {Math.round(maxLoad * step)}
            </text>
          </g>
        );
      })}

      <rect
        x={outageX1}
        y={padT}
        width={Math.max(0, outageX2 - outageX1)}
        height={plotH}
        fill="rgba(229, 72, 77, 0.08)"
      />
      <line x1={padL} y1={padT + plotH} x2={width - padR} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.12" />
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="currentColor" strokeOpacity="0.12" />

      <text x={padL - 8} y={padT + 8} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="var(--mono)">
        {maxLoad}
      </text>
      <text x={padL - 8} y={padT + plotH} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="var(--mono)">
        0
      </text>
      <text x={outageX1 + 6} y={padT + 14} fontSize="10" fill="var(--bad)" fontFamily="var(--mono)">
        Downstream brownout
      </text>

      <path d={buildPath((t) => t.succeeded, yLoad)} fill="none" stroke="var(--ok)" strokeWidth="2" />
      <path d={buildPath((t) => t.scheduledRetries, yLoad)} fill="none" stroke="var(--warn)" strokeWidth="1.8" />
      <path d={buildPath((t) => t.queueDepth, yQueue)} fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeDasharray="4 3" />
      <path
        d={buildPath((t) => t.rejectedByBreaker + t.rejectedByThrottle, yLoad)}
        fill="none"
        stroke="var(--bad)"
        strokeWidth="1.6"
      />

      <line x1={cursorX} y1={padT} x2={cursorX} y2={padT + plotH} stroke="var(--text)" strokeOpacity="0.65" strokeWidth="1.2" />
      <text x={padL} y={height - 6} fontSize="10" fill="var(--text-muted)" fontFamily="var(--mono)">
        0.0s
      </text>
      <text x={width - padR} y={height - 6} textAnchor="end" fontSize="10" fill="var(--text-muted)" fontFamily="var(--mono)">
        {(totalMs / 1000).toFixed(1)}s
      </text>
    </svg>
  );
}
