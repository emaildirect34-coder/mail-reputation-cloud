import { describe, expect, it } from 'vitest';
import { clickCountry, countryAllowed } from '@/lib/geo-targeting';

describe('ciblage par pays', () => {
  it('tous les pays accepte aussi les contacts sans pays', () => {
    expect(countryAllowed([], null)).toBe(true);
  });
  it('un pays choisi écarte les contacts sans pays connu', () => {
    expect(countryAllowed(['US'], null)).toBe(false);
  });
  it('un pays choisi garde seulement ce pays', () => {
    expect(countryAllowed(['US', 'AU'], 'AU')).toBe(true);
    expect(countryAllowed(['US'], 'FR')).toBe(false);
  });
  it('lit le pays du clic et ignore le pays inconnu', () => {
    expect(clickCountry(new Headers({ 'cf-ipcountry': 'fr' }))).toBe('FR');
    expect(clickCountry(new Headers({ 'cf-ipcountry': 'XX' }))).toBeNull();
    expect(clickCountry(new Headers())).toBeNull();
  });
});

import { vi } from 'vitest';
import { verifiedClickCountry } from '@/lib/geo-targeting.server';

const fakeDb = (relay: boolean) => ({
  from: (table: string) => ({ select: () => ({ eq: () => ({ limit: async () => ({ error: null, data: relay && table === 'managed_servers' ? [{ id: 'x' }] : [] }) }) }) }),
}) as never;

describe('pays derrière le relais de suivi', () => {
  it('un clic relayé par votre serveur utilise l’IP du visiteur, pas celle du serveur', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{"ip":"8.8.8.8","country":"US"}'));
    const headers = new Headers({ 'cf-connecting-ip': '187.7.66.53', 'cf-ipcountry': 'FR', 'x-forwarded-for': '8.8.8.8' });
    expect(await verifiedClickCountry(fakeDb(true), headers)).toBe('US');
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('8.8.8.8');
    fetchMock.mockRestore();
  });
  it('un clic direct ignore un X-Forwarded-For falsifié', async () => {
    const headers = new Headers({ 'cf-connecting-ip': '9.9.9.9', 'cf-ipcountry': 'AU', 'x-forwarded-for': '8.8.8.8' });
    expect(await verifiedClickCountry(fakeDb(false), headers)).toBe('AU');
  });
});
