// Quarantine rule: a major list (Spamhaus, Barracuda, SpamCop) or two other lists remove the IP from sending.
// UCEPROTECT L2 alone (neighbourhood listing) never quarantines. Release only once every list is clean.
const MAJOR = ['Spamhaus ZEN', 'Barracuda', 'SpamCop'];
export function quarantineDecision(quarantined: boolean, listed: string[], fullyChecked = true): 'quarantine' | 'release' | 'keep' {
  const own = listed.filter(l => l !== 'UCEPROTECT L2');
  const hit = own.some(l => MAJOR.includes(l)) || own.length >= 2;
  if (!quarantined && hit) return 'quarantine';
  if (quarantined && fullyChecked && listed.length === 0) return 'release';
  return 'keep';
}

// PTR rule: a confirmed missing/mismatched FCrDNS removes the IP from sending; only a confirmed match releases a PTR quarantine. Unknown DNS never changes state.
export const PTR_REASON = 'PTR invalide';
export function ptrDecision(status: 'ok' | 'missing-ptr' | 'mismatch' | 'unknown', quarantineReason: string | null): 'quarantine' | 'release' | 'keep' {
  if (status === 'unknown') return 'keep';
  if (status === 'ok') return quarantineReason?.startsWith(PTR_REASON) ? 'release' : 'keep';
  return quarantineReason ? 'keep' : 'quarantine';
}
