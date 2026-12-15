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
  const width = 760;
  const height = 240;
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 26;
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
      aria-label="Request throughput, retry storms, and queue depth timeline"
    >
      <rect
        x={outageX1}
        y={padT}
        width={Math.max(0, outageX2 - outageX1)}
        height={plotH}
        fill="rgba(239, 68, 68, 0.12)"
      />
      <line x1={padL} y1={padT + plotH} x2={width - padR} y2={padT + plotH} stroke="#2e3b4e" />
      <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#2e3b4e" />

      <text x={padL - 6} y={padT + 10} textAnchor="end" fontSize="10" fill="#8b9bb0">
        {maxLoad}
      </text>
      <text x={padL - 6} y={padT + plotH} textAnchor="end" fontSize="10" fill="#8b9bb0">
        0
      </text>
      <text x={outageX1 + 4} y={padT + 12} fontSize="10" fill="#ef4444">
        outage
      </text>

      <path d={buildPath((t) => t.succeeded, yLoad)} fill="none" stroke="#22c55e" strokeWidth="2" />
      <path d={buildPath((t) => t.scheduledRetries, yLoad)} fill="none" stroke="#f59e0b" strokeWidth="2" />
      <path d={buildPath((t) => t.queueDepth, yQueue)} fill="none" stroke="#3b82f6" strokeWidth="1.8" strokeDasharray="4 3" />
      <path
        d={buildPath((t) => t.rejectedByBreaker + t.rejectedByThrottle, yLoad)}
        fill="none"
        stroke="#ef4444"
        strokeWidth="1.6"
      />

      <line x1={cursorX} y1={padT} x2={cursorX} y2={padT + plotH} stroke="#e6edf3" strokeWidth="1.2" />
      <text x={padL} y={height - 6} fontSize="10" fill="#8b9bb0">
        0s
      </text>
      <text x={width - padR} y={height - 6} textAnchor="end" fontSize="10" fill="#8b9bb0">
        {(totalMs / 1000).toFixed(1)}s
      </text>
    </svg>
  );
}
