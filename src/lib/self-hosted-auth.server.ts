import { createSelfHostedPublicClient } from './self-hosted-supabase';

export async function verifySelfHostedSession(authHeader: string | null) {
  if (!authHeader?.startsWith('Bearer ')) throw new Error('Unauthorized: Bearer token required');
  const token = authHeader.slice(7);
  if (!token || token.split('.').length !== 3) throw new Error('Unauthorized: Invalid token');
  const supabase = createSelfHostedPublicClient(token);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) throw new Error('Unauthorized: Invalid token');
  // Keep all subsequent queries scoped to the verified user, not the service role.
  return { supabase, userId: data.user.id, claims: { sub: data.user.id, user_metadata: data.user.user_metadata } };
}