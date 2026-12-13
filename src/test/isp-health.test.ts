import { describe, it, expect } from 'vitest';
import { ispHealth } from '@/lib/infrastructure.schemas';
const ev = (n: number, type: string, to = 'a@gmail.com') => Array.from({ length: n }, () => ({ recipient: to, event_type: type }));
describe('régulation dynamique par FAI', () => {
  it('ralentit ×0.25 au-delà de 0.08 % de plaintes', () => expect(ispHealth([...ev(999, 'delivered'), ...ev(1, 'complaint')])['Gmail']?.factor).toBe(0.25));
  it('ralentit ×0.5 si plus de 20 % de reports', () => expect(ispHealth([...ev(70, 'delivered'), ...ev(30, 'deferred')])['Gmail']?.factor).toBe(0.5));
  it('freine les rebonds même sur un faible volume', () => expect(ispHealth(ev(10, 'bounce'))['Gmail']?.factor).toBe(0.5));
  it('freine un report avant 20 observations', () => expect(ispHealth(ev(1, 'deferred'))['Gmail']?.factor).toBe(0.5));
  it('freine dès un report non résolu même dans un grand volume', () => expect(ispHealth([...ev(999, 'delivered'), ...ev(1, 'deferred')])['Gmail']?.factor).toBe(0.5));
  it('ne gonfle pas le dénominateur avec les tentatives répétées', () => {
    const repeated = Array.from({ length: 30 }, () => ({ recipient: 'a@gmail.com', event_type: 'deferred', message_id: 'one' }));
    const h = ispHealth(repeated)['Gmail'];
    expect(h?.total).toBe(1); expect(h?.deferred).toBe(1);
  });
  it('résout le freinage après livraison du même message', () => {
    const h = ispHealth([{ recipient: 'a@gmail.com', event_type: 'deferred', message_id: 'one' }, { recipient: 'a@gmail.com', event_type: 'delivered', message_id: 'one' }])['Gmail'];
    expect(h?.total).toBe(1); expect(h?.deferred).toBe(0);
  });
  it('classe hotmail.fr chez Microsoft', () => expect(ispHealth(ev(30, 'bounce', 'x@hotmail.fr'))['Microsoft']?.factor).toBe(0.5));
});
