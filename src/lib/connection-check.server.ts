import { interpretCheck, senderDomain, type CheckOutcome } from './connection-check';
async function get(url: string, headers: Record<string, string>) {
  const r = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(8000) });
  const text = (await r.text()).slice(0, 20000);
  let body: unknown = null; try { body = JSON.parse(text); } catch { /* ignore */ }
  return { status: r.status, body };
}
/** Read-only credential checks; no email is sent and provider bodies are never returned. */
export async function checkConnection(c: { provider: string; secret: string; from_email: string }): Promise<CheckOutcome> {
  const domain = encodeURIComponent(senderDomain(c.from_email));
  try {
    if (c.provider === 'sendgrid') { const r = await get('https://api.sendgrid.com/v3/scopes', { Authorization: `Bearer ${c.secret}` }); return interpretCheck('sendgrid', r.status, r.body); }
    if (c.provider === 'postmark') { const r = await get('https://api.postmarkapp.com/server', { Accept: 'application/json', 'X-Postmark-Server-Token': c.secret }); return interpretCheck('postmark', r.status, r.body); }
    if (c.provider === 'sparkpost') { const r = await get(`https://api.sparkpost.com/api/v1/sending-domains/${domain}`, { Authorization: c.secret }); return interpretCheck('sparkpost', r.status, r.body); }
    if (c.provider === 'mailgun') {
      const auth = { Authorization: `Basic ${btoa(`api:${c.secret}`)}` };
      let r = await get(`https://api.mailgun.net/v3/domains/${domain}`, auth);
      if (r.status === 401 || r.status === 404) r = await get(`https://api.eu.mailgun.net/v3/domains/${domain}`, auth);
      return interpretCheck('mailgun', r.status, r.body);
    }
    if (c.provider === 'ses') return { status: 'error', message: 'Amazon SES demande des identifiants IAM signés et une région : test non disponible.' };
    return { status: 'error', message: 'Le test SMTP se fait depuis le VPS de l’agent, pas depuis le site.' };
  } catch { return { status: 'error', message: 'Fournisseur injoignable. Réessayez.' }; }
}
