import { afterEach, expect, it, vi } from 'vitest';
import { scanTargets } from '@/lib/reputation.server';
afterEach(() => vi.unstubAllGlobals());
it('uses at most six DNS queries across multiple targets', async () => {
  let active = 0; let peak = 0;
  vi.stubGlobal('fetch', async () => {
    active++; peak = Math.max(peak, active);
    await Promise.resolve(); active--;
    return new Response(JSON.stringify({ Status: 3 }), { headers: { 'Content-Type': 'application/json' } });
  });
  const scans = await scanTargets(['192.0.2.1', '192.0.2.2']);
  expect(peak).toBe(6);
  expect(scans.map(s => s.results.length)).toEqual([10, 10]);
});