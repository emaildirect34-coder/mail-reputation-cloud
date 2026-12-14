import { createMiddleware } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { supabase } from './self-hosted-supabase';

export const attachSupabaseAuth = createMiddleware({ type: 'function' }).client(async ({ next }) => {
  if (typeof window === 'undefined') return next();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return next({ headers: token ? { Authorization: `Bearer ${token}` } : {} });
});

export const requireSupabaseAuth = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const { verifySelfHostedSession } = await import('./self-hosted-auth.server');
  const context = await verifySelfHostedSession(getRequest().headers.get('authorization'));
  return next({ context });
});