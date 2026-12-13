import { describe, expect, it } from 'vitest';
import { ptrDecision } from '@/lib/ip-health';

describe('PTR watch', () => {
  it('removes an IP whose PTR is confirmed broken', () => {
    expect(ptrDecision('missing-ptr', null)).toBe('quarantine');
    expect(ptrDecision('mismatch', null)).toBe('quarantine');
  });
  it('never changes state when DNS is unknown', () => {
    expect(ptrDecision('unknown', null)).toBe('keep');
    expect(ptrDecision('unknown', 'PTR invalide (mismatch)')).toBe('keep');
  });
  it('releases only a PTR quarantine, never a blacklist one', () => {
    expect(ptrDecision('ok', 'PTR invalide (missing-ptr)')).toBe('release');
    expect(ptrDecision('ok', 'Listée : Spamhaus ZEN')).toBe('keep');
  });
});
