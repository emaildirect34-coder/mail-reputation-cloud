import { happyReport, happyReportSections, happyStatus, happyTest, happyTestId } from './mail-tester';

export async function mailTesterRequest(path: string, init?: RequestInit) {
  const url = process.env['MAILTESTER_URL'], key = process.env['MAILTESTER_KEY'];
  if (!url || !key) return { configured: false as const };
  // HappyDeliver is not the legacy IMAP placement service.
  if (path.startsWith('/api/v1/placement')) return { configured: false as const };
  const origin = new URL(url);
  if (origin.origin !== 'https://mailtest.priviway.com' || origin.username || origin.password || origin.pathname !== '/') {
    throw new Error('Adresse du serveur HappyDeliver non autorisée.');
  }
  if (!/^\/api\/(?:status|test(?:\/[A-Za-z0-9_-]{4,160})?|report\/[A-Za-z0-9_-]{4,160})$/.test(path)) {
    throw new Error('Action HappyDeliver non prise en charge.');
  }
  let r: Response;
  try {
    // Workers support manual redirects without an extra compatibility flag.
    // Never follow a redirect: the Basic credential must stay on the fixed host.
    r = await fetch(origin.origin + path, {
      ...init, redirect: 'manual', cache: 'no-store',
      signal: init?.signal ?? AbortSignal.timeout(20000),
      headers: { Authorization: `Basic ${btoa('api:' + key)}`, Accept: 'application/json' },
    });
  } catch {
    throw new Error('Connexion à HappyDeliver impossible. Réessayez dans quelques instants.');
  }
  if (!r.ok) {
    await r.body?.cancel();
    if (r.status >= 300 && r.status < 400) throw new Error('Redirection HappyDeliver refusée pour protéger la clé serveur.');
    throw new Error(r.status === 404 || r.status === 410 ? 'Test introuvable ou expiré (24 h).' :
      r.status === 401 || r.status === 403 ? 'Accès HappyDeliver refusé : vérifiez la clé serveur.' :
      `HappyDeliver indisponible (HTTP ${r.status}).`);
  }
  // Bound reports even when a provider omits Content-Length.
  const reader = r.body?.getReader();
  if (!reader) throw new Error('Réponse HappyDeliver vide.');
  let size = 0, text = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 2 * 1024 * 1024) throw new Error('Rapport HappyDeliver trop volumineux.');
      text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
    return { configured: true as const, body: JSON.parse(text) as unknown };
  } catch {
    throw new Error('Réponse HappyDeliver illisible ou trop volumineuse.');
  } finally { await reader.cancel(); }
}

export async function createHappyTest() {
  const response = await mailTesterRequest('/api/test', { method: 'POST' });
  if (!response.configured) return { configured: false as const, test: null };
  const test = happyTest.parse(response.body);
  return { configured: true as const, test: { test_id: test.id, email: test.email } };
}

export async function readHappyTest(id: string) {
  const safeId = happyTestId.parse(id);
  const response = await mailTesterRequest('/api/test/' + safeId);
  if (!response.configured) return { configured: false as const, result: null };
  const state = happyStatus.parse(response.body);
  if (state.id !== id) throw new Error('Identifiant HappyDeliver incohérent.');
  if (state.status === 'pending') return { configured: true as const, result: { status: 'pending' as const, report: null } };
  const report = await mailTesterRequest('/api/report/' + safeId);
  if (!report.configured) return { configured: false as const, result: null };
  const parsed = happyReport.parse(report.body);
  const sections: Record<string, string> = {};
  for (const [key] of happyReportSections) {
    const value = parsed[key];
    if (value !== undefined) sections[key] = JSON.stringify(value);
  }
  return { configured: true as const, result: { status: 'done' as const, report: { score: parsed.score, grade: parsed.grade, sections } } };
}
