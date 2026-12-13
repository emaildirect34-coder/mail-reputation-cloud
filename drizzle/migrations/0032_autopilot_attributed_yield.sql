CREATE FUNCTION public.read_autopilot_yield() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$
 WITH revenue AS (
 SELECT campaign_id,offer_id,currency,sum(amount_cents)::numeric cents
 FROM public.finance_entries WHERE kind='revenue' AND status IN ('approved','paid') AND campaign_id IS NOT NULL AND offer_id IS NOT NULL
 GROUP BY campaign_id,offer_id,currency
 ), campaign_deliveries AS (
 SELECT cm.campaign_id,count(*) delivered FROM public.campaign_messages cm
 WHERE EXISTS(SELECT 1 FROM public.delivery_events e WHERE e.message_id=cm.id AND e.event_type='delivered')
 AND EXISTS(SELECT 1 FROM revenue r WHERE r.campaign_id=cm.campaign_id)
 GROUP BY cm.campaign_id
 ), totals AS (
 SELECT r.offer_id,r.currency,sum(r.cents) cents,sum(COALESCE(d.delivered,0)) delivered
 FROM revenue r LEFT JOIN campaign_deliveries d ON d.campaign_id=r.campaign_id
 JOIN public.campaigns c ON c.id=r.campaign_id AND c.sponsor_offer_id=r.offer_id
 GROUP BY r.offer_id,r.currency
 ) SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
 SELECT o.id,o.name,t.currency,t.cents revenue_cents,t.delivered,
 CASE WHEN t.delivered>0 THEN round(t.cents/100/t.delivered*1000,4) ELSE NULL END ecpm,
 (o.status='active' AND o.email_allowed AND NOT o.delivery_paused AND length(o.html)>0 AND length(o.tracking_url)>0) eligible
 FROM totals t JOIN public.sponsor_offers o ON o.id=t.offer_id ORDER BY t.currency,t.cents/NULLIF(t.delivered,0) DESC NULLS LAST,o.id LIMIT 100
 ) x;
$$;
REVOKE ALL ON FUNCTION public.read_autopilot_yield() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_autopilot_yield() TO service_role;