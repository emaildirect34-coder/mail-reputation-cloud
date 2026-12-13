import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

async function superadmin(context: any) {
  const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'superadmin' });
  if (role.error || !role.data) throw new Error('Accès réservé au Superadmin');
}

export const readTelegramStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await superadmin(context);
  const { telegramConfig } = await import('./telegram.server');
  return { configured: !!telegramConfig() };
});

export const sendTelegramTest = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await superadmin(context);
  const { sendTelegram } = await import('./telegram.server');
  return sendTelegram('Email Direct · Message de test : les alertes Telegram sont bien raccordées.');
});
