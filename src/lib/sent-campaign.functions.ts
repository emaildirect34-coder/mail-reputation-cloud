import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { journeySchema } from './sent-campaign';
export const readSentCampaign = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ campaignId: z.string().uuid(), page: z.number().int().min(1).max(100000) }).parse(input))
  .handler(async ({ context, data }) => {
    const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
    if (role.error || !role.data) throw new Error('Le parcours des destinataires est réservé aux administrateurs.');
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const result = await db.rpc('read_sent_campaign_journey', { _campaign: data.campaignId, _page: data.page });
    if (result.error) throw new Error('Impossible de charger le suivi de cette campagne.');
    return result.data ? journeySchema.parse(result.data) : null;
  });
