type Offer = { id: string; name: string; subject: string; html: string; approved_subjects: string[]; approved_from_lines: string[] };

export function sponsorChoices(values: string[]) {
  return [...new Set(values.map(value => value.trim()).filter(Boolean))];
}

/** Selecting an offer never retains a different offer's creative or subject. */
export function offerDraft(offer: Offer | undefined) {
  return {
    sponsorOfferId: offer?.id ?? '', offer: offer?.name ?? '',
    subject: offer ? sponsorChoices(offer.approved_subjects)[0] || offer.subject : '',
    body: offer?.html ?? '',
  };
}