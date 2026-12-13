import { describe, expect, it } from 'vitest';
import { pacingOffset, pacingInput } from '@/lib/campaign-pacing';

describe('rythme de campagne', () => {
  it('x par délai : 20 emails puis 5 secondes avant le prochain lot', () => {
    const p = pacingInput.parse({ script: 'delay', rate: 0, unit: 'minute', batch: 20, pause: 5, pauseUnit: 'second' });
    expect(pacingOffset(p, 19)).toBe(0);
    expect(pacingOffset(p, 20)).toBe(5000);
    expect(pacingOffset(p, 40)).toBe(10000);
    expect(pacingInput.safeParse({ ...p, pause: 0 }).success).toBe(false);
    expect(pacingInput.safeParse({ ...p, batch: 0 }).success).toBe(false);
  });
  it('x par délai ne peut pas dépasser la vitesse maximum', () => {
    expect(pacingOffset({ script: 'delay', rate: 10, unit: 'minute', batch: 20, pause: 5, pauseUnit: 'second' }, 20)).toBe(120000);
  });
  it('100 emails par minute : le 101e part une minute après', () => {
    const p = { rate: 100, unit: 'minute' as const, batch: 0, pause: 0, pauseUnit: 'minute' as const };
    expect(pacingOffset(p, 99)).toBe(0);
    expect(pacingOffset(p, 100)).toBe(60_000);
  });
  it('lots de 100 avec 1 minute de pause', () => {
    const p = { rate: 0, unit: 'minute' as const, batch: 100, pause: 1, pauseUnit: 'minute' as const };
    expect(pacingOffset(p, 250)).toBe(120_000);
  });
  it('la règle la plus lente gagne', () => {
    const p = { rate: 10, unit: 'hour' as const, batch: 5, pause: 30, pauseUnit: 'second' as const };
    expect(pacingOffset(p, 10)).toBe(3_600_000);
  });
  it('sans réglage, aucun délai', () => {
    expect(pacingOffset({ rate: 0, unit: 'minute', batch: 0, pause: 0, pauseUnit: 'minute' }, 5000)).toBe(0);
  });
});
