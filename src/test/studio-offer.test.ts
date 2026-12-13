import { expect, it } from 'vitest';
import { offerDraft, sponsorChoices } from '@/lib/studio-offer';
import { completeImageAlt, creativeImagePaths, brandCreativeImages, previewCreativeImages } from '@/lib/creative-images';
import { subjectNeedsApproval, subjectReviewSchema } from '@/lib/subject-review';

it('récupère le premier objet approuvé sans conserver les données d’une autre offre', () => {
  expect(offerDraft({ id: 'offre', name: 'Produit', subject: 'Objet principal', html: '<p>Créatif</p>', approved_subjects: ['Objet approuvé', 'Autre'], approved_from_lines: ['Équipe'] })).toEqual({ sponsorOfferId: 'offre', offer: 'Produit', subject: 'Objet approuvé', body: '<p>Créatif</p>' });
  expect(offerDraft(undefined)).toEqual({ sponsorOfferId: '', offer: '', subject: '', body: '' });
  expect(sponsorChoices([' Bonjour ', '', 'Bonjour', 'Autre'])).toEqual(['Bonjour', 'Autre']);
});

it('complète les alt manquants et préserve les images décoratives et les textes sponsor', () => {
  const html = completeImageAlt('<img src="a"><img alt="Texte sponsor" src="b"><img alt="" src="c"><img width="1" src="pixel">', 'Offre & produit');
  expect(html).toContain('src="a" alt="Offre &amp; produit"');
  expect(html).toContain('alt="Texte sponsor"');
  expect(html).toContain('alt="" src="c"');
  expect(html).toContain('src="pixel" alt=""');
});

it('réécrit uniquement les images internes après confirmation du domaine', () => {
  const path = '/api/public/creative/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001.png';
  const html = `<img src="https://app.example.org${path}"><img src="https://autre.example.org/photo.png"><a href="https://boutique.example.org">Offre</a>`;
  expect(creativeImagePaths(html)).toEqual([path]);
  const branded = brandCreativeImages(html, 'https://t.example.org', [path]);
  expect(branded).toContain(`src="https://t.example.org${path}"`);
  expect(branded).toContain('src="https://autre.example.org/photo.png"');
  expect(branded).toContain('href="https://boutique.example.org"');
});

it('une variante IA n’est jamais présentée comme approuvée par le sponsor', () => {
  expect(subjectNeedsApproval('Version nouvelle', ['Objet approuvé'], true)).toBe(true);
  expect(subjectNeedsApproval('Objet approuvé', ['Objet approuvé'], true)).toBe(false);
  expect(subjectNeedsApproval('Version', [], false)).toBe(false);
});

it('refuse les réponses IA incomplètes plutôt que de fabriquer des variantes', () => {
  expect(subjectReviewSchema.safeParse({ ideas: [], audit: [] }).success).toBe(false);
});
it('affiche les images du site courant dans l’aperçu sans modifier les liens externes', () => {
  const path = '/api/public/creative/10000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001.png';
  expect(previewCreativeImages(`<img src="https://mail-reputation-cloud.lovable.app${path}"><img src="https://external.example.org/image.png">`)).toBe(`<img src="${path}"><img src="https://external.example.org/image.png">`);
});