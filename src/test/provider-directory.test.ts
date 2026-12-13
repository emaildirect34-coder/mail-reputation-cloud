import { describe, expect, it } from 'vitest';
import { documentsDefaultSmtpAccess, PROVIDER_DIRECTORY } from '@/lib/provider-directory';
import { PROVIDERS } from '@/lib/providers.functions';
describe('Classification documentaire des fournisseurs', () => {
 it('keeps unknown and approval-based providers outside documented default access', () => {
  expect(PROVIDER_DIRECTORY.filter(documentsDefaultSmtpAccess).map(entry => entry.id)).toEqual(['hostinger','contabo']);
  for (const id of ['fotbo','ovhcloud','linode','vultr','digitalocean','scaleway']) {
   const entry=PROVIDER_DIRECTORY.find(item=>item.id===id);
   expect(entry && documentsDefaultSmtpAccess(entry)).toBe(false);
  }
 });
 it('never presents a candidate as an enabled account adapter', () => {
  const adapters=new Set<string>(PROVIDERS.map(provider=>provider.id));
  for (const entry of PROVIDER_DIRECTORY) if (entry.adapter) expect(adapters.has(entry.adapter)).toBe(true);
  for (const id of ['ovhcloud','contabo','route53','ipxo','interlir','oracle','ionos','gcore','porkbun']) expect(PROVIDER_DIRECTORY.find(entry=>entry.id===id)?.adapter).toBeUndefined();
 });
});
