import { describe, expect, it } from 'vitest';
import { studioAgentState } from '../lib/studio-queue';

describe('studio agent status', () => {
  const now = Date.parse('2026-12-13T21:00:00Z');
  const agent = { status: 'online', last_seen: new Date(now - 1_000).toISOString(), config_hash: 'a', applied_hash: 'a' };
  it('does not claim connection without an agent', () => expect(studioAgentState(null, now)).toBe('absent'));
  it('requires a recent signal', () => expect(studioAgentState({ ...agent, last_seen: new Date(now - 300_000).toISOString() }, now)).toBe('stale'));
  it('does not accept a future or invalid signal', () => {
    expect(studioAgentState({ ...agent, last_seen: new Date(now + 1_000).toISOString() }, now)).toBe('stale');
    expect(studioAgentState({ ...agent, last_seen: 'invalid' }, now)).toBe('stale');
  });
  it('distinguishes connection from applied configuration', () => expect(studioAgentState({ ...agent, applied_hash: 'b' }, now)).toBe('config'));
  it('confirms a recent online agent with applied configuration', () => expect(studioAgentState(agent, now)).toBe('ready'));
  it('respects an offline status even with a recent signal', () => expect(studioAgentState({ ...agent, status: 'offline' }, now)).toBe('stale'));
});