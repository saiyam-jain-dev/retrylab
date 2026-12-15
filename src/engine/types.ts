export type BackoffStrategy =
  | 'none'
  | 'fixed'
  | 'exponential'
  | 'full_jitter'
  | 'equal_jitter'
  | 'decorrelated_jitter';

export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface PolicyConfig {
  id: string;
  label: string;
  backoff: BackoffStrategy;
  maxRetries: number;
  baseDelayMs: number;
  maxDelayMs: number;
  timeoutMs: number;
  breakerEnabled: boolean;
  breakerFailureThreshold: number;
  breakerCooldownMs: number;
  halfOpenMaxProbes: number;
  adaptiveThrottleEnabled: boolean;
  adaptiveK: number;
  retryBudgetRatio: number;
}

export interface ScenarioConfig {
  id: string;
  name: string;
  summary: string;
  seed: number;
  durationMs: number;
  tickMs: number;
  rps: number;
  serviceConcurrency: number;
  queueCapacity: number;
  baseServiceLatencyMs: number;
  outageStartMs: number;
  outageEndMs: number;
  outageErrorRate: number;
  outageLatencyMultiplier: number;
}

export interface TickTelemetry {
  timeMs: number;
  inOutage: boolean;
  freshArrivals: number;
  scheduledRetries: number;
  succeeded: number;
  failed: number;
  rejectedByBreaker: number;
  rejectedByThrottle: number;
  droppedQueueFull: number;
  timedOut: number;
  queueDepth: number;
  activeInFlight: number;
  p95LatencyMs: number;
  breakerState: BreakerState;
}

export interface SimulationSummary {
  totalFreshRequests: number;
  totalAttempts: number;
  succeededRequests: number;
  failedRequests: number;
  rejectedFastRequests: number;
  goodputPct: number;
  retryAmplification: number;
  peakQueueDepth: number;
  p95LatencyMs: number;
  recoveryTimeMs: number | null;
}

export interface SimulationResult {
  policy: PolicyConfig;
  scenario: ScenarioConfig;
  ticks: TickTelemetry[];
  summary: SimulationSummary;
}
