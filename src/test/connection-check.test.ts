import { describe, expect, it } from 'vitest';
import { interpretCheck } from '@/lib/connection-check';
describe('interpretCheck', () => {
  it('refuse une clé rejetée', () => expect(interpretCheck('postmark', 401, null).status).toBe('error'));
  it('exige la permission mail.send pour SendGrid', () => {
    expect(interpretCheck('sendgrid', 200, { scopes: ['stats.read'] }).status).toBe('error');
    expect(interpretCheck('sendgrid', 200, { scopes: ['mail.send'] }).status).toBe('verified');
  });
  it('signale un domaine absent', () => expect(interpretCheck('mailgun', 404, null).status).toBe('error'));
});
