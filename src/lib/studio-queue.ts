import { agentFlightReady } from './flight-checks';

export function studioAgentState(agent: Parameters<typeof agentFlightReady>[0], now: number) {
  if (!agent) return 'absent' as const;
  const seen = Date.parse(agent.last_seen ?? '');
  if (agent.status !== 'online' || !Number.isFinite(seen) || now - seen < 0 || now - seen >= 300_000) return 'stale' as const;
  return agentFlightReady(agent, now) ? 'ready' as const : 'config' as const;
}