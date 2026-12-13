import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

async function gate(context: any) {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
  if (role.error) throw new Error('Vérification des droits impossible');
  if (role.data) return;
  const t = await context.supabase.from('worker_tasks').select('allowed_paths').eq('user_id', context.userId).eq('status', 'active');
  if (t.error || !(t.data ?? []).some((r: any) => (r.allowed_paths ?? []).includes('/dashboard/reputation'))) throw new Error('Accès non autorisé');
}


export const scanReputation = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ targets: z.array(z.string().trim().min(3).max(253)).max(60).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await gate(context);
    const { isIPv4, scanTargets } = await import('./reputation.server');
    let targets = data.targets ?? [];
    if (!targets.length) {
      const [ips, doms] = await Promise.all([
        context.supabase.from('server_ips').select('address').eq('active', true).eq('family', 4),
        context.supabase.from('sending_domains').select('domain'),
      ]);
      targets = [...(ips.data ?? []).map((r: any) => r.address), ...(doms.data ?? []).map((r: any) => r.domain)];
    }
    targets = [...new Set(targets.filter(t => isIPv4(t) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(t)))].slice(0, 60);
    const scans = await scanTargets(targets);
    return { scans, scannedAt: new Date().toISOString() };
  });
