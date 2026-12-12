import { expect, it } from 'vitest';
import { cakeEndpoint, parseCakeOffers } from '@/lib/sponsor-cake';
import { accountInput } from '@/lib/finance.schemas';
const offer=(payout='$6.00',model='CPA',contract='2562')=>`<Offer><offer_id>1001418</offer_id><offer_contract_id>${contract}</offer_contract_id><offer_name>Auto &amp; assurance</offer_name><status_id>1</status_id><payout>${payout}</payout><price_format>${model}</price_format><preview_link>https://example.org</preview_link><allowed_countries><Country><country_abbr>US</country_abbr></Country></allowed_countries></Offer>`;
it('uses the documented Cake affiliate endpoint and rejects untrusted URLs',()=>{
 expect(cakeEndpoint('https://publisher.cx3ads.com/affiliates/api').pathname).toBe('/affiliates/api/1/offers.asmx/OfferFeed');
 for(const url of ['http://publisher.cx3ads.com/affiliates/api','https://127.0.0.1/affiliates/api','https://publisher.cx3ads.com.evil.org/affiliates/api','https://user:pass@publisher.cx3ads.com/affiliates/api','https://publisher.cx3ads.com/affiliates/api?key=x']) expect(()=>cakeEndpoint(url)).toThrow();
});
it('imports distinct contracts in pause without fabricating approved tracking links',()=>{
 const result=parseCakeOffers(`<ArrayOfOffer>${offer()}${offer('$6.00','CPA','2686')}</ArrayOfOffer>`,'USD');
 expect(result.offers.map(o=>o.external_id)).toEqual(['1001418:2562','1001418:2686']);
 expect(result.offers[0]).toMatchObject({name:'Auto & assurance',payout:6,status:'paused',geo:['US']});
 expect(result.offers[0]).not.toHaveProperty('tracking_url');
});
it('never mislabels currencies or unknown payouts and supports percentages',()=>{
 expect(parseCakeOffers(`<ArrayOfOffer>${offer()}</ArrayOfOffer>`,'EUR')).toMatchObject({offers:[],skipped:1});
 expect(parseCakeOffers(`<ArrayOfOffer>${offer('6.00 %','RevShare')}</ArrayOfOffer>`,'EUR').offers[0]).toMatchObject({payout:6,model:'RevShare'});
 expect(parseCakeOffers(`<ArrayOfOffer>${offer('variable')}</ArrayOfOffer>`,'USD').skipped).toBe(1);
});
it('rejects invalid, entity-expanding and oversized XML without echoing the response',()=>{
 for(const xml of ['<Error>private information</Error>','<!DOCTYPE x><ArrayOfOffer/>','<ArrayOfOffer>','x'.repeat(2_000_001)]) expect(()=>parseCakeOffers(xml,'USD')).toThrow();
 expect(parseCakeOffers('<ArrayOfOffer/>','USD')).toEqual({offers:[],skipped:0});
});
it('requires an affiliate number for Cake and accepts optional unchanged credentials',()=>{
 expect(accountInput.safeParse({name:'cx3',provider:'cake',affiliateNumber:''}).success).toBe(false);
 expect(accountInput.parse({name:'cx3',provider:'cake',affiliateNumber:'11481'}).apiKey).toBe('');
});
