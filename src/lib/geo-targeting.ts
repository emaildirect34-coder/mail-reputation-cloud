/** Country targeting: a contact's country comes only from a verified click on a tracking link. */
export const targetCountryOptions = [
  ['US', 'États-Unis'], ['FR', 'France'], ['AU', 'Australie'], ['CA', 'Canada'], ['GB', 'Royaume-Uni'],
  ['DE', 'Allemagne'], ['BE', 'Belgique'], ['CH', 'Suisse'], ['ES', 'Espagne'], ['IT', 'Italie'],
  ['NL', 'Pays-Bas'], ['NZ', 'Nouvelle-Zélande'], ['IE', 'Irlande'], ['MA', 'Maroc'], ['BR', 'Brésil'],
] as const;

const countryCode = /^[A-Z]{2}$/;

/** Country of the clicking visitor from the hosting edge header; unknown and Tor codes are ignored. */
export function clickCountry(headers: Headers) {
  const value = (headers.get('cf-ipcountry') ?? '').trim().toUpperCase();
  return countryCode.test(value) && value !== 'XX' ? value : null;
}

/** Empty target means every country. Otherwise contacts with no known country are excluded. */
export function countryAllowed(targets: readonly string[], country: string | null | undefined) {
  if (!targets.length) return true;
  return !!country && targets.includes(country);
}
