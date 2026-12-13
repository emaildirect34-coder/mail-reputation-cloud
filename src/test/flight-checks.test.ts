import { describe, expect, it } from 'vitest';
import { agentFlightReady, marketingPoolReady, publicFlightIpv4, safeTrackingHost } from '@/lib/flight-checks';
describe('Checklist pré-vol', () => {
  it('requires an active marketing pool', () => {
    expect(marketingPoolReady({purpose:'marketing',status:'active'})).toBe(true);
    expect(marketingPoolReady(undefined)).toBe(false);
    expect(marketingPoolReady({purpose:'transactional',status:'active'})).toBe(false);
    expect(marketingPoolReady({purpose:'marketing',status:'paused'})).toBe(false);
  });
  it('requires fresh agent evidence and an applied configuration', () => {
    const now = Date.parse('2026-12-13T18:00:00Z');
    const agent = {status:'online',last_seen:'2026-12-13T17:59:00Z',config_hash:'a',applied_hash:'a'};
    expect(agentFlightReady(agent,now)).toBe(true);
    expect(agentFlightReady({...agent,last_seen:'2026-11-22T11:51:21Z'},now)).toBe(false);
    expect(agentFlightReady({...agent,applied_hash:'b'},now)).toBe(false);
    expect(agentFlightReady(null,now)).toBe(false);
  });
  it('restricts tracking probes to a subdomain of the sender domain', () => {
    expect(safeTrackingHost('t.mail.example.org','mail.example.org')).toBe(true);
    expect(safeTrackingHost('mail.example.org.evil.com','mail.example.org')).toBe(false);
    expect(safeTrackingHost('t.example.org/path','example.org')).toBe(false);
  });
  it('rejects local and private probe IPs', () => {
    expect(publicFlightIpv4('187.7.66.53')).toBe(true);
    for (const ip of ['127.0.0.1','10.0.0.1','172.16.1.1','192.168.1.1','169.254.169.254','100.64.0.1','::1','999.1.1.1']) expect(publicFlightIpv4(ip)).toBe(false);
  });
});
