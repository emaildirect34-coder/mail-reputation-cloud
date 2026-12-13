import {describe,it,expect} from 'vitest';
import {probeResult,probeLabel,probeReceipt} from '@/lib/vps-probes';
describe('VPS probes',()=>{
  it('expires unacknowledged work rather than showing success',()=>expect(probeLabel('running','2026-01-01T00:00:00Z',Date.parse('2026-01-01T00:16:00Z'))).toMatch(/Expiré/));
  it('keeps a pending request pending',()=>expect(probeLabel('queued','2026-01-01T00:15:00Z',Date.parse('2026-01-01T00:00:00Z'))).toMatch(/attente/));
  it('does not accept an arbitrary diagnostic payload',()=>expect(probeResult.safeParse({outbound:'success',listener:'open',durationMs:5}).success).toBe(false));
  it('requires the claimed lease token',()=>expect(probeReceipt.safeParse({id:'b5703b36-66f1-4496-963f-4371b7d028ce',result:{outbound:'open',listener:'open',durationMs:5}}).success).toBe(false));
});
