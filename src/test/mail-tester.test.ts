import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHappyTest, mailTesterRequest, readHappyTest } from '../lib/mail-tester.server';
import { reportScoreOnTen } from '../lib/mail-tester';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
function setup(responses: Response[]) {
  vi.stubEnv('MAILTESTER_URL', 'https://mailtest.priviway.com');
  vi.stubEnv('MAILTESTER_KEY', 'test-only-key');
  const request = vi.fn();
  for (const response of responses) request.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', request);
  return request;
}
const json = (value: unknown) => Response.json(value);

describe('HappyDeliver privé', () => {
  it('crée une adresse via POST et Basic uniquement sur le VPS autorisé', async () => {
    const fetch = setup([json({ id: 'test-exp-1234', email: 'test@mailtest.priviway.com', status: 'pending' })]);
    expect(await createHappyTest()).toEqual({ configured: true, test: { test_id: 'test-exp-1234', email: 'test@mailtest.priviway.com' } });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://mailtest.priviway.com/api/test');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Basic ' + btoa('api:test-only-key'));
    expect(init.redirect).toBe('manual');
  });
  it.each([301, 302, 303, 307, 308])('refuse HTTP %s sans suivre la redirection ni transmettre la clé', async (status) => {
    const fetch = setup([new Response(null, { status, headers: { Location: 'https://elsewhere.example/private' } })]);
    await expect(createHappyTest()).rejects.toThrow('Redirection HappyDeliver refusée');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe('https://mailtest.priviway.com/api/test');
    expect(fetch.mock.calls[0]?.[1].redirect).toBe('manual');
  });
  it('remplace les erreurs réseau internes par un message utilisable sans détail fournisseur', async () => {
    const fetch = setup([]);
    fetch.mockRejectedValueOnce(new Error('private-runtime-detail'));
    await expect(createHappyTest()).rejects.toThrow('Connexion à HappyDeliver impossible. Réessayez dans quelques instants.');
  });
  it('ne récupère aucun rapport avant réception', async () => {
    const fetch = setup([json({ id: 'abcd', status: 'pending' })]);
    expect(await readHappyTest('abcd')).toEqual({ configured: true, result: { status: 'pending', report: null } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('lit le rapport seulement après analyzed et conserve les observations', async () => {
    const fetch = setup([json({ id: 'abcd', status: 'analyzed' }), json({ score: 85, grade: 'B', authentication: { spf: { result: 'pass' } } })]);
    const result = await readHappyTest('abcd');
    expect(result.result?.report?.score).toBe(85);
    expect(JSON.parse(result.result?.report?.sections['authentication'] ?? 'null')).toEqual({ spf: { result: 'pass' } });
    expect(fetch.mock.calls[1]?.[0]).toBe('https://mailtest.priviway.com/api/report/abcd');
  });
  it('convertit uniquement la note native de 0–100 vers 0–10', () => {
    expect(reportScoreOnTen(85)).toBe(8.5);
    expect(reportScoreOnTen(0)).toBe(0);
    expect(() => reportScoreOnTen(101)).toThrow();
  });
  it('ne fabrique pas de rapport si le score manque', async () => {
    setup([json({ id: 'abcd', status: 'analyzed' }), json({ grade: 'A' })]);
    await expect(readHappyTest('abcd')).rejects.toThrow();
  });
  it('signale expiration et ne divulgue pas les corps refusés', async () => {
    setup([new Response('private-provider-content', { status: 410 })]);
    await expect(readHappyTest('abcd')).rejects.toThrow('Test introuvable ou expiré (24 h).');
  });
  it('refuse une origine différente sans envoyer la clé', async () => {
    const fetch = setup([]); vi.stubEnv('MAILTESTER_URL', 'https://elsewhere.example');
    await expect(createHappyTest()).rejects.toThrow('non autorisée'); expect(fetch).not.toHaveBeenCalled();
  });
  it('ne prétend pas fournir le placement IMAP', async () => {
    const fetch = setup([]);
    expect(await mailTesterRequest('/api/v1/placement', { method: 'POST' })).toEqual({ configured: false });
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejette les identifiants qui pourraient changer le chemin', async () => {
    const fetch = setup([]); await expect(readHappyTest('../status')).rejects.toThrow(); expect(fetch).not.toHaveBeenCalled();
  });
  it('rejette les réponses trop volumineuses', async () => {
    setup([new Response('x'.repeat(2 * 1024 * 1024 + 1))]);
    await expect(createHappyTest()).rejects.toThrow('trop volumineuse');
  });
});
