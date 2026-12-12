/** Account scope, not driver scope: two sponsors can use the same driver. */
export function sponsorCatalogOffers<T extends { account_id: string }>(
  offers: T[],
  accountId?: string,
): T[] {
  return offers.filter((offer) => offer.account_id === accountId);
}
