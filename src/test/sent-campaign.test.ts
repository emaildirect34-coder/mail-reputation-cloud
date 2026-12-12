import { describe, expect, it } from 'vitest';
import { observedRate } from '@/lib/sent-campaign';
describe('Taux observés des campagnes envoyées', () => {
  it('ne présente pas un taux connu sans livraison SMTP', () => { expect(observedRate(0, 0)).toBeNull(); expect(observedRate(2, 0)).toBeNull(); });
  it('utilise les livraisons et non les injections', () => { expect(observedRate(3, 12)).toBe(25); });
});
