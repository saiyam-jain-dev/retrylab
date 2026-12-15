import { PRESET_POLICIES } from './presets';
import { runSimulation } from './simulator';
import type { PolicyConfig, ScenarioConfig, SimulationResult } from './types';

export function comparePolicies(
  scenario: ScenarioConfig,
  policies: PolicyConfig[] = PRESET_POLICIES
): SimulationResult[] {
  return policies.map((policy) => runSimulation(scenario, policy));
}
