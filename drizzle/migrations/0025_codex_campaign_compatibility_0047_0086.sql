-- Source: 0047_sponsor_buyers.sql

ALTER TABLE public.campaigns ADD COLUMN purchase_thank_you boolean NOT NULL DEFAULT false;
ALTER TABLE public.finance_entries ADD COLUMN postback_message_id uuid REFERENCES public.campaign_messages(id) ON DELETE SET NULL;

CREATE TABLE public.sponsor_purchase_settings (
  offer_id uuid PRIMARY KEY REFERENCES public.sponsor_offers(id) ON DELETE CASCADE,
  event_key text NOT NULL CHECK (length(event_key) BETWEEN 1 AND 100),
  thank_you_enabled boolean NOT NULL DEFAULT false,
  review_url text,
  consent_list_id uuid REFERENCES public.contact_lists(id) ON DELETE SET NULL
);

CREATE TABLE public.sponsor_purchases (
  finance_id uuid PRIMARY KEY REFERENCES public.finance_entries(id) ON DELETE CASCADE,
  source_message_id uuid NOT NULL REFERENCES public.campaign_messages(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL REFERENCES public.sponsor_offers(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending','approved','rejected')),
  approved_at timestamptz,
  thank_you_message_id uuid UNIQUE REFERENCES public.campaign_messages(id) ON DELETE SET NULL,
  feedback_hash text UNIQUE CHECK (feedback_hash ~ '^[a-f0-9]{64}$'),
  consent_at timestamptz,
  consent_list_id uuid REFERENCES public.contact_lists(id) ON DELETE SET NULL,
  consent_topics text[],
  consent_weekly boolean,
  consent_statement text
);
CREATE INDEX sponsor_purchases_approved ON public.sponsor_purchases(offer_id, approved_at DESC)
  WHERE status='approved';
ALTER TABLE public.sponsor_purchase_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsor_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_purchase_settings,public.sponsor_purchases FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.sponsor_purchase_settings TO service_role;

CREATE FUNCTION public.record_sponsor_purchase_postback(
  _account uuid, _campaign uuid, _offer uuid, _external_id text, _currency text,
  _amount bigint, _status text, _description text, _by uuid, _click_id text,
  _event text, _purchase_status text, _public_origin text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  purchase public.sponsor_purchases;
  settings public.sponsor_purchase_settings;
  source_message public.campaign_messages;
  source_campaign public.campaigns;
  attributed_message uuid;
  previous_finance_status text;
  entry_id uuid;
  thank_campaign uuid;
  thank_message uuid;
  feedback_token text;
  feedback_url text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_account::text || ':' || _external_id, 47047));
  SELECT p.* INTO purchase FROM public.sponsor_purchases p
    JOIN public.finance_entries f ON f.id=p.finance_id
    WHERE f.account_id=_account AND f.external_id=_external_id;
  SELECT m.* INTO source_message FROM public.campaign_messages m
    WHERE m.campaign_id=_campaign AND m.verified_click_id=_click_id;
  SELECT postback_message_id,status INTO attributed_message,previous_finance_status FROM public.finance_entries
    WHERE account_id=_account AND external_id=_external_id;
  IF attributed_message IS NOT NULL AND attributed_message IS DISTINCT FROM source_message.id THEN RETURN false; END IF;
  IF attributed_message IS NOT NULL AND previous_finance_status='rejected'
     AND _event IS NOT NULL AND _purchase_status='approved' THEN RETURN true; END IF;
  IF purchase.finance_id IS NOT NULL THEN
    IF purchase.source_message_id IS DISTINCT FROM source_message.id THEN RETURN false; END IF;
    IF purchase.status='rejected' AND _purchase_status IS DISTINCT FROM 'rejected' THEN RETURN true; END IF;
    IF purchase.status='approved' AND _purchase_status IS DISTINCT FROM 'rejected'
       AND (_purchase_status IS DISTINCT FROM 'approved' OR _status <> 'approved') THEN RETURN true; END IF;
  END IF;

  IF NOT public.record_sponsor_postback(_account,_campaign,_offer,_external_id,_currency,_amount,_status,_description,_by)
    THEN RETURN false;
  END IF;
  IF source_message.id IS NOT NULL THEN
    UPDATE public.finance_entries SET postback_message_id=source_message.id
      WHERE account_id=_account AND external_id=_external_id AND postback_message_id IS NULL;
  END IF;
  IF purchase.finance_id IS NOT NULL AND _purchase_status='rejected' THEN
    UPDATE public.sponsor_purchases SET status='rejected' WHERE finance_id=purchase.finance_id;
    SELECT campaign_id INTO thank_campaign FROM public.campaign_messages WHERE id=purchase.thank_you_message_id;
    PERFORM 1 FROM public.campaigns WHERE id=thank_campaign FOR NO KEY UPDATE;
    UPDATE public.campaign_messages SET status='failed', error='Achat annulé avant injection'
      WHERE id=purchase.thank_you_message_id AND status IN ('queued','claimed') AND permit_granted_at IS NULL;
    IF FOUND THEN UPDATE public.campaigns SET status='cancelled' WHERE id=thank_campaign; END IF;
    RETURN true;
  END IF;

  IF source_message.id IS NULL OR _purchase_status IS NULL OR _offer IS NULL THEN RETURN true; END IF;
  SELECT s.* INTO settings FROM public.sponsor_purchase_settings s
    JOIN public.sponsor_offers o ON o.id=s.offer_id
    WHERE s.offer_id=_offer AND o.account_id=_account AND s.event_key=_event;
  IF NOT FOUND THEN RETURN true; END IF;
  SELECT * INTO source_campaign FROM public.campaigns WHERE id=_campaign AND sponsor_offer_id=_offer;
  IF NOT FOUND THEN RETURN true; END IF;
  SELECT id INTO entry_id FROM public.finance_entries WHERE account_id=_account AND external_id=_external_id;
  IF purchase.finance_id IS NULL THEN
    INSERT INTO public.sponsor_purchases(finance_id,source_message_id,offer_id,status)
      VALUES (entry_id,source_message.id,_offer,_purchase_status);
  END IF;
  IF _purchase_status <> 'approved' OR purchase.approved_at IS NOT NULL THEN RETURN true; END IF;
  UPDATE public.sponsor_purchases SET status='approved', approved_at=now() WHERE finance_id=entry_id;

  IF NOT settings.thank_you_enabled
    OR EXISTS (SELECT 1 FROM public.suppressions WHERE email_md5=md5(lower(btrim(source_message.email))))
    THEN RETURN true;
  END IF;
  IF _public_origin IS NULL OR _public_origin !~ '^https://[a-z0-9.-]+(:[0-9]+)?$'
    THEN RAISE EXCEPTION 'Invalid purchase public origin'; END IF;

  feedback_token := encode(extensions.gen_random_bytes(24),'hex');
  feedback_url := _public_origin || '/apres-achat/' || feedback_token;
  INSERT INTO public.campaigns(name,from_name,from_email,reply_to,subject,html,server_ids,vmta_pool_id,status,total,created_by,purchase_thank_you)
    VALUES ('Remerciement après achat',source_campaign.from_name,source_campaign.from_email,source_campaign.reply_to,
      'Merci pour votre achat',
      '<p>Bonjour,</p><p>Merci pour votre achat auprès de notre partenaire.</p>'
      || '<p>Vous pouvez nous dire comment il s’est passé et choisir si vous souhaitez recevoir nos prochaines offres.</p>'
      || '<p><a href="' || feedback_url || '">Donner mon avis et choisir mes préférences</a></p>',
      ARRAY[source_message.server_id],source_campaign.vmta_pool_id,'queued',1,_by,true)
    RETURNING id INTO thank_campaign;
  INSERT INTO public.campaign_messages(campaign_id,email,server_id)
    VALUES (thank_campaign,source_message.email,source_message.server_id) RETURNING id INTO thank_message;
  UPDATE public.sponsor_purchases SET thank_you_message_id=thank_message,
    feedback_hash=encode(sha256(convert_to(feedback_token,'UTF8')),'hex') WHERE finance_id=entry_id;
  RETURN true;
END;
$$;

CREATE FUNCTION public.read_sponsor_buyers(_offer uuid,_offset integer)
RETURNS TABLE(email text, purchases bigint, last_purchase_at timestamptz, subscribed boolean, thank_you_status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT lower(btrim(m.email)), count(*), max(p.approved_at),
    bool_or(p.consent_at IS NOT NULL AND s.email_md5 IS NULL AND EXISTS (
      SELECT 1 FROM public.contacts subscriber
      WHERE subscriber.list_id=p.consent_list_id
        AND subscriber.email_md5=md5(lower(btrim(m.email))) AND subscriber.status='active'
    )),
    (array_agg(coalesce(t.status,'not_queued') ORDER BY p.approved_at DESC,p.finance_id DESC))[1]
  FROM public.sponsor_purchases p JOIN public.campaign_messages m ON m.id=p.source_message_id
  LEFT JOIN public.campaign_messages t ON t.id=p.thank_you_message_id
  LEFT JOIN public.suppressions s ON s.email_md5=md5(lower(btrim(m.email)))
  WHERE p.offer_id=_offer AND p.status='approved'
  GROUP BY lower(btrim(m.email))
  ORDER BY max(p.approved_at) DESC, lower(btrim(m.email))
  LIMIT 50 OFFSET greatest(_offset,0);
$$;

CREATE FUNCTION public.read_purchase_feedback(_hash text)
RETURNS TABLE(review_url text, can_subscribe boolean, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT s.review_url, l.id IS NOT NULL AND sup.email_md5 IS NULL, p.consent_at IS NOT NULL
  FROM public.sponsor_purchases p
  JOIN public.campaign_messages m ON m.id=p.source_message_id
  LEFT JOIN public.sponsor_purchase_settings s ON s.offer_id=p.offer_id
  LEFT JOIN public.contact_lists l ON l.id=s.consent_list_id AND l.quarantined_at IS NULL
  LEFT JOIN public.suppressions sup ON sup.email_md5=md5(lower(btrim(m.email)))
  WHERE p.feedback_hash=_hash AND p.status='approved' AND p.approved_at > now()-interval '180 days';
$$;

CREATE FUNCTION public.confirm_purchase_offers(_hash text,_topics text[],_weekly boolean,_statement text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  purchase public.sponsor_purchases;
  target_list uuid;
  address text;
  recipient text;
BEGIN
  IF _weekly IS NULL OR _statement IS NULL OR length(_statement) NOT BETWEEN 1 AND 500
     OR _topics IS NULL OR cardinality(_topics) NOT BETWEEN 1 AND 4
     OR NOT (_topics <@ ARRAY['news','offers','events','education'])
     OR cardinality(_topics) <> (SELECT count(DISTINCT topic) FROM unnest(_topics) topic)
    THEN RETURN 'invalid';
  END IF;
  SELECT * INTO purchase FROM public.sponsor_purchases
    WHERE feedback_hash=_hash AND status='approved' AND approved_at > now()-interval '180 days' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unavailable'; END IF;
  IF purchase.consent_at IS NOT NULL THEN RETURN 'confirmed'; END IF;
  SELECT consent_list_id INTO target_list FROM public.sponsor_purchase_settings WHERE offer_id=purchase.offer_id;
  SELECT lower(btrim(email)) INTO address FROM public.campaign_messages WHERE id=purchase.source_message_id;
  recipient := md5(address);
  IF target_list IS NULL OR recipient IS NULL THEN RETURN 'unavailable'; END IF;
  IF public.confirm_contact_subscription(target_list,address,_hash) <> 'confirmed' THEN RETURN 'unavailable'; END IF;

  INSERT INTO public.recipient_topic_preferences(email_md5,topics) VALUES (recipient,_topics)
    ON CONFLICT (email_md5) DO UPDATE SET topics=EXCLUDED.topics;
  IF _weekly THEN
    INSERT INTO public.recipient_weekly_preferences(email_md5) VALUES (recipient) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.recipient_weekly_preferences WHERE email_md5=recipient;
  END IF;
  DELETE FROM public.recipient_digest_preferences WHERE email_md5=recipient;
  UPDATE public.sponsor_purchases SET consent_at=now(),consent_list_id=target_list,
    consent_topics=_topics,consent_weekly=_weekly,consent_statement=_statement WHERE finance_id=purchase.finance_id;
  RETURN 'confirmed';
END;
$$;

-- Reuse the marketing permit verbatim. The thank-you has its own single-use
-- permit and still observes global suppressions, mailbox holds and server health.
CREATE OR REPLACE FUNCTION public.campaign_can_claim(_campaign public.campaigns, _server uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT _campaign.status='queued' AND _campaign.auto_pause_reason IS NULL
   AND (_campaign.scheduled_at IS NULL OR _campaign.scheduled_at <= now())
   AND NOT EXISTS (
     SELECT 1 FROM public.contact_lists
     WHERE id=_campaign.list_id AND quarantined_at IS NOT NULL
   )
   AND EXISTS (
     SELECT 1 FROM public.server_agents agent
     WHERE agent.server_id=_server
     AND (NOT (_campaign.purchase_thank_you OR _campaign.weekly_digest OR _campaign.fatigue_protection
              OR (_campaign.list_id IS NOT NULL AND (SELECT hours FROM public.campaign_frequency_policy WHERE singleton) > 0))
          OR agent.metrics->>'preferencePermit' = 'true')
     AND CASE
       WHEN agent.metrics->>'vmtaRouting' = 'true'
        AND substring(agent.kumo_version FROM '^kumod ([0-9]{4}\.[0-9]{2}\.[0-9]{2})') >= '2026.09.29'
       THEN agent.status='online' AND agent.vmta_config_hash IS NOT NULL
        AND agent.applied_hash=agent.vmta_config_hash
        AND EXISTS (
          SELECT 1 FROM public.server_ips ip
          LEFT JOIN public.vmta_pools pool ON pool.id=ip.pool_id
          WHERE ip.server_id=_server AND ip.active AND ip.family=4 AND ip.quarantined_at IS NULL
          AND (
            (_campaign.vmta_pool_id IS NULL AND ip.pool_id IS NULL)
            OR (pool.purpose='marketing' AND pool.status='active'
                AND (_campaign.vmta_pool_id IS NULL OR pool.id=_campaign.vmta_pool_id))
          )
        )
       ELSE false
     END
   );
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_marketing;
REVOKE ALL ON FUNCTION public.agent_may_inject_marketing(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  recipient text;
BEGIN
  SELECT md5(lower(btrim(m.email))) INTO recipient FROM public.campaign_messages m
    JOIN public.campaigns c ON c.id=m.campaign_id
    WHERE m.id=_id AND m.server_id=_server AND c.purchase_thank_you;
  IF NOT FOUND THEN RETURN public.agent_may_inject_marketing(_server,_id); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(recipient,29029));
  UPDATE public.campaign_messages m SET permit_granted_at=clock_timestamp()
    FROM public.campaigns c
    WHERE m.id=_id AND m.server_id=_server AND c.id=m.campaign_id
      AND m.status='claimed' AND m.claimed_at >= clock_timestamp()-interval '15 minutes'
      AND m.permit_granted_at IS NULL AND public.campaign_can_claim(c,_server)
      AND NOT EXISTS (SELECT 1 FROM public.suppressions WHERE email_md5=recipient)
      AND NOT EXISTS (SELECT 1 FROM public.recipient_mailbox_holds WHERE email_md5=recipient AND until_at > clock_timestamp())
      AND EXISTS (SELECT 1 FROM public.sponsor_purchases WHERE thank_you_message_id=m.id AND status='approved');
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.record_sponsor_purchase_postback(uuid,uuid,uuid,text,text,bigint,text,text,uuid,text,text,text,text),
  public.read_sponsor_buyers(uuid,integer), public.read_purchase_feedback(text),
  public.confirm_purchase_offers(text,text[],boolean,text), public.agent_may_inject(uuid,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_sponsor_purchase_postback(uuid,uuid,uuid,text,text,bigint,text,text,uuid,text,text,text,text),
  public.read_sponsor_buyers(uuid,integer), public.read_purchase_feedback(text),
  public.confirm_purchase_offers(text,text[],boolean,text), public.agent_may_inject(uuid,uuid)
  TO service_role;

GRANT ALL ON public.sponsor_purchase_settings,public.sponsor_purchases TO service_role;

-- Source: 0048_stop_sponsor_followups.sql

ALTER TABLE public.sponsor_purchases ADD COLUMN recipient_md5 text;
UPDATE public.sponsor_purchases p SET recipient_md5=md5(lower(btrim(m.email)))
FROM public.campaign_messages m WHERE m.id=p.source_message_id;
ALTER TABLE public.sponsor_purchases ALTER COLUMN recipient_md5 SET NOT NULL;
CREATE INDEX sponsor_purchases_approved_recipient
  ON public.sponsor_purchases(offer_id,recipient_md5) WHERE status='approved';

ALTER TABLE public.campaign_messages DROP CONSTRAINT campaign_messages_status_check;
ALTER TABLE public.campaign_messages ADD CONSTRAINT campaign_messages_status_check
  CHECK (status IN ('queued','claimed','sent','failed','skipped'));
CREATE INDEX campaign_messages_pending_recipient
  ON public.campaign_messages (md5(lower(btrim(email))),campaign_id)
  WHERE status IN ('queued','claimed') AND permit_granted_at IS NULL;

CREATE FUNCTION public.skip_sponsor_followups(_offer uuid,_recipient text,_message uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  campaign uuid;
  skipped_count integer;
BEGIN
  -- Match the campaign-before-message lock order used by delivery ingestion.
  FOR campaign IN
    SELECT c.id FROM public.campaigns c
    WHERE c.sponsor_offer_id=_offer AND NOT c.purchase_thank_you AND c.status IN ('queued','paused')
      AND EXISTS (
        SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
          AND md5(lower(btrim(m.email)))=_recipient
          AND m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL
          AND (_message IS NULL OR m.id=_message)
      )
    ORDER BY c.id FOR NO KEY UPDATE OF c
  LOOP
    UPDATE public.campaign_messages m SET status='skipped', error='Relance arrêtée après achat de cette offre'
    WHERE m.campaign_id=campaign AND md5(lower(btrim(m.email)))=_recipient
      AND m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL
      AND (_message IS NULL OR m.id=_message);
    GET DIAGNOSTICS skipped_count=ROW_COUNT;
    IF skipped_count > 0 THEN
      UPDATE public.campaigns c SET suppressed=c.suppressed+skipped_count,
        status=CASE WHEN c.status='queued' AND NOT EXISTS (
          SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
            AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
        ) THEN 'done' ELSE c.status END
      WHERE c.id=campaign;
    END IF;
  END LOOP;
END;
$$;

CREATE FUNCTION public.apply_sponsor_purchase_followup_stop()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    SELECT md5(lower(btrim(email))) INTO NEW.recipient_md5
    FROM public.campaign_messages WHERE id=NEW.source_message_id;
  ELSIF NEW.status=OLD.status THEN
    RETURN NEW;
  END IF;
  IF NEW.status IN ('approved','rejected') THEN
    -- Serialize purchase transitions with the existing per-recipient injection permit.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.recipient_md5,29029));
    IF NEW.status='approved' THEN
      PERFORM public.skip_sponsor_followups(NEW.offer_id,NEW.recipient_md5);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sponsor_purchase_followup_stop
  BEFORE INSERT OR UPDATE OF status ON public.sponsor_purchases
  FOR EACH ROW EXECUTE FUNCTION public.apply_sponsor_purchase_followup_stop();

CREATE FUNCTION public.close_empty_sponsor_campaign_on_resume()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  -- A purchase can clear a campaign while its batches are still being prepared.
  IF EXISTS (
    SELECT 1 FROM public.campaign_messages WHERE campaign_id=NEW.id AND status='skipped'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.campaign_messages WHERE campaign_id=NEW.id
      AND (status IN ('queued','claimed') OR injection_uncertain_at IS NOT NULL)
  ) THEN
    NEW.status := 'done';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER close_empty_sponsor_campaign_on_resume
  BEFORE UPDATE OF status ON public.campaigns
  FOR EACH ROW WHEN (OLD.status='paused' AND NEW.status='queued' AND NEW.sponsor_offer_id IS NOT NULL)
  EXECUTE FUNCTION public.close_empty_sponsor_campaign_on_resume();

CREATE FUNCTION public.sponsor_followup_blocked_contacts(_offer uuid,_ids uuid[])
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT c.id FROM public.contacts c
  WHERE c.id=ANY(_ids) AND EXISTS (
    SELECT 1 FROM public.sponsor_purchases p
    WHERE p.offer_id=_offer AND p.recipient_md5=c.email_md5 AND p.status='approved'
  );
$$;

CREATE OR REPLACE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  recipient text;
  offer uuid;
  thank_you boolean;
BEGIN
  SELECT md5(lower(btrim(m.email))),c.sponsor_offer_id,c.purchase_thank_you
    INTO recipient,offer,thank_you
    FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
    WHERE m.id=_id AND m.server_id=_server AND m.status='claimed';
  IF NOT FOUND THEN RETURN false; END IF;
  IF NOT thank_you AND offer IS NULL THEN RETURN public.agent_may_inject_marketing(_server,_id); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(recipient,29029));
  IF NOT thank_you THEN
    IF EXISTS (
      SELECT 1 FROM public.sponsor_purchases p
      WHERE p.offer_id=offer AND p.recipient_md5=recipient AND p.status='approved'
    ) THEN
      PERFORM public.skip_sponsor_followups(offer,recipient,_id);
      RETURN false;
    END IF;
    RETURN public.agent_may_inject_marketing(_server,_id);
  END IF;

  UPDATE public.campaign_messages m SET permit_granted_at=clock_timestamp()
    FROM public.campaigns c
    WHERE m.id=_id AND m.server_id=_server AND c.id=m.campaign_id
      AND m.status='claimed' AND m.claimed_at >= clock_timestamp()-interval '15 minutes'
      AND m.permit_granted_at IS NULL AND public.campaign_can_claim(c,_server)
      AND NOT EXISTS (SELECT 1 FROM public.suppressions WHERE email_md5=recipient)
      AND NOT EXISTS (SELECT 1 FROM public.recipient_mailbox_holds WHERE email_md5=recipient AND until_at > clock_timestamp())
      AND EXISTS (SELECT 1 FROM public.sponsor_purchases WHERE thank_you_message_id=m.id AND status='approved');
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.campaign_can_claim(_campaign public.campaigns, _server uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT _campaign.status='queued' AND _campaign.auto_pause_reason IS NULL
   AND (_campaign.scheduled_at IS NULL OR _campaign.scheduled_at <= now())
   AND NOT EXISTS (
     SELECT 1 FROM public.contact_lists
     WHERE id=_campaign.list_id AND quarantined_at IS NOT NULL
   )
   AND EXISTS (
     SELECT 1 FROM public.server_agents agent
     WHERE agent.server_id=_server
     AND (NOT (_campaign.purchase_thank_you OR _campaign.sponsor_offer_id IS NOT NULL
              OR _campaign.weekly_digest OR _campaign.fatigue_protection
              OR (_campaign.list_id IS NOT NULL AND (SELECT hours FROM public.campaign_frequency_policy WHERE singleton) > 0))
          OR agent.metrics->>'preferencePermit' = 'true')
     AND CASE
       WHEN agent.metrics->>'vmtaRouting' = 'true'
        AND substring(agent.kumo_version FROM '^kumod ([0-9]{4}\.[0-9]{2}\.[0-9]{2})') >= '2026.09.29'
       THEN agent.status='online' AND agent.vmta_config_hash IS NOT NULL
        AND agent.applied_hash=agent.vmta_config_hash
        AND EXISTS (
          SELECT 1 FROM public.server_ips ip
          LEFT JOIN public.vmta_pools pool ON pool.id=ip.pool_id
          WHERE ip.server_id=_server AND ip.active AND ip.family=4 AND ip.quarantined_at IS NULL
          AND (
            (_campaign.vmta_pool_id IS NULL AND ip.pool_id IS NULL)
            OR (pool.purpose='marketing' AND pool.status='active'
                AND (_campaign.vmta_pool_id IS NULL OR pool.id=_campaign.vmta_pool_id))
          )
        )
       ELSE false
     END
   );
$$;

REVOKE ALL ON FUNCTION public.skip_sponsor_followups(uuid,text,uuid),
  public.apply_sponsor_purchase_followup_stop(),
  public.close_empty_sponsor_campaign_on_resume()
  FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.sponsor_followup_blocked_contacts(uuid,uuid[])
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sponsor_followup_blocked_contacts(uuid,uuid[]) TO service_role;

-- Source: 0049_campaign_delivery_gate.sql

ALTER TABLE public.campaigns
  ADD COLUMN requires_placement boolean NOT NULL DEFAULT false,
  ADD COLUMN placement_probe_of uuid REFERENCES public.campaigns(id) ON DELETE SET NULL,
  ADD COLUMN placement_probe_token text CHECK (placement_probe_token ~ '^ED-[A-Z0-9]{5,32}$');
ALTER TABLE public.campaign_placement_monitors ADD COLUMN unsubscribe_verified boolean NOT NULL DEFAULT false;

CREATE TABLE public.campaign_placement_releases (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  provider text NOT NULL,
  released_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(campaign_id,provider)
);
ALTER TABLE public.campaign_placement_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_placement_releases FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.campaign_placement_releases TO service_role;

CREATE FUNCTION public.campaign_recipient_provider(_domain text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path=public AS $$
 SELECT CASE
  WHEN _domain IN ('gmail.com','googlemail.com') THEN 'Gmail'
  WHEN _domain IN ('outlook.com','hotmail.com','live.com','msn.com','hotmail.fr','live.fr','outlook.fr') THEN 'Microsoft'
  WHEN _domain IN ('yahoo.com','yahoo.fr','aol.com') THEN 'Yahoo'
  WHEN _domain IN ('orange.fr','wanadoo.fr','wanadoo.es') THEN 'Orange'
  WHEN _domain IN ('free.fr','aliceadsl.fr','libertysurf.fr') THEN 'Free'
  WHEN _domain IN ('sfr.fr','neuf.fr','cegetel.net','numericable.fr','club-internet.fr') THEN 'SFR'
  ELSE _domain END
$$;

CREATE FUNCTION public.hold_failed_placement_provider()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  DELETE FROM public.campaign_placement_releases r
  WHERE r.campaign_id=NEW.campaign_id AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.seeds) s
    WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))=r.provider
      AND (s->>'placement' NOT IN ('inbox','promotions')
        OR (s->'authentication'->>'spf') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->>'dkim') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->>'dmarc') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->'one_click') IS DISTINCT FROM 'true'::jsonb)
  );
  RETURN NEW;
END;
$$;
CREATE TRIGGER hold_failed_placement_provider AFTER UPDATE OF completed_at ON public.campaign_placement_monitors
FOR EACH ROW WHEN (OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL)
EXECUTE FUNCTION public.hold_failed_placement_provider();

CREATE FUNCTION public.start_campaign_preflight(
  _campaign uuid,_server uuid,_placement text,_token text,_expires timestamptz,_seeds jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  source public.campaigns;
  test_id uuid;
  addresses text[];
  synthetic_address text;
  synthetic_id uuid;
  synthetic_token text;
BEGIN
  SELECT * INTO STRICT source FROM public.campaigns WHERE id=_campaign FOR UPDATE;
  IF NOT source.requires_placement OR source.status NOT IN ('paused','queued')
     OR cardinality(source.server_ids)<>1 OR NOT (_server=ANY(source.server_ids))
     OR NOT EXISTS (SELECT 1 FROM public.server_agents WHERE server_id=_server) OR _expires<=now()
     OR _token !~ '^ED-[A-Z0-9]{5,32}$' THEN
    RAISE EXCEPTION 'Placement test unavailable';
  END IF;
  IF EXISTS (SELECT 1 FROM public.campaign_placement_monitors WHERE campaign_id=_campaign
      AND completed_at IS NULL AND expires_at>now()) THEN RETURN; END IF;
  SELECT array_agg(DISTINCT lower(seed->>'address')) INTO addresses FROM jsonb_array_elements(_seeds) seed;
  IF coalesce(cardinality(addresses),0) NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Invalid seed count'; END IF;
  INSERT INTO public.campaigns(name,from_name,from_email,reply_to,subject,html,amp_html,
    server_ids,vmta_pool_id,status,total,created_by,placement_probe_token,placement_probe_of)
  VALUES ('Test Inbox '||_token,source.from_name,source.from_email,source.reply_to,source.subject,
    source.html,source.amp_html,ARRAY[_server],source.vmta_pool_id,'queued',cardinality(addresses),source.created_by,_token,source.id)
  RETURNING id INTO test_id;
  INSERT INTO public.campaign_messages(campaign_id,server_id,email)
  SELECT test_id,_server,address FROM unnest(addresses) address;

  -- Exercise the same unsubscribe operation and suppression predicate as
  -- production, without altering a real seed account or exposing a test token.
  synthetic_address := 'placement-'||test_id::text||'@example.invalid';
  INSERT INTO public.campaign_messages(campaign_id,server_id,email)
  VALUES (test_id,_server,synthetic_address) RETURNING id,unsub_token INTO synthetic_id,synthetic_token;
  PERFORM public.unsubscribe_campaign_message(synthetic_token);
  DELETE FROM public.suppressions s WHERE s.email_md5=md5(synthetic_address)
    AND s.reason='unsubscribe' AND s.source='campagne '||test_id::text;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unsubscribe did not suppress the test recipient'; END IF;
  DELETE FROM public.campaign_messages WHERE id=synthetic_id;

  INSERT INTO public.campaign_placement_monitors(campaign_id,test_campaign_id,server_id,placement_id,expires_at,seeds,unsubscribe_verified)
  VALUES (_campaign,test_id,_server,_placement,_expires,_seeds,true)
  ON CONFLICT (campaign_id) DO UPDATE SET
    test_campaign_id=EXCLUDED.test_campaign_id, server_id=EXCLUDED.server_id,
    placement_id=EXCLUDED.placement_id, expires_at=EXCLUDED.expires_at, seeds=EXCLUDED.seeds,
    observed_at=NULL, completed_at=NULL, unsubscribe_verified=true;
END;
$$;

CREATE FUNCTION public.release_campaign_provider(_campaign uuid,_provider text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  source public.campaigns;
  evidence jsonb;
BEGIN
  SELECT * INTO source FROM public.campaigns WHERE id=_campaign FOR NO KEY UPDATE;
  IF NOT FOUND OR NOT source.requires_placement OR source.status NOT IN ('paused','queued')
    OR (source.status='paused' AND source.auto_pause_reason IS NULL)
    OR (source.auto_pause_reason IS NOT NULL AND source.auto_pause_reason <> 'Contrôle des boîtes témoins en attente')
  THEN RETURN false; END IF;
  SELECT seeds INTO evidence FROM public.campaign_placement_monitors WHERE campaign_id=_campaign AND completed_at IS NOT NULL AND unsubscribe_verified
    AND observed_at > now()-interval '24 hours' FOR SHARE;
  IF evidence IS NULL OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(evidence) s
    WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))=_provider
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(evidence) s
    WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))=_provider
      AND (s->>'placement' NOT IN ('inbox','promotions')
        OR (s->'authentication'->>'spf') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->>'dkim') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->>'dmarc') IS DISTINCT FROM 'pass'
        OR (s->'authentication'->'one_click') IS DISTINCT FROM 'true'::jsonb)
  ) THEN RETURN false; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=_campaign AND m.status='queued'
      AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=_provider
  ) THEN RETURN false; END IF;
  INSERT INTO public.campaign_placement_releases(campaign_id,provider) VALUES (_campaign,_provider)
    ON CONFLICT (campaign_id,provider) DO UPDATE SET released_at=now();
  UPDATE public.campaigns SET status='queued',auto_pause_reason=NULL WHERE id=_campaign;
  RETURN true;
END;
$$;

CREATE FUNCTION public.campaign_message_ready(_campaign public.campaigns,_email text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT NOT _campaign.requires_placement OR EXISTS (
   SELECT 1 FROM public.campaign_placement_releases r WHERE r.campaign_id=_campaign.id
    AND r.provider=public.campaign_recipient_provider(lower(split_part(_email,'@',2)))
 )
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_placement;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_placement(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
    WHERE m.id=_id AND m.server_id=_server AND public.campaign_message_ready(c,m.email)
  ) THEN
    UPDATE public.campaign_messages SET status='queued',claimed_at=NULL
    WHERE id=_id AND server_id=_server AND status='claimed' AND permit_granted_at IS NULL;
    RETURN false;
  END IF;
  RETURN public.agent_may_inject_before_placement(_server,_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_campaign_messages(_server uuid, _limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.campaign_messages m SET
   status=CASE WHEN m.delivery_state='pending' THEN 'failed' ELSE 'sent' END,
   sent_at=CASE WHEN m.delivery_state='pending' THEN m.sent_at ELSE coalesce(m.sent_at,m.permit_granted_at,m.claimed_at) END,
   injection_uncertain_at=CASE WHEN m.delivery_state='pending' THEN now() END,
   error=CASE WHEN m.delivery_state='pending' THEN 'Injection KumoMTA à vérifier' END
 WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='claimed' AND cm.claimed_at<now()-interval '15 minutes'
   ORDER BY cm.claimed_at,cm.id LIMIT 500 FOR UPDATE OF cm SKIP LOCKED
 );
 UPDATE public.campaign_messages SET status='failed',error='Destinataire supprimé avant injection'
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='queued'
     AND EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   FOR UPDATE OF cm SKIP LOCKED
 );
 RETURN QUERY UPDATE public.campaign_messages SET status='claimed',claimed_at=now()
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE cm.server_id=_server AND public.campaign_can_claim(c,_server)
     AND public.campaign_message_ready(c,cm.email)
     AND (cm.available_at IS NULL OR cm.available_at <= now()) AND cm.status='queued'
     AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   ORDER BY cm.created_at,cm.id LIMIT GREATEST(0,LEAST(_limit,500)) FOR UPDATE OF c,cm SKIP LOCKED
 )
 RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.start_campaign_preflight(uuid,uuid,text,text,timestamptz,jsonb),
  public.release_campaign_provider(uuid,text), public.agent_may_inject(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_campaign_preflight(uuid,uuid,text,text,timestamptz,jsonb),
  public.release_campaign_provider(uuid,text), public.agent_may_inject(uuid,uuid) TO service_role;

GRANT ALL ON public.campaign_placement_releases TO service_role;

-- Source: 0050_provider_smtp_protection.sql

ALTER TABLE public.sponsor_offers ADD COLUMN delivery_paused boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.provider_smtp_policy(_provider text,_code integer,_detail text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE
  WHEN _provider='Gmail' AND _code BETWEEN 400 AND 499
    AND _detail ~ '(^|[^0-9.])4[.]7[.]28([^0-9.]|$)' THEN 'gmail_rate'
  WHEN _provider='Microsoft' AND _code=550
    AND _detail ~ '(^|[^0-9.])5[.]7[.]515([^0-9.]|$)' THEN 'outlook_auth'
  WHEN _provider='Orange' AND _code BETWEEN 400 AND 599 AND _detail ~* 'OFR[0-9]+_104([^0-9]|$)' THEN 'orange_connections'
 END;
$$;

CREATE TABLE public.delivery_provider_holds (
  provider text NOT NULL,
  sender_domain text NOT NULL,
  reason text NOT NULL,
  occurred_at timestamptz NOT NULL,
  until_at timestamptz,
  PRIMARY KEY(provider,sender_domain)
);
ALTER TABLE public.delivery_provider_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_provider_holds FROM PUBLIC,anon,authenticated;
GRANT SELECT,DELETE ON public.delivery_provider_holds TO service_role;

CREATE FUNCTION public.observe_provider_smtp_policy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  reason text := public.provider_smtp_policy(NEW.isp,NEW.smtp_code,NEW.detail);
  domain text;
  deadline timestamptz;
BEGIN
  IF reason IS NULL OR NEW.occurred_at NOT BETWEEN now()-interval '1 hour' AND now()+interval '1 minute' THEN RETURN NEW; END IF;
  SELECT lower(split_part(from_email,'@',2)) INTO domain FROM public.campaigns WHERE id=NEW.campaign_id;
  deadline := CASE reason WHEN 'gmail_rate' THEN NEW.occurred_at+interval '10 minutes'
                          WHEN 'orange_connections' THEN NEW.occurred_at+interval '5 minutes' END;
  INSERT INTO public.delivery_provider_holds(provider,sender_domain,reason,occurred_at,until_at)
  VALUES (NEW.isp,domain,reason,NEW.occurred_at,deadline)
  ON CONFLICT(provider,sender_domain) DO UPDATE SET reason=EXCLUDED.reason, occurred_at=EXCLUDED.occurred_at, until_at=EXCLUDED.until_at
  WHERE EXCLUDED.occurred_at > delivery_provider_holds.occurred_at;
  RETURN NEW;
END;
$$;
CREATE TRIGGER observe_provider_smtp_policy AFTER INSERT ON public.delivery_events
FOR EACH ROW EXECUTE FUNCTION public.observe_provider_smtp_policy();

CREATE OR REPLACE FUNCTION public.campaign_message_ready(_campaign public.campaigns,_email text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (NOT _campaign.requires_placement OR EXISTS (
   SELECT 1 FROM public.campaign_placement_releases r WHERE r.campaign_id=_campaign.id
    AND r.provider=public.campaign_recipient_provider(lower(split_part(_email,'@',2)))
 )) AND (_campaign.sponsor_offer_id IS NULL OR EXISTS (
   SELECT 1 FROM public.sponsor_offers o WHERE o.id=_campaign.sponsor_offer_id AND o.status='active' AND NOT o.delivery_paused
 )) AND NOT EXISTS (
   SELECT 1 FROM public.delivery_provider_holds h
   WHERE h.provider=public.campaign_recipient_provider(lower(split_part(_email,'@',2)))
     AND h.sender_domain=lower(split_part(_campaign.from_email,'@',2))
     AND (h.until_at IS NULL OR h.until_at > now())
     AND NOT (_campaign.placement_probe_token IS NOT NULL AND h.reason='outlook_auth')
 )
$$;

CREATE FUNCTION public.clear_verified_outlook_hold()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.provider='Microsoft' THEN
    DELETE FROM public.delivery_provider_holds h
    USING public.campaigns c, public.campaign_placement_monitors m
    WHERE h.provider=NEW.provider AND h.reason='outlook_auth' AND c.id=NEW.campaign_id
      AND m.campaign_id=c.id AND m.observed_at>h.occurred_at
      AND h.sender_domain=lower(split_part(c.from_email,'@',2))
      AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(m.seeds) s
        WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))='Microsoft'
          AND (s->>'received_at')::timestamptz>h.occurred_at
      );
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER clear_verified_outlook_hold AFTER INSERT OR UPDATE ON public.campaign_placement_releases
FOR EACH ROW EXECUTE FUNCTION public.clear_verified_outlook_hold();

CREATE OR REPLACE FUNCTION public.ingest_delivery_events(_server uuid, _events jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE
 e jsonb;
 m public.campaign_messages;
 campaign public.campaigns;
 new_id uuid;
 accepted integer:=0;
 event_type text;
 code integer;
 detail text;
 happened_at timestamptz;
 domain text;
 provider text;
 smtp_policy text;
 total_n integer;
 bad_n integer;
 consecutive boolean;
 reason text;
 alert_rule text;
 alert_isp text;
 alert_rate numeric;
 isolate_list boolean;
BEGIN
 IF jsonb_typeof(_events) IS DISTINCT FROM 'array' OR jsonb_array_length(_events)>500 THEN
  RAISE EXCEPTION 'Invalid batch';
 END IF;

 PERFORM l.id FROM public.contact_lists l
 WHERE EXISTS (
   SELECT 1 FROM jsonb_array_elements(_events) e(value)
   JOIN public.campaign_messages cm ON cm.id=(e.value->>'messageId')::uuid AND cm.server_id=_server
   JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE c.list_id=l.id AND e.value->>'type' IN ('bounce','complaint')
 ) ORDER BY l.id FOR NO KEY UPDATE OF l;
 PERFORM c.id FROM public.campaigns c
 WHERE EXISTS (
   SELECT 1 FROM jsonb_array_elements(_events) e(value)
   JOIN public.campaign_messages cm ON cm.id=(e.value->>'messageId')::uuid AND cm.server_id=_server
   WHERE cm.campaign_id=c.id
 ) ORDER BY c.id FOR NO KEY UPDATE OF c;

 FOR e IN SELECT value FROM jsonb_array_elements(_events) ORDER BY (value->>'occurredAt')::timestamptz,value->>'eventKey' LOOP
  SELECT * INTO m FROM public.campaign_messages WHERE id=(e->>'messageId')::uuid AND server_id=_server;
  IF NOT FOUND THEN RAISE EXCEPTION 'Message not assigned to this agent'; END IF;
  SELECT * INTO STRICT campaign FROM public.campaigns WHERE id=m.campaign_id;
  event_type:=e->>'type';
  code:=NULLIF(e->>'smtpCode','')::integer;
  detail:=left(COALESCE(e->>'detail',''),1000);
  happened_at:=(e->>'occurredAt')::timestamptz;
  domain:=lower(split_part(m.email,'@',2));
  provider:=public.campaign_recipient_provider(domain);
  smtp_policy:=public.provider_smtp_policy(provider,code,detail);

  INSERT INTO public.delivery_events(server_id,event_key,message_id,campaign_id,campaign_name,recipient,isp,event_type,smtp_code,detail,occurred_at)
  VALUES(_server,e->>'eventKey',m.id,m.campaign_id,campaign.name,m.email,provider,event_type,code,detail,happened_at)
  ON CONFLICT(server_id,event_key) DO NOTHING RETURNING id INTO new_id;
  IF new_id IS NULL THEN CONTINUE; END IF;
  accepted:=accepted+1;
  IF smtp_policy IS NOT NULL THEN
   UPDATE public.campaign_messages SET delivery_state=CASE WHEN code>=500 THEN 'bounced' ELSE 'deferred' END
   WHERE id=m.id AND delivery_state IN ('pending','deferred');
   CONTINUE;
  END IF;

  UPDATE public.campaign_messages SET delivery_state=CASE
    WHEN event_type='complaint' THEN 'complained'
    WHEN delivery_state='complained' THEN delivery_state
    WHEN event_type='bounce' THEN 'bounced'
    WHEN delivery_state='bounced' THEN delivery_state
    WHEN event_type='delivered' THEN 'delivered'
    WHEN delivery_state='delivered' THEN delivery_state ELSE 'deferred' END WHERE id=m.id;

  IF event_type IN ('bounce','complaint') THEN
   INSERT INTO public.suppressions(email_md5,reason,source)
   VALUES(md5(lower(btrim(m.email))),event_type,'KumoMTA')
   ON CONFLICT(email_md5) DO UPDATE SET reason=CASE WHEN EXCLUDED.reason='complaint' THEN 'complaint' ELSE suppressions.reason END;
   UPDATE public.contacts SET status=CASE WHEN event_type='complaint' THEN 'complained' WHEN status='complained' THEN status ELSE 'bounced' END
   WHERE email_md5=md5(lower(btrim(m.email)));
  END IF;

  reason:=NULL;
  isolate_list:=false;
  alert_isp:=provider;
  IF event_type='bounce' THEN
   alert_rule:='hard_bounce';
   alert_isp:='Tous';
   SELECT count(*),count(*) FILTER(WHERE EXISTS(
     SELECT 1 FROM public.delivery_events de WHERE de.campaign_id=m.campaign_id AND de.message_id=sample.id AND de.event_type='bounce' AND public.provider_smtp_policy(de.isp,de.smtp_code,de.detail) IS NULL
   )) INTO total_n,bad_n
   FROM (
     SELECT id FROM public.campaign_messages
     WHERE campaign_id=m.campaign_id AND (status='sent' OR delivery_state<>'pending')
     ORDER BY sent_at NULLS LAST,created_at,id LIMIT 500
   ) sample;
   IF total_n>0 AND bad_n::numeric/total_n>0.03 THEN
    reason:='Rebonds durs > 3 % sur les premiers 500 messages acceptés';
   ELSE
    SELECT count(*) INTO total_n FROM public.campaign_messages cm
    WHERE cm.campaign_id=m.campaign_id AND (cm.status='sent' OR cm.delivery_state<>'pending');
    SELECT count(DISTINCT de.message_id) INTO bad_n FROM public.delivery_events de
    WHERE de.campaign_id=m.campaign_id AND de.event_type='bounce' AND public.provider_smtp_policy(de.isp,de.smtp_code,de.detail) IS NULL;
    IF total_n>=20 AND bad_n::numeric/total_n>=0.05 THEN
     reason:='Rebonds durs ≥ 5 % sur la campagne';
    END IF;
   END IF;
   isolate_list:=bad_n>=3;
  ELSIF event_type='complaint' THEN
   alert_rule:='complaint';
   SELECT count(DISTINCT de.message_id) INTO bad_n FROM public.delivery_events de
   WHERE de.campaign_id=m.campaign_id AND de.isp=provider AND de.event_type='complaint';
   SELECT count(*) INTO total_n
   FROM public.campaign_messages cm
   WHERE cm.campaign_id=m.campaign_id AND (cm.status='sent' OR cm.delivery_state<>'pending') AND
    CASE WHEN lower(split_part(cm.email,'@',2)) IN ('gmail.com','googlemail.com') THEN 'Gmail'
    WHEN lower(split_part(cm.email,'@',2)) IN ('outlook.com','hotmail.com','hotmail.fr','outlook.fr','live.com','msn.com') THEN 'Microsoft'
    WHEN lower(split_part(cm.email,'@',2)) IN ('yahoo.com','yahoo.fr','aol.com') THEN 'Yahoo'
    WHEN lower(split_part(cm.email,'@',2)) IN ('orange.fr','wanadoo.fr') THEN 'Orange'
    WHEN lower(split_part(cm.email,'@',2)) IN ('sfr.fr','neuf.fr') THEN 'SFR'
    ELSE lower(split_part(cm.email,'@',2)) END=provider;

   IF total_n>0 AND bad_n::numeric/total_n>0.0008 THEN
    reason:='Plaintes > 0,08 % chez '||provider;
   ELSE
    SELECT count(DISTINCT recent.message_id)=3 AND bool_and(recent.event_type='complaint') INTO consecutive
    FROM (
      SELECT de.message_id,de.event_type FROM public.delivery_events de
      WHERE de.campaign_id=m.campaign_id AND de.isp=provider
      ORDER BY de.occurred_at DESC,de.received_at DESC,de.id DESC LIMIT 3
    ) recent;
    IF consecutive THEN reason:='3 plaintes successives chez '||provider; END IF;
   END IF;
   isolate_list:=bad_n>=3 OR (total_n>=100 AND bad_n::numeric/total_n>0.003);
  ELSIF event_type='deferred' AND code=421 AND happened_at BETWEEN now()-interval '5 minutes' AND now()+interval '1 minute' THEN
   alert_rule:='throttle';
   SELECT count(DISTINCT de.message_id) INTO bad_n FROM public.delivery_events de
   WHERE de.campaign_id=m.campaign_id AND de.isp=provider AND de.event_type='deferred' AND de.smtp_code=421 AND public.provider_smtp_policy(de.isp,de.smtp_code,de.detail) IS NULL
     AND de.occurred_at BETWEEN now()-interval '5 minutes' AND now()+interval '1 minute';
   total_n:=bad_n;
   IF detail ~ '(^|[^0-9])4[.]7[.][0-9]+([^0-9]|$)' OR bad_n>=3 THEN
    reason:='Limitation SMTP 421 chez '||provider;
   END IF;
  END IF;

  IF reason IS NOT NULL THEN
   alert_rate:=CASE WHEN total_n>0 THEN bad_n::numeric/total_n ELSE 0 END;
   INSERT INTO public.delivery_alerts(campaign_id,campaign_name,rule,isp,rate,sample_size)
   VALUES(m.campaign_id,campaign.name,alert_rule,alert_isp,alert_rate,total_n)
   ON CONFLICT(campaign_id,rule,isp) DO UPDATE SET rate=EXCLUDED.rate,sample_size=EXCLUDED.sample_size;
   UPDATE public.campaigns SET
    status=CASE WHEN status='queued' THEN 'paused' ELSE status END,
    auto_pause_reason=COALESCE(auto_pause_reason,reason)
   WHERE id=m.campaign_id AND status<>'cancelled';
   IF isolate_list AND campaign.list_id IS NOT NULL THEN
    UPDATE public.contact_lists SET quarantined_at=now(),quarantine_reason=reason
    WHERE id=campaign.list_id AND quarantined_at IS NULL;
   END IF;
  END IF;
 END LOOP;
 RETURN accepted;
END;
$$;

GRANT ALL ON public.delivery_provider_holds TO service_role;

-- Source: 0051_delivery_audience_quality.sql

CREATE INDEX subscription_confirmations_recent_contact
  ON public.subscription_confirmations(email_md5,confirmed_at DESC);
CREATE INDEX campaign_messages_recent_injection_server
  ON public.campaign_messages(server_id,greatest(sent_at,permit_granted_at),campaign_id)
  WHERE sent_at IS NOT NULL OR permit_granted_at IS NOT NULL;

CREATE FUNCTION public.has_recent_delivery_engagement(_email text,_days integer)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subscription_confirmations s
    WHERE s.email_md5=md5(lower(btrim(_email))) AND s.confirmed_at >= now()-make_interval(days=>_days)
  ) OR EXISTS (
    SELECT 1 FROM public.campaign_messages m
    WHERE lower(btrim(m.email))=lower(btrim(_email)) AND m.verified_click_id IS NOT NULL
      AND m.clicked_at >= now()-make_interval(days=>_days)
  )
$$;

CREATE OR REPLACE FUNCTION public.campaign_sunset_contacts(_ids uuid[],_days integer)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id FROM public.contacts c WHERE c.id=ANY(_ids) AND _days IN (30,60,90,365)
   AND NOT public.has_recent_delivery_engagement(c.email,_days)
   AND EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE lower(btrim(m.email))=lower(btrim(c.email))
     AND m.contact_id IS NOT NULL AND m.delivery_state='delivered' AND m.sent_at < now()-make_interval(days=>_days)
   )
$$;

CREATE OR REPLACE FUNCTION public.campaign_sunset_contacts_by_isp(_ids uuid[])
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id FROM public.contacts c CROSS JOIN LATERAL (
   SELECT CASE public.campaign_recipient_provider(lower(split_part(c.email,'@',2)))
     WHEN 'Gmail' THEN 30 WHEN 'Yahoo' THEN 30 WHEN 'Orange' THEN 60 WHEN 'Free' THEN 60 WHEN 'SFR' THEN 60 ELSE 90 END AS days
 ) cohort
 WHERE c.id=ANY(_ids) AND NOT public.has_recent_delivery_engagement(c.email,cohort.days)
   AND EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE lower(btrim(m.email))=lower(btrim(c.email))
     AND m.contact_id IS NOT NULL AND m.delivery_state='delivered' AND m.sent_at < now()-make_interval(days=>cohort.days)
   )
$$;

CREATE FUNCTION public.stage_released_campaign_provider()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  base_time timestamptz;
BEGIN
  SELECT greatest(now(),scheduled_at) INTO base_time FROM public.campaigns WHERE id=NEW.campaign_id;
  WITH ranked AS (
    SELECT m.id, row_number() OVER (
      ORDER BY public.has_recent_delivery_engagement(m.email,30) DESC,m.created_at,m.id
    ) AS position, count(*) OVER () AS size
    FROM public.campaign_messages m WHERE m.campaign_id=NEW.campaign_id AND m.status='queued'
      AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=NEW.provider
  )
  UPDATE public.campaign_messages m SET available_at=greatest(m.available_at,base_time+
    CASE WHEN ranked.position<=greatest(1,least(25,ceil(ranked.size*0.1))) THEN interval '0 minutes'
         WHEN ranked.position<=greatest(2,ceil(ranked.size*0.5)) THEN interval '20 minutes'
         ELSE interval '40 minutes' END)
  FROM ranked WHERE m.id=ranked.id AND m.status='queued';
  RETURN NEW;
END;
$$;
CREATE TRIGGER stage_released_campaign_provider AFTER INSERT ON public.campaign_placement_releases
FOR EACH ROW EXECUTE FUNCTION public.stage_released_campaign_provider();

CREATE FUNCTION public.read_sponsor_delivery_quality(_offer uuid)
RETURNS TABLE(source text, accepted bigint, hard_bounces bigint, complaints bigint, unsubscribes bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH recent AS (
    SELECT e.message_id,e.campaign_id,
      bool_or(e.event_type='delivered') AS accepted,
      bool_or(e.event_type='bounce' AND public.provider_smtp_policy(e.isp,e.smtp_code,e.detail) IS NULL) AS bounced,
      bool_or(e.event_type='complaint') AS complained
    FROM public.delivery_events e JOIN public.campaigns c ON c.id=e.campaign_id
    WHERE (c.sponsor_offer_id=_offer OR (_offer IS NULL AND c.list_id IS NOT NULL))
      AND e.occurred_at>=now()-interval '7 days'
    GROUP BY e.message_id,e.campaign_id
  ), totals AS (
    SELECT c.list_id, count(*) FILTER (WHERE r.accepted) AS accepted,
      count(*) FILTER (WHERE r.bounced) AS bounced,count(*) FILTER (WHERE r.complained) AS complained, 0::bigint AS unsubscribed
    FROM recent r JOIN public.campaigns c ON c.id=r.campaign_id GROUP BY c.list_id
    UNION ALL
    SELECT c.list_id,0,0,0,count(*)
    FROM public.suppressions s JOIN public.campaigns c ON s.source='campagne '||c.id::text
    WHERE (c.sponsor_offer_id=_offer OR (_offer IS NULL AND c.list_id IS NOT NULL))
      AND s.reason='unsubscribe' AND s.created_at>=now()-interval '7 days'
    GROUP BY c.list_id
  )
  SELECT coalesce(l.name,'Liste inconnue'),sum(t.accepted)::bigint,sum(t.bounced)::bigint,
    sum(t.complained)::bigint,sum(t.unsubscribed)::bigint
  FROM totals t LEFT JOIN public.contact_lists l ON l.id=t.list_id
  GROUP BY l.id,l.name ORDER BY sum(t.accepted) DESC
$$;

CREATE FUNCTION public.agent_provider_holds(_server uuid)
RETURNS TABLE(campaign uuid, domain text, until_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT DISTINCT c.id,lower(split_part(m.email,'@',2)),h.until_at
  FROM public.delivery_provider_holds h
  JOIN public.campaigns c ON lower(split_part(c.from_email,'@',2))=h.sender_domain
  JOIN public.campaign_messages m ON m.campaign_id=c.id AND m.server_id=_server
  WHERE (h.until_at IS NULL OR h.until_at>now())
    AND NOT (c.placement_probe_token IS NOT NULL AND h.reason='outlook_auth')
    AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=h.provider
    AND (m.sent_at IS NOT NULL OR m.permit_granted_at IS NOT NULL)
    AND greatest(m.sent_at,m.permit_granted_at)>now()-interval '14 days'
  UNION
  SELECT DISTINCT c.id,lower(split_part(m.email,'@',2)),NULL::timestamptz
  FROM public.sponsor_offers o JOIN public.campaigns c ON c.sponsor_offer_id=o.id
  JOIN public.campaign_messages m ON m.campaign_id=c.id AND m.server_id=_server
  WHERE (o.status<>'active' OR o.delivery_paused) AND (m.sent_at IS NOT NULL OR m.permit_granted_at IS NOT NULL)
    AND greatest(m.sent_at,m.permit_granted_at)>now()-interval '14 days'
$$;

REVOKE ALL ON FUNCTION public.has_recent_delivery_engagement(text,integer),
  public.stage_released_campaign_provider(),public.read_sponsor_delivery_quality(uuid),public.agent_provider_holds(uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_sponsor_delivery_quality(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.agent_provider_holds(uuid) TO service_role;

-- Source: 0052_observed_campaign_waves.sql

ALTER TABLE public.campaign_messages ADD COLUMN delivery_wave smallint CHECK (delivery_wave BETWEEN 1 AND 3);
CREATE INDEX campaign_messages_delivery_wave ON public.campaign_messages(
  campaign_id,public.campaign_recipient_provider(lower(split_part(email,'@',2))),delivery_wave
) WHERE delivery_wave IS NOT NULL;

CREATE TABLE public.campaign_delivery_waves (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  provider text NOT NULL,
  allowed_wave smallint NOT NULL DEFAULT 1 CHECK (allowed_wave BETWEEN 1 AND 3),
  next_check_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(campaign_id,provider)
);
CREATE INDEX campaign_delivery_waves_due ON public.campaign_delivery_waves(next_check_at,campaign_id,provider)
  WHERE allowed_wave<3;
ALTER TABLE public.campaign_delivery_waves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_delivery_waves FROM PUBLIC,anon,authenticated;

-- Existing authorizations keep their original schedule. New authorizations
-- assign waves while preserving each recipient's scheduled availability.
CREATE OR REPLACE FUNCTION public.stage_released_campaign_provider()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.campaign_delivery_waves(campaign_id,provider)
  VALUES (NEW.campaign_id,NEW.provider) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN NEW; END IF;

  WITH ranked AS (
    SELECT m.id,row_number() OVER (
      ORDER BY public.has_recent_delivery_engagement(m.email,30) DESC,m.created_at,m.id
    ) AS position,count(*) OVER () AS size
    FROM public.campaign_messages m WHERE m.campaign_id=NEW.campaign_id AND m.status='queued'
      AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=NEW.provider
  )
  UPDATE public.campaign_messages m SET delivery_wave=CASE
    WHEN ranked.position<=greatest(1,least(25,ceil(ranked.size*0.1))) THEN 1
    WHEN ranked.position<=greatest(2,ceil(ranked.size*0.5)) THEN 2
    ELSE 3 END
  FROM ranked WHERE m.id=ranked.id AND m.status='queued';
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.campaign_wave_ready(_campaign uuid,_email text,_wave smallint)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT _wave IS NULL OR EXISTS (
    SELECT 1 FROM public.campaign_delivery_waves w
    WHERE w.campaign_id=_campaign AND w.allowed_wave>=_wave
      AND w.provider=public.campaign_recipient_provider(lower(split_part(_email,'@',2)))
  )
$$;

CREATE FUNCTION public.read_campaign_wave_status(_campaign uuid)
RETURNS TABLE(provider text,wave smallint,planned integer,accepted integer,deferred integer,bounced integer,
  complaints integer,remaining integer,state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH summary AS (
  SELECT w.provider,w.allowed_wave,c.status,c.auto_pause_reason,
    count(*) FILTER (WHERE m.delivery_wave=w.allowed_wave AND m.status<>'skipped')::integer AS planned,
    count(*) FILTER (WHERE m.delivery_wave=w.allowed_wave AND EXISTS (
      SELECT 1 FROM public.delivery_events e WHERE e.campaign_id=c.id AND e.message_id=m.id
        AND e.event_type='delivered' AND e.smtp_code BETWEEN 200 AND 299
    ))::integer AS accepted,
    count(*) FILTER (WHERE m.delivery_wave=w.allowed_wave AND m.delivery_state='deferred')::integer AS deferred,
    count(*) FILTER (WHERE m.delivery_wave=w.allowed_wave AND m.delivery_state='bounced')::integer AS bounced,
    count(*) FILTER (WHERE m.delivery_wave<=w.allowed_wave AND m.delivery_state='complained')::integer AS complaints,
    count(*) FILTER (WHERE m.delivery_wave>w.allowed_wave AND m.status IN ('queued','claimed'))::integer AS remaining,
    count(*) FILTER (WHERE m.delivery_wave=w.allowed_wave AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)) AS pending,
    max(greatest(m.sent_at,m.permit_granted_at)) FILTER (WHERE m.delivery_wave=w.allowed_wave) AS last_sent,
    EXISTS (
      SELECT 1 FROM public.campaign_placement_releases r
      JOIN public.campaign_placement_monitors p ON p.campaign_id=r.campaign_id
      WHERE r.campaign_id=c.id AND r.provider=w.provider AND p.completed_at IS NOT NULL AND p.unsubscribe_verified
        AND p.observed_at>now()-interval '24 hours'
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(p.seeds) s
          WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))=w.provider)
        AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p.seeds) s
          WHERE public.campaign_recipient_provider(lower(split_part(s->>'address','@',2)))=w.provider
          AND (s->>'placement' NOT IN ('inbox','promotions')
            OR (s->'authentication'->>'spf') IS DISTINCT FROM 'pass'
            OR (s->'authentication'->>'dkim') IS DISTINCT FROM 'pass'
            OR (s->'authentication'->>'dmarc') IS DISTINCT FROM 'pass'
            OR (s->'authentication'->'one_click') IS DISTINCT FROM 'true'::jsonb))
    ) AS witnesses_ok,
    EXISTS (
      SELECT 1 FROM public.delivery_provider_holds h
      WHERE h.provider=w.provider AND h.sender_domain=lower(split_part(c.from_email,'@',2))
        AND (h.until_at IS NULL OR h.until_at>now())
    ) AS smtp_hold
  FROM public.campaign_delivery_waves w JOIN public.campaigns c ON c.id=w.campaign_id
  JOIN public.campaign_messages m ON m.campaign_id=w.campaign_id AND m.delivery_wave IS NOT NULL
    AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=w.provider
  WHERE w.campaign_id=_campaign
  GROUP BY w.provider,w.allowed_wave,c.id
 )
 SELECT s.provider,s.allowed_wave,s.planned,s.accepted,s.deferred,s.bounced,s.complaints,s.remaining,
   CASE WHEN s.remaining=0 THEN 'last'
        WHEN s.status<>'queued' OR s.auto_pause_reason IS NOT NULL OR s.smtp_hold THEN 'hold'
        WHEN s.complaints>0 THEN 'complaint'
        WHEN NOT s.witnesses_ok THEN 'witness'
        WHEN s.pending>0 THEN 'pending'
        WHEN s.last_sent>now()-interval '10 minutes' THEN 'observing'
        WHEN s.bounced*100.0>s.planned*5.0 THEN 'bounce'
        WHEN s.deferred*100.0>s.planned*10.0 THEN 'deferred'
        WHEN s.planned=0 OR s.accepted<least(5,s.planned) OR s.accepted*100.0<s.planned*90.0 THEN 'insufficient'
        ELSE 'ready' END
 FROM summary s ORDER BY s.provider
$$;

CREATE FUNCTION public.advance_campaign_waves(_server uuid)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  candidate record;
  decision text;
BEGIN
  FOR candidate IN
    SELECT w.campaign_id,w.provider
    FROM public.campaign_delivery_waves w JOIN public.campaigns c ON c.id=w.campaign_id
    WHERE c.status='queued' AND c.auto_pause_reason IS NULL
      AND _server=ANY(c.server_ids) AND (c.scheduled_at IS NULL OR c.scheduled_at<=now())
      AND w.allowed_wave<3 AND w.next_check_at<=now()
      AND EXISTS (
        SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=w.campaign_id
          AND m.delivery_wave>w.allowed_wave AND m.status='queued'
          AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=w.provider
      )
    ORDER BY w.next_check_at,w.campaign_id,w.provider LIMIT 25 FOR NO KEY UPDATE OF c SKIP LOCKED
  LOOP
    SELECT s.state INTO decision FROM public.read_campaign_wave_status(candidate.campaign_id) s
    WHERE s.provider=candidate.provider;
    UPDATE public.campaign_delivery_waves SET
      allowed_wave=allowed_wave+CASE WHEN decision='ready' THEN 1 ELSE 0 END,
      next_check_at=now()+interval '1 minute'
    WHERE campaign_id=candidate.campaign_id AND provider=candidate.provider;
  END LOOP;
END;
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_waves;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_waves(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.id=_id AND m.server_id=_server
      AND public.campaign_wave_ready(m.campaign_id,m.email,m.delivery_wave)
  ) THEN RETURN false; END IF;
  RETURN public.agent_may_inject_before_waves(_server,_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.advance_campaign_waves(_server);
 UPDATE public.campaign_messages m SET
   status=CASE WHEN m.delivery_state='pending' THEN 'failed' ELSE 'sent' END,
   sent_at=CASE WHEN m.delivery_state='pending' THEN m.sent_at ELSE coalesce(m.sent_at,m.permit_granted_at,m.claimed_at) END,
   injection_uncertain_at=CASE WHEN m.delivery_state='pending' THEN now() END,
   error=CASE WHEN m.delivery_state='pending' THEN 'Injection KumoMTA à vérifier' END
 WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='claimed' AND cm.claimed_at<now()-interval '15 minutes'
   ORDER BY cm.claimed_at,cm.id LIMIT 500 FOR UPDATE OF cm SKIP LOCKED
 );
 UPDATE public.campaign_messages SET status='failed',error='Destinataire supprimé avant injection'
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='queued'
     AND EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   FOR UPDATE OF cm SKIP LOCKED
 );
 RETURN QUERY UPDATE public.campaign_messages SET status='claimed',claimed_at=now()
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE cm.server_id=_server AND public.campaign_can_claim(c,_server)
     AND public.campaign_message_ready(c,cm.email)
     AND public.campaign_wave_ready(c.id,cm.email,cm.delivery_wave)
     AND (cm.available_at IS NULL OR cm.available_at<=now()) AND cm.status='queued'
     AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   ORDER BY cm.created_at,cm.id LIMIT GREATEST(0,LEAST(_limit,500)) FOR UPDATE OF c,cm SKIP LOCKED
 )
 RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.campaign_wave_ready(uuid,text,smallint),
  public.advance_campaign_waves(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.read_campaign_wave_status(uuid),public.agent_may_inject(uuid,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_campaign_wave_status(uuid),public.agent_may_inject(uuid,uuid)
  TO service_role;

GRANT ALL ON public.campaign_delivery_waves TO service_role;

-- Source: 0053_smtp_freshness_and_send_windows.sql

ALTER TABLE public.campaigns
 ADD COLUMN send_window_start smallint,
 ADD COLUMN send_window_end smallint,
 ADD CONSTRAINT campaigns_send_window_check CHECK (
   (send_window_start IS NULL AND send_window_end IS NULL)
   OR (send_window_start IS NOT NULL AND send_window_end IS NOT NULL
      AND send_window_start BETWEEN 0 AND 1439 AND send_window_end BETWEEN 0 AND 1439 AND send_window_start<>send_window_end)
 );
ALTER TABLE public.campaign_messages ADD COLUMN send_time_zone text;

CREATE TABLE public.agent_smtp_scans (
 server_id uuid PRIMARY KEY REFERENCES public.managed_servers(id) ON DELETE CASCADE,
 reported_at timestamptz NOT NULL,
 observed_through timestamptz NOT NULL
);
ALTER TABLE public.agent_smtp_scans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_smtp_scans FROM PUBLIC,anon,authenticated;
CREATE INDEX delivery_events_server_received ON public.delivery_events(server_id,received_at DESC);

CREATE FUNCTION public.record_agent_smtp_scan(_server uuid,_through timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _through IS NULL OR _through NOT BETWEEN now()-interval '1 hour' AND now() THEN RETURN false; END IF;
 INSERT INTO public.agent_smtp_scans(server_id,reported_at,observed_through)
 VALUES (_server,now(),_through)
 ON CONFLICT(server_id) DO UPDATE SET reported_at=now(),
   observed_through=greatest(agent_smtp_scans.observed_through,EXCLUDED.observed_through);
 RETURN true;
END;
$$;

CREATE FUNCTION public.smtp_scan_current(_server uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS (SELECT 1 FROM public.agent_smtp_scans
  WHERE server_id=_server AND observed_through>=now()-interval '5 minutes');
$$;

CREATE FUNCTION public.read_campaign_smtp_scans(_campaign uuid)
RETURNS TABLE(server_id uuid,label text,reported_at timestamptz,observed_through timestamptz,last_event_at timestamptz,current_scan boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.id,s.label,scan.reported_at,scan.observed_through,last_event.received_at,public.smtp_scan_current(s.id)
 FROM public.campaigns c JOIN public.managed_servers s ON s.id=ANY(c.server_ids)
 LEFT JOIN public.agent_smtp_scans scan ON scan.server_id=s.id
 LEFT JOIN LATERAL (SELECT e.received_at FROM public.delivery_events e WHERE e.server_id=s.id
   ORDER BY e.received_at DESC LIMIT 1) last_event ON true
 WHERE c.id=_campaign
$$;

CREATE FUNCTION public.campaign_quiet_next(_campaign public.campaigns,_zone text,_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE
 local_time timestamp;
 minute_of_day integer;
 opening timestamp;
 zone text := coalesce(_zone,'UTC');
 start_min integer := _campaign.send_window_start;
 end_min integer := _campaign.send_window_end;
BEGIN
 IF start_min IS NULL THEN RETURN NULL; END IF;
 BEGIN
  local_time := _at AT TIME ZONE zone;
 EXCEPTION WHEN invalid_parameter_value THEN
  zone := 'UTC';
  local_time := _at AT TIME ZONE zone;
 END;
 minute_of_day := extract(hour from local_time)::integer*60+extract(minute from local_time)::integer;
 IF (start_min<end_min AND minute_of_day>=start_min AND minute_of_day<end_min)
  OR (start_min>end_min AND (minute_of_day>=start_min OR minute_of_day<end_min)) THEN RETURN NULL; END IF;
 opening := date_trunc('day',local_time)+make_interval(mins=>start_min);
 IF opening<=local_time THEN opening := opening+interval '1 day'; END IF;
 RETURN opening AT TIME ZONE zone;
END;
$$;

CREATE FUNCTION public.discard_suppressed_campaign_messages(_server uuid,_campaign uuid,_only_message uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
 removed integer;
BEGIN
 UPDATE public.campaign_messages SET status='failed',error='Destinataire supprimé avant injection'
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='queued' AND (_campaign IS NULL OR cm.campaign_id=_campaign)
     AND (_only_message IS NULL OR cm.id=_only_message)
     AND EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   FOR UPDATE OF cm SKIP LOCKED
 );
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN removed;
END;
$$;

CREATE OR REPLACE FUNCTION public.advance_campaign_waves(_server uuid)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  candidate record;
  decision text;
BEGIN
  IF NOT public.smtp_scan_current(_server) THEN RETURN; END IF;
  FOR candidate IN
    SELECT w.campaign_id,w.provider
    FROM public.campaign_delivery_waves w JOIN public.campaigns c ON c.id=w.campaign_id
    WHERE c.status='queued' AND c.auto_pause_reason IS NULL
      AND _server=ANY(c.server_ids) AND (c.scheduled_at IS NULL OR c.scheduled_at<=now())
      AND w.allowed_wave<3 AND w.next_check_at<=now()
      AND EXISTS (
        SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=w.campaign_id
          AND m.delivery_wave>w.allowed_wave AND m.status='queued'
          AND public.campaign_recipient_provider(lower(split_part(m.email,'@',2)))=w.provider
      )
    ORDER BY w.next_check_at,w.campaign_id,w.provider LIMIT 25 FOR NO KEY UPDATE OF c SKIP LOCKED
  LOOP
    SELECT s.state INTO decision FROM public.read_campaign_wave_status(candidate.campaign_id) s
    WHERE s.provider=candidate.provider;
    UPDATE public.campaign_delivery_waves SET
      allowed_wave=allowed_wave+CASE WHEN decision='ready' THEN 1 ELSE 0 END,
      next_check_at=now()+interval '1 minute'
    WHERE campaign_id=candidate.campaign_id AND provider=candidate.provider;
  END LOOP;
END;
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_send_window;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_send_window(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 opening timestamptz;
 recipient text;
 use_window boolean;
BEGIN
 SELECT md5(lower(btrim(m.email))),c.send_window_start IS NOT NULL INTO recipient,use_window
 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
 WHERE m.id=_id AND m.server_id=_server AND m.status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT use_window THEN RETURN public.agent_may_inject_before_send_window(_server,_id); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(recipient,29029));
 SELECT public.campaign_quiet_next(c,m.send_time_zone,clock_timestamp()) INTO opening
 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
 WHERE m.id=_id AND m.server_id=_server AND m.status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 IF opening IS NOT NULL THEN
  UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,available_at=greatest(available_at,opening)
  WHERE id=_id AND server_id=_server AND status='claimed' AND permit_granted_at IS NULL;
  RETURN false;
 END IF;
 RETURN public.agent_may_inject_before_send_window(_server,_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.advance_campaign_waves(_server);
 UPDATE public.campaign_messages m SET
   status=CASE WHEN m.delivery_state='pending' THEN 'failed' ELSE 'sent' END,
   sent_at=CASE WHEN m.delivery_state='pending' THEN m.sent_at ELSE coalesce(m.sent_at,m.permit_granted_at,m.claimed_at) END,
   injection_uncertain_at=CASE WHEN m.delivery_state='pending' THEN now() END,
   error=CASE WHEN m.delivery_state='pending' THEN 'Injection KumoMTA à vérifier' END
 WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='claimed' AND cm.claimed_at<now()-interval '15 minutes'
   ORDER BY cm.claimed_at,cm.id LIMIT 500 FOR UPDATE OF cm SKIP LOCKED
 );
 PERFORM public.discard_suppressed_campaign_messages(_server,NULL);
 RETURN QUERY UPDATE public.campaign_messages SET status='claimed',claimed_at=now()
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE cm.server_id=_server AND public.campaign_can_claim(c,_server)
     AND public.campaign_message_ready(c,cm.email)
     AND public.campaign_wave_ready(c.id,cm.email,cm.delivery_wave)
     AND public.campaign_quiet_next(c,cm.send_time_zone,now()) IS NULL
     AND (cm.available_at IS NULL OR cm.available_at<=now()) AND cm.status='queued'
     AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(cm.email))))
   ORDER BY cm.created_at,cm.id LIMIT GREATEST(0,LEAST(_limit,500)) FOR UPDATE OF c,cm SKIP LOCKED
 )
 RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.smtp_scan_current(uuid),public.campaign_quiet_next(public.campaigns,text,timestamptz),
 public.discard_suppressed_campaign_messages(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.record_agent_smtp_scan(uuid,timestamptz),public.read_campaign_smtp_scans(uuid),public.agent_may_inject(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_agent_smtp_scan(uuid,timestamptz),public.read_campaign_smtp_scans(uuid),public.agent_may_inject(uuid,uuid)
 TO service_role;

GRANT ALL ON public.agent_smtp_scans TO service_role;

-- Source: 0054_https_unsubscribe_probe.sql

ALTER TABLE public.campaign_placement_monitors ADD COLUMN unsubscribe_https_verified_at timestamptz;
CREATE TABLE public.campaign_unsubscribe_probes (
 id uuid PRIMARY KEY,
 campaign_id uuid NOT NULL UNIQUE REFERENCES public.campaigns(id) ON DELETE CASCADE,
 test_campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
 token_message_id uuid NOT NULL REFERENCES public.campaign_messages(id) ON DELETE CASCADE,
 queued_message_id uuid NOT NULL REFERENCES public.campaign_messages(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
ALTER TABLE public.campaign_unsubscribe_probes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_unsubscribe_probes FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.reset_unsubscribe_proof_on_retest()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.unsubscribe_https_verified_at := NULL;
 RETURN NEW;
END;
$$;
CREATE TRIGGER reset_unsubscribe_proof_on_retest
BEFORE UPDATE OF test_campaign_id ON public.campaign_placement_monitors
FOR EACH ROW WHEN (OLD.test_campaign_id<>NEW.test_campaign_id)
EXECUTE FUNCTION public.reset_unsubscribe_proof_on_retest();

CREATE FUNCTION public.finish_campaign_unsubscribe_probe(_probe uuid,_http_ok boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 probe public.campaign_unsubscribe_probes;
 recipient text;
 server uuid;
 passed boolean := false;
BEGIN
 SELECT * INTO probe FROM public.campaign_unsubscribe_probes WHERE id=_probe FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT email,server_id INTO recipient,server FROM public.campaign_messages WHERE id=probe.token_message_id;
 IF _http_ok AND probe.expires_at>=now() AND EXISTS (
   SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(recipient) AND s.reason='unsubscribe'
     AND s.source='campagne '||probe.test_campaign_id::text
 ) THEN
   passed := public.discard_suppressed_campaign_messages(server,probe.test_campaign_id,probe.queued_message_id)=1
      OR EXISTS (SELECT 1 FROM public.campaign_messages WHERE id=probe.queued_message_id AND status='failed'
        AND error='Destinataire supprimé avant injection');
 END IF;
 IF passed THEN
   UPDATE public.campaign_placement_monitors SET unsubscribe_https_verified_at=now()
   WHERE campaign_id=probe.campaign_id AND test_campaign_id=probe.test_campaign_id;
   passed := FOUND;
 END IF;
 DELETE FROM public.campaign_unsubscribe_probes WHERE id=_probe;
 DELETE FROM public.campaign_messages WHERE id IN (probe.token_message_id,probe.queued_message_id);
 DELETE FROM public.suppressions WHERE email_md5=md5(recipient) AND source='campagne '||probe.test_campaign_id::text;
 UPDATE public.campaigns c SET status='done'
 WHERE c.id=probe.test_campaign_id AND c.status='queued' AND NOT EXISTS (
   SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
    AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
 );
 RETURN passed;
END;
$$;

CREATE FUNCTION public.prepare_campaign_unsubscribe_probe(_campaign uuid)
RETURNS TABLE(id uuid,token text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 monitor public.campaign_placement_monitors;
 existing public.campaign_unsubscribe_probes;
 probe_id uuid := gen_random_uuid();
 first_id uuid;
 second_id uuid;
 unsub text;
 recipient text := 'email-direct-unsub-'||probe_id::text||'@example.invalid';
BEGIN
 -- Serialize preparation and cleanup without holding a monitor row while
 -- attempting to lock an older probe.
 PERFORM pg_advisory_xact_lock(hashtextextended(_campaign::text,54054));
 SELECT * INTO existing FROM public.campaign_unsubscribe_probes p WHERE p.campaign_id=_campaign;
 IF FOUND THEN
   IF existing.expires_at>=now() THEN RETURN; END IF;
   PERFORM public.finish_campaign_unsubscribe_probe(existing.id,false);
 END IF;
 SELECT * INTO monitor FROM public.campaign_placement_monitors m WHERE m.campaign_id=_campaign FOR SHARE;
 IF NOT FOUND OR NOT monitor.unsubscribe_verified OR monitor.unsubscribe_https_verified_at IS NOT NULL THEN RETURN; END IF;
 INSERT INTO public.campaign_messages(campaign_id,server_id,email,status,available_at)
 VALUES (monitor.test_campaign_id,monitor.server_id,recipient,'skipped','infinity')
 RETURNING campaign_messages.id,unsub_token INTO first_id,unsub;
 INSERT INTO public.campaign_messages(campaign_id,server_id,email,status,available_at)
 VALUES (monitor.test_campaign_id,monitor.server_id,recipient,'queued','infinity')
 RETURNING campaign_messages.id INTO second_id;
 INSERT INTO public.campaign_unsubscribe_probes(id,campaign_id,test_campaign_id,token_message_id,queued_message_id,expires_at)
 VALUES (probe_id,_campaign,monitor.test_campaign_id,first_id,second_id,now()+interval '2 minutes');
 RETURN QUERY SELECT probe_id,unsub;
END;
$$;

ALTER FUNCTION public.release_campaign_provider(uuid,text) RENAME TO release_campaign_provider_before_https;
REVOKE ALL ON FUNCTION public.release_campaign_provider_before_https(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.release_campaign_provider(_campaign uuid,_provider text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.campaigns WHERE id=_campaign FOR NO KEY UPDATE;
 PERFORM 1 FROM public.campaign_placement_monitors WHERE campaign_id=_campaign
   AND unsubscribe_https_verified_at IS NOT NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN public.release_campaign_provider_before_https(_campaign,_provider);
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_campaign_unsubscribe_probe(uuid),
 public.finish_campaign_unsubscribe_probe(uuid,boolean),public.release_campaign_provider(uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_campaign_unsubscribe_probe(uuid),
 public.finish_campaign_unsubscribe_probe(uuid,boolean),public.release_campaign_provider(uuid,text)
 TO service_role;

ALTER FUNCTION public.read_campaign_wave_status(uuid) RENAME TO read_campaign_wave_status_before_smtp_checks;
REVOKE ALL ON FUNCTION public.read_campaign_wave_status_before_smtp_checks(uuid)
 FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.read_campaign_wave_status(_campaign uuid)
RETURNS TABLE(provider text,wave smallint,planned integer,accepted integer,deferred integer,bounced integer,
 complaints integer,remaining integer,state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT w.provider,w.wave,w.planned,w.accepted,w.deferred,w.bounced,w.complaints,w.remaining,
  CASE WHEN w.state='ready' AND NOT public.smtp_scan_current(c.server_ids[1]) THEN 'telemetry'
       WHEN w.state='ready' AND p.unsubscribe_https_verified_at IS NULL THEN 'unsubscribe'
       ELSE w.state END
 FROM public.read_campaign_wave_status_before_smtp_checks(_campaign) w
 JOIN public.campaigns c ON c.id=_campaign
 LEFT JOIN public.campaign_placement_monitors p ON p.campaign_id=c.id
$$;
REVOKE ALL ON FUNCTION public.read_campaign_wave_status(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_campaign_wave_status(uuid) TO service_role;

ALTER FUNCTION public.claim_campaign_messages(uuid,integer) RENAME TO claim_campaign_messages_before_probe_cleanup;
REVOKE ALL ON FUNCTION public.claim_campaign_messages_before_probe_cleanup(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 expired uuid;
BEGIN
 FOR expired IN SELECT p.id FROM public.campaign_unsubscribe_probes p
   JOIN public.campaign_messages m ON m.id=p.token_message_id
   WHERE m.server_id=_server AND p.expires_at<now()
   ORDER BY p.expires_at LIMIT 20 FOR UPDATE OF p SKIP LOCKED
 LOOP
   PERFORM public.finish_campaign_unsubscribe_probe(expired,false);
 END LOOP;
 RETURN QUERY SELECT * FROM public.claim_campaign_messages_before_probe_cleanup(_server,_limit);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_campaign_messages(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_campaign_messages(uuid,integer) TO service_role;

GRANT ALL ON public.campaign_unsubscribe_probes TO service_role;

-- Source: 0055_sponsor_brand_preferences.sql

CREATE TABLE public.sponsor_brands (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
 name_key text GENERATED ALWAYS AS (lower(btrim(name))) STORED UNIQUE
);
ALTER TABLE public.sponsor_offers ADD COLUMN brand_id uuid REFERENCES public.sponsor_brands(id);
ALTER TABLE public.campaigns ADD COLUMN sponsor_brand_id uuid REFERENCES public.sponsor_brands(id);
CREATE TABLE public.recipient_sponsor_blocks (
 recipient_md5 text NOT NULL CHECK (recipient_md5 ~ '^[a-f0-9]{32}$'),
 brand_id uuid NOT NULL REFERENCES public.sponsor_brands(id),
 blocked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (recipient_md5,brand_id)
);
ALTER TABLE public.sponsor_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipient_sponsor_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_brands,public.recipient_sponsor_blocks FROM PUBLIC,anon,authenticated;
CREATE INDEX campaign_messages_sponsor_history ON public.campaign_messages(md5(lower(btrim(email))),campaign_id)
 WHERE status='sent';

CREATE FUNCTION public.set_sponsor_offer_brand(_offer uuid,_name text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 brand uuid;
 cleaned text := btrim(_name);
BEGIN
 PERFORM 1 FROM public.sponsor_offers WHERE id=_offer FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF cleaned IS NOT NULL AND cleaned<>'' THEN
   INSERT INTO public.sponsor_brands(name) VALUES (cleaned)
   ON CONFLICT (name_key) DO NOTHING;
   SELECT id INTO brand FROM public.sponsor_brands WHERE name_key=lower(cleaned);
 END IF;
 UPDATE public.sponsor_offers SET brand_id=brand WHERE id=_offer;
 RETURN true;
END;
$$;

CREATE FUNCTION public.read_sponsor_offer_brand(_offer uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT b.name FROM public.sponsor_offers o JOIN public.sponsor_brands b ON b.id=o.brand_id WHERE o.id=_offer
$$;

CREATE FUNCTION public.list_sponsor_brands()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT name FROM public.sponsor_brands ORDER BY name
$$;

CREATE FUNCTION public.snapshot_campaign_sponsor_brand()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.sponsor_offer_id IS NOT DISTINCT FROM NEW.sponsor_offer_id THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND NEW.sponsor_brand_id IS NOT NULL THEN RETURN NEW; END IF;
 SELECT o.brand_id INTO NEW.sponsor_brand_id FROM public.sponsor_offers o WHERE o.id=NEW.sponsor_offer_id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER snapshot_campaign_sponsor_brand
BEFORE INSERT OR UPDATE OF sponsor_offer_id ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.snapshot_campaign_sponsor_brand();

CREATE FUNCTION public.sponsor_preference_recipient(_token text,_scope text)
RETURNS TABLE(recipient_md5 text,brand_id uuid) LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT md5(lower(btrim(m.email))),coalesce(c.sponsor_brand_id,o.brand_id)
 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
 LEFT JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id
 WHERE _scope='campaign' AND m.unsub_token=_token
 UNION ALL
 SELECT md5(lower(btrim(m.email))),coalesce(c.sponsor_brand_id,o.brand_id)
 FROM public.sponsor_purchases p JOIN public.campaign_messages m ON m.id=p.source_message_id
 JOIN public.campaigns c ON c.id=m.campaign_id JOIN public.sponsor_offers o ON o.id=p.offer_id
 WHERE _scope='purchase' AND p.feedback_hash=_token AND p.status='approved'
  AND p.approved_at>now()-interval '180 days'
$$;

CREATE FUNCTION public.read_recipient_sponsor_options(_token text,_scope text)
RETURNS TABLE(id uuid,name text,blocked boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH recipient AS (
   SELECT r.* FROM public.sponsor_preference_recipient(_token,_scope) r
   WHERE NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=r.recipient_md5)
 ), known AS (
   SELECT r.brand_id FROM recipient r
   UNION
   SELECT coalesce(c.sponsor_brand_id,o.brand_id)
   FROM recipient r JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=r.recipient_md5 AND m.status='sent'
   JOIN public.campaigns c ON c.id=m.campaign_id AND c.sponsor_offer_id IS NOT NULL
   JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id
   UNION
   SELECT b.brand_id FROM recipient r JOIN public.recipient_sponsor_blocks b ON b.recipient_md5=r.recipient_md5
 )
 SELECT brand.id,brand.name,block.brand_id IS NOT NULL
 FROM known k JOIN public.sponsor_brands brand ON brand.id=k.brand_id CROSS JOIN recipient r
 LEFT JOIN public.recipient_sponsor_blocks block ON block.recipient_md5=r.recipient_md5 AND block.brand_id=brand.id
 ORDER BY brand.name,brand.id
$$;

CREATE FUNCTION public.set_recipient_sponsor_option(_token text,_scope text,_brand uuid,_blocked boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 recipient text;
BEGIN
 SELECT r.recipient_md5 INTO recipient FROM public.sponsor_preference_recipient(_token,_scope) r;
 IF recipient IS NULL OR _blocked IS NULL THEN RETURN 'invalid'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(recipient,29029));
 IF EXISTS (SELECT 1 FROM public.suppressions WHERE email_md5=recipient) THEN RETURN 'suppressed'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.read_recipient_sponsor_options(_token,_scope) b WHERE b.id=_brand)
 THEN RETURN 'invalid'; END IF;
 IF _blocked THEN
   INSERT INTO public.recipient_sponsor_blocks(recipient_md5,brand_id) VALUES (recipient,_brand) ON CONFLICT DO NOTHING;
 ELSE
   DELETE FROM public.recipient_sponsor_blocks b WHERE b.recipient_md5=recipient AND b.brand_id=_brand;
 END IF;
 RETURN 'saved';
END;
$$;

CREATE FUNCTION public.sponsor_preference_blocked_contacts(_brand uuid,_ids uuid[])
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.id FROM public.contacts c JOIN public.recipient_sponsor_blocks b ON b.recipient_md5=c.email_md5
 WHERE b.brand_id=_brand AND c.id=ANY(_ids)
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_sponsor_preferences;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_sponsor_preferences(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 recipient text;
 campaign uuid;
 brand uuid;
BEGIN
 SELECT md5(lower(btrim(m.email))),c.id,coalesce(c.sponsor_brand_id,o.brand_id)
 INTO recipient,campaign,brand FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
 LEFT JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id
 WHERE m.id=_id AND m.server_id=_server AND m.status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 IF brand IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(recipient,29029));
   IF EXISTS (SELECT 1 FROM public.recipient_sponsor_blocks b WHERE b.recipient_md5=recipient AND b.brand_id=brand) THEN
     PERFORM 1 FROM public.campaigns c WHERE c.id=campaign FOR NO KEY UPDATE;
     UPDATE public.campaign_messages m SET status='skipped',error='Marque exclue dans les préférences du destinataire'
     WHERE m.id=_id AND m.server_id=_server AND m.status='claimed' AND m.permit_granted_at IS NULL;
     IF FOUND THEN
       UPDATE public.campaigns c SET suppressed=c.suppressed+1,
         status=CASE WHEN c.status='queued' AND NOT EXISTS (
           SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
             AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
         ) THEN 'done' ELSE c.status END
       WHERE c.id=campaign;
     END IF;
     RETURN false;
   END IF;
 END IF;
 RETURN public.agent_may_inject_before_sponsor_preferences(_server,_id);
END;
$$;

REVOKE ALL ON FUNCTION public.sponsor_preference_recipient(text,text),public.snapshot_campaign_sponsor_brand()
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.set_sponsor_offer_brand(uuid,text),public.read_sponsor_offer_brand(uuid),
 public.list_sponsor_brands(),
 public.read_recipient_sponsor_options(text,text),public.set_recipient_sponsor_option(text,text,uuid,boolean),
 public.sponsor_preference_blocked_contacts(uuid,uuid[]),public.agent_may_inject(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_sponsor_offer_brand(uuid,text),public.read_sponsor_offer_brand(uuid),
 public.list_sponsor_brands(),
 public.read_recipient_sponsor_options(text,text),public.set_recipient_sponsor_option(text,text,uuid,boolean),
 public.sponsor_preference_blocked_contacts(uuid,uuid[]),public.agent_may_inject(uuid,uuid)
 TO service_role;

GRANT ALL ON public.sponsor_brands,public.recipient_sponsor_blocks TO service_role;

-- Source: 0056_campaign_priority_and_capacity.sql

ALTER TABLE public.campaigns ADD COLUMN send_priority smallint NOT NULL DEFAULT 0 CHECK (send_priority BETWEEN -1 AND 1);

CREATE TABLE public.server_campaign_capacity (
 server_id uuid PRIMARY KEY REFERENCES public.managed_servers(id) ON DELETE CASCADE,
 per_minute integer NOT NULL CHECK (per_minute BETWEEN 1 AND 100000)
);
CREATE TABLE public.campaign_claim_reservations (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 server_id uuid NOT NULL REFERENCES public.managed_servers(id) ON DELETE CASCADE,
 reserved_at timestamptz NOT NULL,
 messages integer NOT NULL CHECK (messages BETWEEN 1 AND 500)
);
CREATE INDEX campaign_claim_reservations_window ON public.campaign_claim_reservations(server_id,reserved_at);
ALTER TABLE public.server_campaign_capacity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_claim_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.server_campaign_capacity,public.campaign_claim_reservations FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.set_server_campaign_capacity(_server uuid,_per_minute integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _per_minute IS NOT NULL AND _per_minute NOT BETWEEN 1 AND 100000 THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 IF NOT EXISTS (SELECT 1 FROM public.managed_servers WHERE id=_server AND status<>'absent') THEN RETURN false; END IF;
 IF _per_minute IS NULL THEN
   DELETE FROM public.server_campaign_capacity WHERE server_id=_server;
 ELSE
   INSERT INTO public.server_campaign_capacity(server_id,per_minute) VALUES (_server,_per_minute)
    ON CONFLICT (server_id) DO UPDATE SET per_minute=EXCLUDED.per_minute;
 END IF;
 RETURN true;
END;
$$;

CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT _message.status='queued' AND (_message.available_at IS NULL OR _message.available_at<=now())
   AND public.campaign_can_claim(_campaign,_message.server_id)
   AND public.campaign_message_ready(_campaign,_message.email)
   AND public.campaign_wave_ready(_campaign.id,_message.email,_message.delivery_wave)
   AND public.campaign_quiet_next(_campaign,_message.send_time_zone,now()) IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(_message.email))))
$$;

CREATE OR REPLACE FUNCTION public.claim_campaign_messages_before_probe_cleanup(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 budget integer;
 claimed integer;
 remaining integer := greatest(0,least(_limit,500));
 reserved timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 PERFORM public.advance_campaign_waves(_server);
 UPDATE public.campaign_messages m SET
   status=CASE WHEN m.delivery_state='pending' THEN 'failed' ELSE 'sent' END,
   sent_at=CASE WHEN m.delivery_state='pending' THEN m.sent_at ELSE coalesce(m.sent_at,m.permit_granted_at,m.claimed_at) END,
   injection_uncertain_at=CASE WHEN m.delivery_state='pending' THEN now() END,
   error=CASE WHEN m.delivery_state='pending' THEN 'Injection KumoMTA à vérifier' END
 WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='claimed' AND cm.claimed_at<now()-interval '15 minutes'
   ORDER BY cm.claimed_at,cm.id LIMIT 500 FOR UPDATE OF cm SKIP LOCKED
 );
 PERFORM public.discard_suppressed_campaign_messages(_server,NULL);
 reserved := clock_timestamp();
 SELECT per_minute INTO budget FROM public.server_campaign_capacity WHERE server_id=_server;
 IF budget IS NOT NULL THEN
   SELECT greatest(0,least(remaining,budget-coalesce(sum(r.messages),0)))::integer INTO remaining
    FROM public.campaign_claim_reservations r WHERE r.server_id=_server AND r.reserved_at>reserved-interval '1 minute';
 END IF;
 DELETE FROM public.campaign_claim_reservations r WHERE r.server_id=_server AND r.reserved_at<=reserved-interval '2 minutes';

 RETURN QUERY UPDATE public.campaign_messages SET status='claimed',claimed_at=reserved
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE cm.server_id=_server AND cm.status='queued' AND public.campaign_job_ready(c,cm)
   ORDER BY c.send_priority DESC,cm.created_at,cm.id LIMIT remaining FOR UPDATE OF c,cm SKIP LOCKED
 ) RETURNING *;
 GET DIAGNOSTICS claimed=ROW_COUNT;
 IF claimed>0 THEN
   INSERT INTO public.campaign_claim_reservations(server_id,reserved_at,messages) VALUES (_server,reserved,claimed);
 END IF;
END;
$$;

CREATE FUNCTION public.read_campaign_queue_priority(_campaign uuid)
RETURNS TABLE(server_id uuid,label text,priority smallint,per_minute integer,reserved bigint,waiting_reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.id,s.label,c.send_priority,b.per_minute,u.used,
 CASE WHEN b.per_minute IS NOT NULL AND EXISTS (
   SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.server_id=s.id
    AND m.status='queued' AND public.campaign_job_ready(c,m)
 ) THEN CASE WHEN u.used>=b.per_minute THEN 'capacity'
   WHEN EXISTS (
     SELECT 1 FROM public.campaign_messages m JOIN public.campaigns higher ON higher.id=m.campaign_id
     WHERE m.server_id=s.id AND m.status='queued' AND higher.send_priority>c.send_priority
      AND public.campaign_job_ready(higher,m)
   ) THEN 'priority'
 END END
 FROM public.campaigns c JOIN public.managed_servers s ON s.id=ANY(c.server_ids)
 LEFT JOIN public.server_campaign_capacity b ON b.server_id=s.id
 CROSS JOIN LATERAL (
   SELECT coalesce(sum(r.messages),0) AS used FROM public.campaign_claim_reservations r
   WHERE r.server_id=s.id AND r.reserved_at>now()-interval '1 minute'
 ) u
 WHERE c.id=_campaign ORDER BY s.label
$$;

REVOKE ALL ON FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.set_server_campaign_capacity(uuid,integer),public.read_campaign_queue_priority(uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_server_campaign_capacity(uuid,integer),public.read_campaign_queue_priority(uuid)
 TO service_role;

GRANT ALL ON public.server_campaign_capacity,public.campaign_claim_reservations TO service_role;

-- Source: 0057_confirmed_campaign_retry.sql

-- Some older installs lack the nullable assignment used by the A/B editor.
ALTER TABLE public.campaign_messages ADD COLUMN IF NOT EXISTS variant smallint;
ALTER TABLE public.campaign_messages ADD COLUMN retry_of uuid UNIQUE REFERENCES public.campaign_messages(id) ON DELETE SET NULL;
CREATE INDEX campaign_messages_confirmed_refusals ON public.campaign_messages(campaign_id,id)
 WHERE status='failed' AND error='Injection KumoMTA refusée' AND injection_uncertain_at IS NULL AND sent_at IS NULL AND delivery_state='pending';

CREATE FUNCTION public.campaign_retry_conflict(_message uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 WITH RECURSIVE ancestors AS (
  SELECT m.id,m.retry_of,m.status,m.sent_at,m.delivery_state,m.injection_uncertain_at
  FROM public.campaign_messages m WHERE m.id=(SELECT retry_of FROM public.campaign_messages WHERE id=_message)
  UNION ALL
  SELECT m.id,m.retry_of,m.status,m.sent_at,m.delivery_state,m.injection_uncertain_at
  FROM ancestors a JOIN public.campaign_messages m ON m.id=a.retry_of
 )
 SELECT EXISTS (SELECT 1 FROM ancestors a WHERE a.status='sent' OR a.sent_at IS NOT NULL
   OR a.delivery_state<>'pending' OR a.injection_uncertain_at IS NOT NULL)
$$;

CREATE FUNCTION public.campaign_retry_recipient_ok(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=r.md5)
  AND NOT EXISTS (SELECT 1 FROM public.recipient_mailbox_holds h WHERE h.email_md5=r.md5 AND h.until_at>now())
  AND CASE WHEN _campaign.purchase_thank_you THEN EXISTS (
    SELECT 1 FROM public.sponsor_purchases p WHERE p.thank_you_message_id=_message.id AND p.status='approved'
  ) ELSE
    NOT EXISTS (SELECT 1 FROM public.contact_lists l WHERE l.id=_campaign.list_id AND l.quarantined_at IS NOT NULL)
    AND (_campaign.list_id IS NULL OR EXISTS (
      SELECT 1 FROM public.contacts c WHERE c.id=_message.contact_id AND c.list_id=_campaign.list_id AND c.status='active'
    ))
    AND NOT EXISTS (SELECT 1 FROM public.recipient_snoozes s WHERE s.email_md5=r.md5 AND s.until_at>now())
    AND NOT EXISTS (SELECT 1 FROM public.recipient_topic_preferences p WHERE p.email_md5=r.md5 AND NOT (_campaign.topic=ANY(p.topics)))
    AND _campaign.weekly_digest=(EXISTS (SELECT 1 FROM public.recipient_digest_preferences p WHERE p.email_md5=r.md5))
    AND (NOT _campaign.fatigue_protection OR _campaign.weekly_digest
      OR coalesce(public.recipient_fatigue_until(r.md5,_message.id,now())<=now(),true))
    AND (_campaign.sponsor_offer_id IS NULL OR EXISTS (
      SELECT 1 FROM public.sponsor_offers o WHERE o.id=_campaign.sponsor_offer_id AND o.status='active' AND NOT o.delivery_paused
        AND NOT EXISTS (SELECT 1 FROM public.recipient_sponsor_blocks b WHERE b.recipient_md5=r.md5 AND b.brand_id=coalesce(_campaign.sponsor_brand_id,o.brand_id))
    ))
    AND NOT EXISTS (SELECT 1 FROM public.sponsor_purchases p WHERE p.recipient_md5=r.md5 AND p.offer_id=_campaign.sponsor_offer_id AND p.status='approved')
  END
 FROM (SELECT md5(lower(btrim(_message.email))) AS md5) r
$$;

CREATE FUNCTION public.read_campaign_retry_status(_campaign uuid)
RETURNS TABLE(confirmed integer,uncertain integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT count(*) FILTER (WHERE status='failed' AND error='Injection KumoMTA refusée'
   AND injection_uncertain_at IS NULL AND sent_at IS NULL AND delivery_state='pending')::integer,
   count(*) FILTER (WHERE injection_uncertain_at IS NOT NULL)::integer
 FROM public.campaign_messages WHERE campaign_id=_campaign
$$;

CREATE FUNCTION public.retry_confirmed_campaign_messages(_campaign uuid)
RETURNS TABLE(requeued integer,excluded integer,uncertain integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 c public.campaigns;
 counts record;
 number_requeued integer;
BEGIN
 -- Refund handling locks the purchase before the thank-you campaign.
 PERFORM 1 FROM public.sponsor_purchases p JOIN public.campaign_messages m ON m.id=p.thank_you_message_id
 WHERE m.campaign_id=_campaign ORDER BY p.finance_id FOR UPDATE OF p;
 SELECT * INTO c FROM public.campaigns WHERE id=_campaign FOR NO KEY UPDATE;
 IF NOT FOUND OR c.status='cancelled' THEN RAISE EXCEPTION 'Campagne indisponible'; END IF;
 SELECT * INTO counts FROM public.read_campaign_retry_status(_campaign);
 WITH eligible AS MATERIALIZED (
  SELECT m.id FROM public.campaign_messages m
  WHERE m.campaign_id=_campaign AND m.status='failed' AND m.error='Injection KumoMTA refusée'
    AND m.injection_uncertain_at IS NULL AND m.sent_at IS NULL AND m.delivery_state='pending'
    AND NOT EXISTS (SELECT 1 FROM public.campaign_messages child WHERE child.retry_of=m.id)
    AND NOT public.campaign_retry_conflict(m.id)
    AND public.campaign_retry_recipient_ok(c,m)
  ORDER BY m.id FOR UPDATE OF m
 ), retired AS (
  UPDATE public.campaign_messages m SET status='skipped',error='Remplacé après refus confirmé',permit_granted_at=NULL
  FROM eligible e WHERE m.id=e.id AND m.status='failed' AND m.error='Injection KumoMTA refusée'
    AND m.injection_uncertain_at IS NULL AND m.sent_at IS NULL AND m.delivery_state='pending'
  RETURNING m.*
 ), fresh AS (
  INSERT INTO public.campaign_messages(campaign_id,contact_id,email,first_name,server_id,available_at,variant,delivery_wave,send_time_zone,retry_of)
  SELECT m.campaign_id,m.contact_id,m.email,m.first_name,m.server_id,
    greatest(m.available_at,cadence.next_at),m.variant,m.delivery_wave,m.send_time_zone,m.id
  FROM retired m
  LEFT JOIN LATERAL (
   SELECT greatest(
     CASE WHEN c.list_id IS NOT NULL THEN (SELECT hours FROM public.campaign_frequency_policy WHERE singleton) ELSE 0 END,
     CASE WHEN EXISTS (SELECT 1 FROM public.recipient_weekly_preferences p WHERE p.email_md5=md5(lower(btrim(m.email)))) THEN 168 ELSE 0 END
   ) AS hours
  ) frequency ON NOT c.purchase_thank_you
  LEFT JOIN LATERAL (
   SELECT greatest(h.sent_at,h.permit_granted_at)+make_interval(hours=>frequency.hours) AS next_at
   FROM public.campaign_messages h WHERE frequency.hours>0 AND h.id<>m.id
    AND md5(lower(btrim(h.email)))=md5(lower(btrim(m.email))) AND (h.sent_at IS NOT NULL OR h.permit_granted_at IS NOT NULL)
   ORDER BY greatest(h.sent_at,h.permit_granted_at) DESC LIMIT 1
  ) cadence ON true
  RETURNING id,retry_of
 ), reassigned_purchase AS (
  UPDATE public.sponsor_purchases p SET thank_you_message_id=n.id
  FROM fresh n WHERE p.thank_you_message_id=n.retry_of
 )
 SELECT count(*)::integer INTO number_requeued FROM fresh;
 IF number_requeued>0 AND c.status='done' THEN
  UPDATE public.campaigns SET status=CASE WHEN c.auto_pause_reason IS NULL THEN 'queued' ELSE 'paused' END WHERE id=_campaign;
 END IF;
 RETURN QUERY SELECT number_requeued,greatest(counts.confirmed-number_requeued,0),counts.uncertain;
END;
$$;

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_retries;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_retries(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 job public.campaign_messages;
 c public.campaigns;
 exclusion text;
BEGIN
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 IF job.retry_of IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(md5(lower(btrim(job.email))),29029));
  SELECT * INTO c FROM public.campaigns WHERE id=job.campaign_id FOR NO KEY UPDATE;
  IF public.campaign_retry_conflict(_id) THEN
   exclusion := 'Reprise arrêtée après confirmation d’un envoi précédent';
  ELSIF NOT public.campaign_retry_recipient_ok(c,job) THEN
   exclusion := 'Reprise écartée après contrôle de l’audience';
  END IF;
 END IF;
 IF exclusion IS NOT NULL THEN
  UPDATE public.campaign_messages SET status='skipped',error=exclusion
  WHERE id=_id AND server_id=_server AND status='claimed' AND permit_granted_at IS NULL;
  IF FOUND THEN
   UPDATE public.campaigns target SET status='done' WHERE target.id=job.campaign_id AND target.status='queued' AND NOT EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=target.id
     AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
   );
  END IF;
  RETURN false;
 END IF;
 RETURN public.agent_may_inject_before_retries(_server,_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_campaign_injections(_server uuid, _receipts jsonb)
RETURNS integer LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
  repaired integer;
  repaired_campaign_ids uuid[];
BEGIN
  PERFORM c.id FROM public.campaigns c WHERE EXISTS (
    SELECT 1 FROM jsonb_to_recordset(_receipts) AS receipt("messageId" uuid)
    JOIN public.campaign_messages m ON m.id=receipt."messageId" AND m.server_id=_server
    WHERE m.campaign_id=c.id
  ) ORDER BY c.id FOR NO KEY UPDATE;
  WITH updated AS (
    UPDATE public.campaign_messages cm SET
      status='sent', sent_at=coalesce(cm.sent_at, receipt."occurredAt"), injection_uncertain_at=NULL, error=NULL
    FROM jsonb_to_recordset(_receipts) AS receipt("messageId" uuid, recipient text, "occurredAt" timestamptz)
    WHERE cm.server_id=_server AND cm.id=receipt."messageId"
      AND lower(btrim(cm.email))=lower(btrim(receipt.recipient))
      AND receipt."occurredAt" >= cm.created_at - interval '1 second'
      AND receipt."occurredAt" <= now() + interval '5 minutes'
      AND (cm.status='claimed' OR cm.injection_uncertain_at IS NOT NULL
        OR (cm.status='failed' AND cm.error IN ('Injection KumoMTA non confirmée','Injection KumoMTA refusée'))
        OR (cm.status='skipped' AND cm.error='Remplacé après refus confirmé'))
    RETURNING cm.campaign_id
  )
  SELECT count(*), array_agg(DISTINCT campaign_id) INTO repaired,repaired_campaign_ids FROM updated;
  UPDATE public.campaigns SET status='done'
  WHERE id IN (
    SELECT c.id FROM public.campaigns c WHERE c.id=ANY(repaired_campaign_ids) AND c.status='queued'
      AND NOT EXISTS (
        SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
        AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
      )
    FOR UPDATE OF c SKIP LOCKED
  );
  RETURN repaired;
END;
$$;

CREATE FUNCTION public.close_campaign_if_idle(_campaign uuid,_server uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM 1 FROM public.campaigns c WHERE c.id=_campaign AND _server=ANY(c.server_ids) FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.campaigns c SET status='done' WHERE c.id=_campaign AND c.status='queued' AND NOT EXISTS (
   SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
    AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
 );
END;
$$;

REVOKE ALL ON FUNCTION public.campaign_retry_conflict(uuid),public.campaign_retry_recipient_ok(public.campaigns,public.campaign_messages)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.read_campaign_retry_status(uuid),public.retry_confirmed_campaign_messages(uuid),public.close_campaign_if_idle(uuid,uuid),
 public.agent_may_inject(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_campaign_retry_status(uuid),public.retry_confirmed_campaign_messages(uuid),public.close_campaign_if_idle(uuid,uuid),
 public.agent_may_inject(uuid,uuid) TO service_role;

-- Source: 0058_server_maintenance.sql

ALTER TABLE public.managed_servers ADD COLUMN maintenance_since timestamptz;

CREATE FUNCTION public.set_server_maintenance(_server uuid,_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 -- Share the per-server lock used to reserve campaign messages.
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 UPDATE public.managed_servers SET maintenance_since=
  CASE WHEN _enabled THEN coalesce(maintenance_since,clock_timestamp()) END
 WHERE id=_server AND (NOT _enabled OR status<>'absent');
 RETURN FOUND;
END;
$$;

ALTER FUNCTION public.claim_campaign_messages(uuid,integer) RENAME TO claim_campaign_messages_before_maintenance;
REVOKE ALL ON FUNCTION public.claim_campaign_messages_before_maintenance(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 IF EXISTS (SELECT 1 FROM public.managed_servers WHERE id=_server AND maintenance_since IS NOT NULL) THEN
  -- Keep reconciliation and expiry cleanup running while new claims are held.
  RETURN QUERY SELECT * FROM public.claim_campaign_messages_before_maintenance(_server,0);
 ELSE
  RETURN QUERY SELECT * FROM public.claim_campaign_messages_before_maintenance(_server,_limit);
 END IF;
END;
$$;

CREATE FUNCTION public.read_server_maintenance(_server uuid)
RETURNS TABLE(maintenance_since timestamptz,queued bigint,claimed bigint,kumo_messages bigint,ready boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.maintenance_since, q.queued, q.claimed, k.messages,
  coalesce(s.maintenance_since IS NOT NULL AND q.claimed=0 AND k.messages=0,false)
 FROM public.managed_servers s
 LEFT JOIN public.server_agents a ON a.server_id=s.id
 CROSS JOIN LATERAL (
   SELECT count(*) FILTER (WHERE m.status='queued') AS queued,
          count(*) FILTER (WHERE m.status='claimed') AS claimed
   FROM public.campaign_messages m
   WHERE m.server_id=s.id AND s.maintenance_since IS NOT NULL AND m.status IN ('queued','claimed')
 ) q
 CROSS JOIN LATERAL (
   SELECT CASE WHEN a.status='online'
     AND (a.metrics #>> '{maintenance,since}')::timestamptz=s.maintenance_since
     AND (a.metrics #>> '{maintenance,receivedAt}')::timestamptz>=greatest(s.maintenance_since,now()-interval '2 minutes')
    THEN (a.metrics #>> '{maintenance,messages}')::bigint END AS messages
 ) k
 WHERE s.id=_server
$$;

ALTER FUNCTION public.read_campaign_queue_priority(uuid) RENAME TO read_campaign_queue_priority_before_maintenance;
REVOKE ALL ON FUNCTION public.read_campaign_queue_priority_before_maintenance(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.read_campaign_queue_priority(_campaign uuid)
RETURNS TABLE(server_id uuid,label text,priority smallint,per_minute integer,reserved bigint,waiting_reason text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT q.server_id,q.label,q.priority,q.per_minute,q.reserved,
  CASE WHEN s.maintenance_since IS NOT NULL AND EXISTS (
   SELECT 1 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
   WHERE m.campaign_id=_campaign AND m.server_id=s.id AND m.status='queued' AND c.status='queued'
  ) THEN 'maintenance' ELSE q.waiting_reason END
 FROM public.read_campaign_queue_priority_before_maintenance(_campaign) q
 JOIN public.managed_servers s ON s.id=q.server_id
 ORDER BY q.label
$$;

REVOKE ALL ON FUNCTION public.set_server_maintenance(uuid,boolean),public.claim_campaign_messages(uuid,integer),
 public.read_server_maintenance(uuid),public.read_campaign_queue_priority(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_server_maintenance(uuid,boolean),public.claim_campaign_messages(uuid,integer),
 public.read_server_maintenance(uuid),public.read_campaign_queue_priority(uuid) TO service_role;

-- Source: 0059_scheduled_campaign_approval.sql

-- These existing editor fields may already be present in the Lovable database.
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS ab_variants jsonb,
 ADD COLUMN IF NOT EXISTS ab_metric text, ADD COLUMN IF NOT EXISTS ab_decide_at timestamptz,
 ADD COLUMN IF NOT EXISTS ab_winner smallint;
ALTER TABLE public.campaigns
 ADD COLUMN approval_required boolean NOT NULL DEFAULT false,
 ADD COLUMN review_revision uuid,
 ADD COLUMN approved_revision uuid,
 ADD COLUMN approved_at timestamptz,
 ADD COLUMN approval_changes text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.campaign_messages ADD COLUMN claimed_revision uuid;

-- Existing scheduled sends get a first review before further injection.
UPDATE public.campaigns SET approval_required=true,review_revision=gen_random_uuid(),approval_changes=ARRAY['initial']
WHERE scheduled_at IS NOT NULL AND status IN ('queued','paused');

CREATE FUNCTION public.track_scheduled_campaign_changes()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE changed text[] := '{}';
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.scheduled_at IS NOT NULL THEN
   NEW.approval_required := true;
   NEW.review_revision := gen_random_uuid();
   IF NEW.status='paused' AND NEW.auto_pause_reason='Préparation des destinataires en cours' THEN
    NEW.approved_revision := NEW.review_revision;
    NEW.approved_at := clock_timestamp();
   ELSE
    NEW.approval_changes := ARRAY['initial'];
   END IF;
  END IF;
  RETURN NEW;
 END IF;
 IF NOT OLD.approval_required THEN
  IF NEW.scheduled_at IS NOT NULL THEN
   NEW.approval_required := true;
   NEW.review_revision := gen_random_uuid();
   NEW.approval_changes := ARRAY['initial'];
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.subject IS DISTINCT FROM OLD.subject THEN changed := array_append(changed,'subject'); END IF;
 IF NEW.html IS DISTINCT FROM OLD.html THEN changed := array_append(changed,'html'); END IF;
 IF NEW.amp_html IS DISTINCT FROM OLD.amp_html THEN changed := array_append(changed,'amp'); END IF;
 IF ROW(NEW.from_name,NEW.from_email,NEW.reply_to) IS DISTINCT FROM ROW(OLD.from_name,OLD.from_email,OLD.reply_to) THEN changed := array_append(changed,'sender'); END IF;
 IF ROW(NEW.sponsor_offer_id,NEW.sponsor_brand_id) IS DISTINCT FROM ROW(OLD.sponsor_offer_id,OLD.sponsor_brand_id) THEN changed := array_append(changed,'sponsor'); END IF;
 IF NEW.list_id IS DISTINCT FROM OLD.list_id THEN changed := array_append(changed,'list'); END IF;
 IF ROW(NEW.server_ids,NEW.vmta_pool_id) IS DISTINCT FROM ROW(OLD.server_ids,OLD.vmta_pool_id) THEN changed := array_append(changed,'server'); END IF;
 IF ROW(NEW.scheduled_at,NEW.send_window_start,NEW.send_window_end) IS DISTINCT FROM ROW(OLD.scheduled_at,OLD.send_window_start,OLD.send_window_end) THEN changed := array_append(changed,'schedule'); END IF;
 IF ROW(NEW.ab_variants,NEW.ab_metric) IS DISTINCT FROM ROW(OLD.ab_variants,OLD.ab_metric) THEN changed := array_append(changed,'variants'); END IF;
 IF ROW(NEW.topic,NEW.requires_placement,NEW.weekly_digest,NEW.fatigue_protection) IS DISTINCT FROM ROW(OLD.topic,OLD.requires_placement,OLD.weekly_digest,OLD.fatigue_protection) THEN changed := array_append(changed,'rules'); END IF;
 IF cardinality(changed)>0 THEN
  NEW.review_revision := gen_random_uuid();
  NEW.approval_changes := ARRAY(SELECT DISTINCT field FROM unnest(OLD.approval_changes||changed) field ORDER BY field);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER scheduled_campaign_changes BEFORE INSERT OR UPDATE OF
 scheduled_at,subject,html,amp_html,from_name,from_email,reply_to,sponsor_offer_id,sponsor_brand_id,list_id,server_ids,
 vmta_pool_id,send_window_start,send_window_end,ab_variants,ab_metric,topic,requires_placement,weekly_digest,fatigue_protection
 ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.track_scheduled_campaign_changes();

CREATE FUNCTION public.mark_scheduled_audience_change(_campaigns uuid[],_preparing boolean DEFAULT false)
RETURNS void LANGUAGE sql SET search_path=public AS $$
 UPDATE public.campaigns SET review_revision=gen_random_uuid(),
  approval_changes=CASE WHEN 'audience'=ANY(approval_changes) THEN approval_changes ELSE array_append(approval_changes,'audience') END
 WHERE id=ANY(_campaigns) AND approval_required AND status IN ('queued','paused')
   AND (_preparing OR auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours')
$$;
CREATE FUNCTION public.track_scheduled_audience_rows()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  -- Retries replace existing recipients and never expand the original audience.
  PERFORM public.mark_scheduled_audience_change(ARRAY(SELECT DISTINCT campaign_id FROM inserted WHERE retry_of IS NULL));
 ELSIF TG_OP='DELETE' THEN
  PERFORM public.mark_scheduled_audience_change(ARRAY(SELECT DISTINCT campaign_id FROM removed),true);
 ELSE
  PERFORM public.mark_scheduled_audience_change(ARRAY[OLD.campaign_id,NEW.campaign_id],true);
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER scheduled_audience_insert AFTER INSERT ON public.campaign_messages
 REFERENCING NEW TABLE AS inserted FOR EACH STATEMENT EXECUTE FUNCTION public.track_scheduled_audience_rows();
CREATE TRIGGER scheduled_audience_delete AFTER DELETE ON public.campaign_messages
 REFERENCING OLD TABLE AS removed FOR EACH STATEMENT EXECUTE FUNCTION public.track_scheduled_audience_rows();
CREATE TRIGGER scheduled_audience_update AFTER UPDATE OF campaign_id,email,first_name,server_id ON public.campaign_messages
 FOR EACH ROW WHEN (ROW(OLD.campaign_id,OLD.email,OLD.first_name,OLD.server_id) IS DISTINCT FROM ROW(NEW.campaign_id,NEW.email,NEW.first_name,NEW.server_id))
 EXECUTE FUNCTION public.track_scheduled_audience_rows();

CREATE FUNCTION public.track_scheduled_sponsor_link()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 UPDATE public.campaigns SET review_revision=gen_random_uuid(),
  approval_changes=CASE WHEN 'sponsor_link'=ANY(approval_changes) THEN approval_changes ELSE array_append(approval_changes,'sponsor_link') END
 WHERE sponsor_offer_id=NEW.id AND approval_required AND status IN ('queued','paused');
 RETURN NULL;
END;
$$;
CREATE TRIGGER scheduled_sponsor_link AFTER UPDATE OF tracking_url ON public.sponsor_offers
 FOR EACH ROW WHEN (OLD.tracking_url IS DISTINCT FROM NEW.tracking_url) EXECUTE FUNCTION public.track_scheduled_sponsor_link();

ALTER FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages) RENAME TO campaign_job_ready_before_approval;
CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (NOT _campaign.approval_required OR (
  _message.server_id=ANY(_campaign.server_ids) AND _campaign.approved_revision=_campaign.review_revision AND EXISTS (
   SELECT 1 FROM public.server_agents a WHERE a.server_id=_message.server_id AND a.metrics->>'campaignApproval'='true'
  ))) AND public.campaign_job_ready_before_approval(_campaign,_message)
$$;

CREATE FUNCTION public.set_claimed_campaign_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 SELECT approved_revision INTO NEW.claimed_revision FROM public.campaigns WHERE id=NEW.campaign_id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER claimed_campaign_revision BEFORE UPDATE OF status ON public.campaign_messages
 FOR EACH ROW WHEN (OLD.status='queued' AND NEW.status='claimed') EXECUTE FUNCTION public.set_claimed_campaign_revision();

ALTER FUNCTION public.agent_may_inject(uuid,uuid) RENAME TO agent_may_inject_before_approval;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_approval(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject_approved(_server uuid,_id uuid,_revision uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 job public.campaign_messages;
 campaign public.campaigns;
BEGIN
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(md5(lower(btrim(job.email))),29029));
 SELECT * INTO campaign FROM public.campaigns WHERE id=job.campaign_id FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed' AND campaign_id=campaign.id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT campaign.approval_required THEN RETURN public.agent_may_inject_before_approval(_server,_id); END IF;
 IF job.permit_granted_at IS NOT NULL OR _revision IS DISTINCT FROM job.claimed_revision THEN RETURN false; END IF;
 IF _revision IS NULL OR _revision IS DISTINCT FROM campaign.review_revision OR _revision IS DISTINCT FROM campaign.approved_revision
  OR NOT coalesce(_server=ANY(campaign.server_ids),false) THEN
  UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,claimed_revision=NULL WHERE id=_id;
  RETURN false;
 END IF;
 RETURN public.agent_may_inject_before_approval(_server,_id);
END;
$$;
CREATE FUNCTION public.agent_may_inject(_server uuid,_id uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.agent_may_inject_approved(_server,_id,NULL)
$$;

CREATE FUNCTION public.read_scheduled_campaign_approval(_campaign uuid)
RETURNS TABLE(revision uuid, approved_at timestamptz, pending boolean, changes text[], subject text,
 from_name text, from_email text, reply_to text, html text, amp_html text, variants jsonb, scheduled_at timestamptz,
 list_name text, recipient_count bigint, servers text[], pool text, sponsor_url text, outdated_agents text[], routing_mismatch boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT c.review_revision,c.approved_at,c.review_revision IS DISTINCT FROM c.approved_revision,c.approval_changes,
  c.subject,c.from_name,c.from_email,c.reply_to,
  CASE WHEN c.review_revision IS DISTINCT FROM c.approved_revision THEN c.html END,
  CASE WHEN c.review_revision IS DISTINCT FROM c.approved_revision THEN c.amp_html END,
  CASE WHEN c.review_revision IS DISTINCT FROM c.approved_revision THEN c.ab_variants END,
  c.scheduled_at,l.name,
  CASE WHEN c.review_revision IS DISTINCT FROM c.approved_revision THEN
   (SELECT count(*) FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.retry_of IS NULL)
   ELSE c.total END,
  ARRAY(SELECT s.label FROM public.managed_servers s WHERE s.id=ANY(c.server_ids) ORDER BY s.label),
  p.name,o.tracking_url,
  ARRAY(SELECT s.label FROM public.managed_servers s LEFT JOIN public.server_agents a ON a.server_id=s.id
   WHERE s.id=ANY(c.server_ids) AND a.metrics->>'campaignApproval' IS DISTINCT FROM 'true' ORDER BY s.label),
  EXISTS (SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','claimed')
   AND m.permit_granted_at IS NULL AND NOT coalesce(m.server_id=ANY(c.server_ids),false))
 FROM public.campaigns c LEFT JOIN public.contact_lists l ON l.id=c.list_id
 LEFT JOIN public.vmta_pools p ON p.id=c.vmta_pool_id LEFT JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id
 WHERE c.id=_campaign AND c.approval_required
$$;

CREATE FUNCTION public.approve_scheduled_campaign(_campaign uuid,_revision uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.campaigns c SET approved_revision=_revision,approved_at=clock_timestamp(),approval_changes='{}'
 WHERE c.id=_campaign AND c.approval_required AND c.review_revision=_revision
  AND c.approved_revision IS DISTINCT FROM _revision AND c.status IN ('queued','paused')
  AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
  AND NOT EXISTS (SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','claimed')
   AND m.permit_granted_at IS NULL AND NOT coalesce(m.server_id=ANY(c.server_ids),false));
 IF NOT FOUND THEN RETURN false; END IF;
 -- The older copy has no permit. Its old revision cannot authorize a new claim.
 UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,claimed_revision=NULL
 WHERE campaign_id=_campaign AND status='claimed' AND permit_granted_at IS NULL;
 RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.track_scheduled_campaign_changes(),public.track_scheduled_audience_rows(),
 public.mark_scheduled_audience_change(uuid[],boolean),public.track_scheduled_sponsor_link(),
 public.set_claimed_campaign_revision(),public.campaign_job_ready(public.campaigns,public.campaign_messages)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.agent_may_inject(uuid,uuid),public.agent_may_inject_approved(uuid,uuid,uuid),
 public.read_scheduled_campaign_approval(uuid),public.approve_scheduled_campaign(uuid,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.agent_may_inject(uuid,uuid),public.agent_may_inject_approved(uuid,uuid,uuid),
 public.read_scheduled_campaign_approval(uuid),public.approve_scheduled_campaign(uuid,uuid)
 TO service_role;

-- Source: 0060_campaign_audience_conflicts.sql

CREATE INDEX campaign_pending_recipient_lookup ON public.campaign_messages (md5(lower(btrim(email))))
 WHERE status IN ('queued','claimed');

CREATE FUNCTION public.forecast_campaign_conflicts(
 _recipients jsonb, _server uuid, _priority smallint, _as_of timestamptz, _cap_hours integer,
 _window_start integer, _window_end integer
)
RETURNS TABLE(overlap bigint, draft_at_risk bigint, campaigns jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH settings AS (
  SELECT make_interval(hours=>greatest(_cap_hours,24)) AS horizon,
         make_interval(hours=>_cap_hours) AS cap,
         jsonb_populate_record(NULL::public.campaigns,
          jsonb_build_object('send_window_start',_window_start,'send_window_end',_window_end)) AS draft
 ), audience AS MATERIALIZED (
  SELECT r.email_md5,
    min(coalesce(public.campaign_quiet_next(s.draft,r.zone,r.planned_at),r.planned_at)) AS planned_at
  FROM jsonb_to_recordset(_recipients) AS r(email_md5 text,planned_at timestamptz,zone text)
  CROSS JOIN settings s
  WHERE r.email_md5 ~ '^[a-f0-9]{32}$' AND r.planned_at >= _as_of
  GROUP BY r.email_md5
 ), pairs AS (
  SELECT DISTINCT ON (a.email_md5,c.id)
    a.email_md5,c.id,c.name,c.scheduled_at,c.send_priority,c.status,
    a.planned_at AS draft_at, timing.planned_at AS other_at,
    m.server_id,m.status='claimed' AS claimed,m.permit_granted_at IS NOT NULL AS permitted
  FROM audience a
  JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=a.email_md5 AND m.status IN ('queued','claimed')
  JOIN public.campaigns c ON c.id=m.campaign_id
  JOIN public.contact_lists l ON l.id=c.list_id AND l.quarantined_at IS NULL
  CROSS JOIN settings s
  CROSS JOIN LATERAL (SELECT greatest(_as_of,c.scheduled_at,m.available_at) AS earliest) base
  CROSS JOIN LATERAL (
   SELECT coalesce(m.permit_granted_at,public.campaign_quiet_next(c,m.send_time_zone,base.earliest),base.earliest) AS planned_at
  ) timing
  WHERE (c.status='queued' OR (c.status='paused' AND c.scheduled_at IS NOT NULL
   AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'))
    AND timing.planned_at BETWEEN a.planned_at-s.horizon AND a.planned_at+s.horizon
  ORDER BY a.email_md5,c.id,timing.planned_at,(m.permit_granted_at IS NOT NULL) DESC,(m.status='claimed') DESC,m.id
 ), projected AS MATERIALIZED (
  SELECT p.*,
   CASE
    WHEN _cap_hours=0 OR other_at<=draft_at-s.cap OR other_at>=draft_at+s.cap THEN NULL
    WHEN other_at<draft_at OR (other_at=draft_at AND (permitted OR claimed)) THEN 'draft'
    WHEN other_at>draft_at THEN 'other'
    WHEN server_id=_server THEN CASE WHEN _priority>send_priority THEN 'other' ELSE 'draft' END
    ELSE 'uncertain'
   END AS delayed
  FROM pairs p CROSS JOIN settings s
 ), per_campaign AS (
  SELECT id,name,scheduled_at,send_priority,status,
   count(*) AS overlap,
   count(*) FILTER (WHERE delayed='draft') AS draft_delayed,
   count(*) FILTER (WHERE delayed='other') AS other_delayed,
   count(*) FILTER (WHERE delayed='uncertain') AS uncertain
  FROM projected GROUP BY id,name,scheduled_at,send_priority,status
 )
 SELECT (SELECT count(DISTINCT email_md5) FROM projected),
        (SELECT count(DISTINCT email_md5) FROM projected WHERE delayed IN ('draft','uncertain')),
        coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.scheduled_at NULLS FIRST,p.id) FROM per_campaign p),'[]'::jsonb)
$$;

REVOKE ALL ON FUNCTION public.forecast_campaign_conflicts(jsonb,uuid,smallint,timestamptz,integer,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.forecast_campaign_conflicts(jsonb,uuid,smallint,timestamptz,integer,integer,integer) TO service_role;

-- Source: 0061_campaign_version_history.sql

ALTER TABLE public.campaigns ADD COLUMN history_digest_source text;

CREATE TABLE public.campaign_versions (
 campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
 version integer NOT NULL CHECK (version>0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 source text NOT NULL CHECK (source IN ('existing','created','edited','sponsor')),
 snapshot jsonb NOT NULL,
 PRIMARY KEY (campaign_id,version)
);
ALTER TABLE public.campaign_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_versions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.campaign_versions TO service_role;

CREATE FUNCTION public.campaign_version_snapshot(_campaign public.campaigns)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT jsonb_build_object(
  'name',_campaign.name,'subject',_campaign.subject,'fromName',_campaign.from_name,
  'fromEmail',_campaign.from_email,'replyTo',_campaign.reply_to,'html',_campaign.html,'ampHtml',_campaign.amp_html,
  'weeklyDigest',_campaign.weekly_digest,'digestSource',_campaign.history_digest_source,
  'sponsorId',_campaign.sponsor_offer_id,'sponsorName',o.name,'sponsorUrl',o.tracking_url,'topic',_campaign.topic,
  'scheduledAt',_campaign.scheduled_at,'listId',_campaign.list_id,'listName',l.name,
  'servers',coalesce((
    SELECT jsonb_agg(jsonb_build_object('id',s.id,'label',s.label) ORDER BY s.label,s.id)
    FROM public.managed_servers s WHERE s.id=ANY(_campaign.server_ids)
  ),'[]'::jsonb),'poolId',_campaign.vmta_pool_id,'poolName',p.name,
  'priority',_campaign.send_priority,'windowStart',_campaign.send_window_start,'windowEnd',_campaign.send_window_end,
  'variants',_campaign.ab_variants
 )
 FROM (SELECT 1) singleton
 LEFT JOIN public.sponsor_offers o ON o.id=_campaign.sponsor_offer_id
 LEFT JOIN public.contact_lists l ON l.id=_campaign.list_id
 LEFT JOIN public.vmta_pools p ON p.id=_campaign.vmta_pool_id
$$;

-- Existing campaigns have one baseline, timestamped when the history is enabled.
INSERT INTO public.campaign_versions(campaign_id,version,source,snapshot)
 SELECT c.id,1,'existing',public.campaign_version_snapshot(c)
 FROM public.campaigns c WHERE c.list_id IS NOT NULL AND c.placement_probe_of IS NULL AND NOT c.purchase_thank_you;

CREATE FUNCTION public.archive_campaign_version(_campaign public.campaigns,_source text)
RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE
 previous public.campaign_versions;
 current_snapshot jsonb;
BEGIN
 IF _campaign.placement_probe_of IS NOT NULL OR _campaign.purchase_thank_you THEN RETURN; END IF;
 -- The campaign row is locked by the caller, including sponsor edits.
 SELECT * INTO previous FROM public.campaign_versions v WHERE v.campaign_id=_campaign.id ORDER BY v.version DESC LIMIT 1;
 IF _campaign.list_id IS NULL AND previous.version IS NULL THEN RETURN; END IF;
 current_snapshot := public.campaign_version_snapshot(_campaign);
 IF current_snapshot IS NOT DISTINCT FROM previous.snapshot THEN RETURN; END IF;
 INSERT INTO public.campaign_versions(campaign_id,version,source,snapshot)
 VALUES (_campaign.id,coalesce(previous.version,0)+1,_source,current_snapshot);
END;
$$;

CREATE FUNCTION public.archive_campaign_row()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.archive_campaign_version(NEW,CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'edited' END);
 RETURN NULL;
END;
$$;

CREATE TRIGGER archive_campaign_row AFTER INSERT OR UPDATE OF
 name,subject,from_name,from_email,reply_to,html,amp_html,weekly_digest,history_digest_source,
 sponsor_offer_id,topic,scheduled_at,list_id,server_ids,vmta_pool_id,send_priority,send_window_start,send_window_end,ab_variants
 ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.archive_campaign_row();

CREATE FUNCTION public.archive_campaign_sponsor_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.campaigns;
BEGIN
 FOR c IN SELECT * FROM public.campaigns
  WHERE sponsor_offer_id=NEW.id AND status IN ('queued','paused') AND list_id IS NOT NULL
  ORDER BY id FOR NO KEY UPDATE
 LOOP
  PERFORM public.archive_campaign_version(c,'sponsor');
 END LOOP;
 RETURN NULL;
END;
$$;
CREATE TRIGGER version_campaign_sponsor_link AFTER UPDATE OF tracking_url ON public.sponsor_offers
 FOR EACH ROW WHEN (OLD.tracking_url IS DISTINCT FROM NEW.tracking_url) EXECUTE FUNCTION public.archive_campaign_sponsor_link();

REVOKE ALL ON FUNCTION public.campaign_version_snapshot(public.campaigns),
 public.archive_campaign_version(public.campaigns,text),public.archive_campaign_row(),public.archive_campaign_sponsor_link()
 FROM PUBLIC,anon,authenticated,service_role;

GRANT ALL ON public.campaign_versions TO service_role;

-- Source: 0062_campaign_send_deadline.sql

ALTER TABLE public.campaigns ADD COLUMN send_expires_at timestamptz,
 ADD CONSTRAINT campaign_deadline_after_start CHECK (send_expires_at IS NULL OR scheduled_at IS NULL OR send_expires_at>scheduled_at);
ALTER TABLE public.campaign_messages ADD COLUMN expired_at timestamptz;
ALTER TABLE public.campaign_messages DROP CONSTRAINT campaign_messages_status_check;
ALTER TABLE public.campaign_messages ADD CONSTRAINT campaign_messages_status_check
 CHECK (status IN ('queued','claimed','sent','failed','skipped','expired'));
CREATE INDEX campaign_deadlines_due ON public.campaigns(send_expires_at,id)
 WHERE send_expires_at IS NOT NULL AND status IN ('queued','paused');

CREATE FUNCTION public.close_expired_campaign(_campaign uuid)
RETURNS void LANGUAGE sql SET search_path=public AS $$
 UPDATE public.campaigns c SET status='done',auto_pause_reason=NULL
 WHERE c.id=_campaign AND c.status IN ('queued','paused') AND NOT EXISTS (
  SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
   AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
 )
$$;

CREATE FUNCTION public.expire_campaign_messages(_server uuid DEFAULT NULL,_campaign uuid DEFAULT NULL,_limit integer DEFAULT 5000)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 target record;
 changed integer;
 total integer := 0;
 batch_size integer := greatest(1,least(coalesce(_limit,5000),5000));
 cutoff timestamptz := clock_timestamp();
BEGIN
 FOR target IN
  SELECT c.id,c.send_expires_at FROM public.campaigns c
  WHERE c.send_expires_at<=cutoff AND c.status IN ('queued','paused')
   AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
   AND (_campaign IS NULL OR c.id=_campaign)
   AND (_server IS NULL OR _server=ANY(c.server_ids))
   AND (EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','claimed')
     AND (_server IS NULL OR m.server_id=_server) AND m.permit_granted_at IS NULL
     AND m.sent_at IS NULL AND m.injection_uncertain_at IS NULL AND m.delivery_state='pending'
   ) OR NOT EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id
     AND (m.status IN ('queued','claimed') OR m.injection_uncertain_at IS NOT NULL)
   ))
  ORDER BY c.send_expires_at,c.id LIMIT batch_size FOR NO KEY UPDATE OF c SKIP LOCKED
 LOOP
  UPDATE public.campaign_messages m SET status='expired',expired_at=target.send_expires_at,
   error='Date limite de campagne atteinte'
  WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.campaign_id=target.id AND cm.status IN ('queued','claimed')
    AND (_server IS NULL OR cm.server_id=_server) AND cm.permit_granted_at IS NULL
    AND cm.sent_at IS NULL AND cm.injection_uncertain_at IS NULL AND cm.delivery_state='pending'
   ORDER BY cm.id LIMIT batch_size-total FOR UPDATE OF cm SKIP LOCKED
  );
  GET DIAGNOSTICS changed=ROW_COUNT;
  total := total+changed;
  PERFORM public.close_expired_campaign(target.id);
  EXIT WHEN total>=batch_size;
 END LOOP;
 RETURN total;
END;
$$;

ALTER FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages) RENAME TO campaign_job_ready_before_deadline;
CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql SET search_path=public AS $$
 SELECT (_campaign.send_expires_at IS NULL OR (_campaign.send_expires_at>clock_timestamp() AND EXISTS (
  SELECT 1 FROM public.server_agents a WHERE a.server_id=_message.server_id AND a.metrics->>'preferencePermit'='true'
 )))
  AND public.campaign_job_ready_before_deadline(_campaign,_message)
$$;

-- Expired, unpermitted claims are handled by the deadline sweep instead of the receipt timeout.
CREATE OR REPLACE FUNCTION public.claim_campaign_messages_before_probe_cleanup(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 budget integer;
 claimed integer;
 remaining integer := greatest(0,least(_limit,500));
 reserved timestamptz;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 PERFORM public.advance_campaign_waves(_server);
 UPDATE public.campaign_messages m SET
   status=CASE WHEN m.delivery_state='pending' THEN 'failed' ELSE 'sent' END,
   sent_at=CASE WHEN m.delivery_state='pending' THEN m.sent_at ELSE coalesce(m.sent_at,m.permit_granted_at,m.claimed_at) END,
   injection_uncertain_at=CASE WHEN m.delivery_state='pending' THEN now() END,
   error=CASE WHEN m.delivery_state='pending' THEN 'Injection KumoMTA à vérifier' END
 WHERE m.id IN (
   SELECT cm.id FROM public.campaign_messages cm
   WHERE cm.server_id=_server AND cm.status='claimed' AND cm.claimed_at<now()-interval '15 minutes'
   AND NOT (cm.permit_granted_at IS NULL AND cm.sent_at IS NULL AND cm.injection_uncertain_at IS NULL
    AND cm.delivery_state='pending' AND EXISTS (SELECT 1 FROM public.campaigns c
     WHERE c.id=cm.campaign_id AND c.send_expires_at<=clock_timestamp()
      AND c.status IN ('queued','paused') AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'))
   ORDER BY cm.claimed_at,cm.id LIMIT 500 FOR UPDATE OF cm SKIP LOCKED
 );
 PERFORM public.discard_suppressed_campaign_messages(_server,NULL);
 reserved := clock_timestamp();
 SELECT per_minute INTO budget FROM public.server_campaign_capacity WHERE server_id=_server;
 IF budget IS NOT NULL THEN
   SELECT greatest(0,least(remaining,budget-coalesce(sum(r.messages),0)))::integer INTO remaining
    FROM public.campaign_claim_reservations r WHERE r.server_id=_server AND r.reserved_at>reserved-interval '1 minute';
 END IF;
 DELETE FROM public.campaign_claim_reservations r WHERE r.server_id=_server AND r.reserved_at<=reserved-interval '2 minutes';

 RETURN QUERY UPDATE public.campaign_messages SET status='claimed',claimed_at=reserved
 WHERE id IN (
   SELECT cm.id FROM public.campaign_messages cm JOIN public.campaigns c ON c.id=cm.campaign_id
   WHERE cm.server_id=_server AND cm.status='queued' AND public.campaign_job_ready(c,cm)
   ORDER BY c.send_priority DESC,cm.created_at,cm.id LIMIT remaining FOR UPDATE OF c,cm SKIP LOCKED
 ) RETURNING *;
 GET DIAGNOSTICS claimed=ROW_COUNT;
 IF claimed>0 THEN
   INSERT INTO public.campaign_claim_reservations(server_id,reserved_at,messages) VALUES (_server,reserved,claimed);
 END IF;
END;
$$;

ALTER FUNCTION public.claim_campaign_messages(uuid,integer) RENAME TO claim_campaign_messages_before_deadline;
REVOKE ALL ON FUNCTION public.claim_campaign_messages_before_deadline(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(_server::text,56056));
 PERFORM public.expire_campaign_messages(_server,NULL,1000);
 RETURN QUERY SELECT * FROM public.claim_campaign_messages_before_deadline(_server,_limit);
END;
$$;

-- Serialize with approval, receipt reconciliation and other permits, then check the actual grant time.
CREATE OR REPLACE FUNCTION public.agent_may_inject_approved(_server uuid,_id uuid,_revision uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 job public.campaign_messages;
 campaign public.campaigns;
 allowed boolean;
BEGIN
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(md5(lower(btrim(job.email))),29029));
 SELECT * INTO campaign FROM public.campaigns WHERE id=job.campaign_id FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed' AND campaign_id=campaign.id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;

 IF campaign.send_expires_at IS NOT NULL AND campaign.send_expires_at<=clock_timestamp() THEN
  allowed := false;
 ELSE
  IF campaign.approval_required THEN
   IF job.permit_granted_at IS NOT NULL OR _revision IS DISTINCT FROM job.claimed_revision THEN RETURN false; END IF;
   IF _revision IS NULL OR _revision IS DISTINCT FROM campaign.review_revision OR _revision IS DISTINCT FROM campaign.approved_revision
    OR NOT coalesce(_server=ANY(campaign.server_ids),false) THEN
    UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,claimed_revision=NULL WHERE id=_id;
    RETURN false;
   END IF;
  END IF;
  allowed := public.agent_may_inject_before_approval(_server,_id);
  IF NOT allowed OR campaign.send_expires_at IS NULL OR campaign.send_expires_at>clock_timestamp() THEN RETURN allowed; END IF;
 END IF;

 IF campaign.status IN ('queued','paused') AND job.permit_granted_at IS NULL
  AND job.sent_at IS NULL AND job.injection_uncertain_at IS NULL AND job.delivery_state='pending' THEN
  UPDATE public.campaign_messages SET status='expired',expired_at=campaign.send_expires_at,
   error='Date limite de campagne atteinte',permit_granted_at=NULL
  WHERE id=_id AND status='claimed';
  IF FOUND THEN PERFORM public.close_expired_campaign(campaign.id); END IF;
 END IF;
 RETURN false;
END;
$$;

ALTER FUNCTION public.campaign_retry_recipient_ok(public.campaigns,public.campaign_messages) RENAME TO campaign_retry_recipient_ok_before_deadline;
CREATE FUNCTION public.campaign_retry_recipient_ok(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql SET search_path=public AS $$
 SELECT (_campaign.send_expires_at IS NULL OR _campaign.send_expires_at>clock_timestamp())
  AND public.campaign_retry_recipient_ok_before_deadline(_campaign,_message)
$$;

CREATE FUNCTION public.read_campaign_deadline(_campaign uuid)
RETURNS TABLE(send_expires_at timestamptz,deadline_reached boolean,expired bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 target public.campaigns;
 reached boolean;
BEGIN
 SELECT * INTO target FROM public.campaigns c WHERE c.id=_campaign AND c.send_expires_at IS NOT NULL;
 IF NOT FOUND THEN RETURN; END IF;
 reached := target.send_expires_at<=clock_timestamp();
 IF reached THEN PERFORM public.expire_campaign_messages(NULL,_campaign,1000); END IF;
 RETURN QUERY SELECT target.send_expires_at,reached,count(*)
  FROM public.campaign_messages m WHERE m.campaign_id=_campaign AND (
   m.status='expired' OR (reached AND target.status IN ('queued','paused')
    AND target.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
    AND m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL AND m.sent_at IS NULL
    AND m.injection_uncertain_at IS NULL AND m.delivery_state='pending')
  );
END;
$$;

CREATE FUNCTION public.track_scheduled_deadline()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.review_revision := gen_random_uuid();
 IF NOT ('deadline'=ANY(NEW.approval_changes)) THEN NEW.approval_changes := array_append(NEW.approval_changes,'deadline'); END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER scheduled_deadline_change BEFORE UPDATE OF send_expires_at ON public.campaigns
 FOR EACH ROW WHEN (OLD.approval_required AND OLD.send_expires_at IS DISTINCT FROM NEW.send_expires_at)
 EXECUTE FUNCTION public.track_scheduled_deadline();

ALTER FUNCTION public.campaign_version_snapshot(public.campaigns) RENAME TO campaign_version_snapshot_before_deadline;
CREATE FUNCTION public.campaign_version_snapshot(_campaign public.campaigns)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT public.campaign_version_snapshot_before_deadline(_campaign)
  || CASE WHEN _campaign.send_expires_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('sendExpiresAt',_campaign.send_expires_at) END
$$;
CREATE TRIGGER archive_campaign_deadline AFTER UPDATE OF send_expires_at ON public.campaigns
 FOR EACH ROW WHEN (OLD.send_expires_at IS DISTINCT FROM NEW.send_expires_at) EXECUTE FUNCTION public.archive_campaign_row();

REVOKE ALL ON FUNCTION public.close_expired_campaign(uuid),public.campaign_job_ready(public.campaigns,public.campaign_messages),
 public.campaign_retry_recipient_ok(public.campaigns,public.campaign_messages),public.track_scheduled_deadline(),
 public.campaign_version_snapshot(public.campaigns) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.expire_campaign_messages(uuid,uuid,integer),public.claim_campaign_messages(uuid,integer),
 public.read_campaign_deadline(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_campaign_messages(uuid,uuid,integer),public.claim_campaign_messages(uuid,integer),
 public.read_campaign_deadline(uuid) TO service_role;

DROP FUNCTION public.forecast_campaign_conflicts(jsonb,uuid,smallint,timestamptz,integer,integer,integer);
CREATE FUNCTION public.forecast_campaign_conflicts(
 _recipients jsonb, _server uuid, _priority smallint, _as_of timestamptz, _cap_hours integer,
 _window_start integer, _window_end integer, _draft_deadline timestamptz DEFAULT NULL
)
RETURNS TABLE(overlap bigint, draft_at_risk bigint, campaigns jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH settings AS (
  SELECT make_interval(hours=>greatest(_cap_hours,24)) AS horizon,
         make_interval(hours=>_cap_hours) AS cap,
         jsonb_populate_record(NULL::public.campaigns,
          jsonb_build_object('send_window_start',_window_start,'send_window_end',_window_end)) AS draft
 ), audience AS MATERIALIZED (
  SELECT r.email_md5,
    min(coalesce(public.campaign_quiet_next(s.draft,r.zone,r.planned_at),r.planned_at)) AS planned_at
  FROM jsonb_to_recordset(_recipients) AS r(email_md5 text,planned_at timestamptz,zone text)
  CROSS JOIN settings s
  WHERE r.email_md5 ~ '^[a-f0-9]{32}$' AND r.planned_at >= _as_of
  GROUP BY r.email_md5
 ), pairs AS (
  SELECT DISTINCT ON (a.email_md5,c.id)
    a.email_md5,c.id,c.name,c.scheduled_at,c.send_priority,c.status,
    a.planned_at AS draft_at, timing.planned_at AS other_at,
    m.server_id,m.status='claimed' AS claimed,m.permit_granted_at IS NOT NULL AS permitted
  FROM audience a
  JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=a.email_md5 AND m.status IN ('queued','claimed')
  JOIN public.campaigns c ON c.id=m.campaign_id
  JOIN public.contact_lists l ON l.id=c.list_id AND l.quarantined_at IS NULL
  CROSS JOIN settings s
  CROSS JOIN LATERAL (SELECT greatest(_as_of,c.scheduled_at,m.available_at) AS earliest) base
  CROSS JOIN LATERAL (
   SELECT coalesce(m.permit_granted_at,public.campaign_quiet_next(c,m.send_time_zone,base.earliest),base.earliest) AS planned_at
  ) timing
  WHERE (c.status='queued' OR (c.status='paused' AND c.scheduled_at IS NOT NULL
   AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'))
    AND (_draft_deadline IS NULL OR a.planned_at<_draft_deadline)
    AND (c.send_expires_at IS NULL OR m.permit_granted_at IS NOT NULL OR timing.planned_at<c.send_expires_at)
    AND timing.planned_at BETWEEN a.planned_at-s.horizon AND a.planned_at+s.horizon
  ORDER BY a.email_md5,c.id,timing.planned_at,(m.permit_granted_at IS NOT NULL) DESC,(m.status='claimed') DESC,m.id
 ), projected AS MATERIALIZED (
  SELECT p.*,
   CASE
    WHEN _cap_hours=0 OR other_at<=draft_at-s.cap OR other_at>=draft_at+s.cap THEN NULL
    WHEN other_at<draft_at OR (other_at=draft_at AND (permitted OR claimed)) THEN 'draft'
    WHEN other_at>draft_at THEN 'other'
    WHEN server_id=_server THEN CASE WHEN _priority>send_priority THEN 'other' ELSE 'draft' END
    ELSE 'uncertain'
   END AS delayed
  FROM pairs p CROSS JOIN settings s
 ), per_campaign AS (
  SELECT id,name,scheduled_at,send_priority,status,
   count(*) AS overlap,
   count(*) FILTER (WHERE delayed='draft') AS draft_delayed,
   count(*) FILTER (WHERE delayed='other') AS other_delayed,
   count(*) FILTER (WHERE delayed='uncertain') AS uncertain
  FROM projected GROUP BY id,name,scheduled_at,send_priority,status
 )
 SELECT (SELECT count(DISTINCT email_md5) FROM projected),
        (SELECT count(DISTINCT email_md5) FROM projected WHERE delayed IN ('draft','uncertain')),
        coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.scheduled_at NULLS FIRST,p.id) FROM per_campaign p),'[]'::jsonb)
$$;

REVOKE ALL ON FUNCTION public.forecast_campaign_conflicts(jsonb,uuid,smallint,timestamptz,integer,integer,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.forecast_campaign_conflicts(jsonb,uuid,smallint,timestamptz,integer,integer,integer,timestamptz) TO service_role;

-- Source: 0063_campaign_duplicate_review.sql

CREATE INDEX campaign_duplicate_body ON public.campaigns (md5(replace(html,chr(13)||chr(10),chr(10))))
 WHERE list_id IS NOT NULL;
CREATE INDEX campaign_duplicate_offer ON public.campaigns (sponsor_offer_id) WHERE list_id IS NOT NULL AND sponsor_offer_id IS NOT NULL;

CREATE TABLE public.campaign_duplicate_leases (
 key text PRIMARY KEY,
 token uuid NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE INDEX campaign_duplicate_lease_token ON public.campaign_duplicate_leases(token);
ALTER TABLE public.campaign_duplicate_leases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_duplicate_leases FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.lease_campaign_duplicate_review(_body text,_offer uuid,_token uuid,_renew boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 keys text[] := ARRAY['body:'||_body] || CASE WHEN _offer IS NULL THEN '{}'::text[] ELSE ARRAY['offer:'||_offer::text] END;
 lease_key text;
 checked_at timestamptz;
BEGIN
 IF _body IS NULL OR _body !~ '^[a-f0-9]{32}$' OR _token IS NULL THEN RETURN false; END IF;
 FOR lease_key IN SELECT k FROM unnest(keys) k ORDER BY k LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(lease_key,63063));
 END LOOP;
 checked_at := clock_timestamp();
 IF EXISTS (SELECT 1 FROM public.campaign_duplicate_leases l WHERE l.key=ANY(keys) AND l.expires_at>checked_at AND l.token<>_token) THEN
  RETURN false;
 END IF;
 IF _renew AND (SELECT count(*) FROM public.campaign_duplicate_leases l
  WHERE l.key=ANY(keys) AND l.token=_token AND l.expires_at>checked_at)<>cardinality(keys) THEN
  RETURN false;
 END IF;
 INSERT INTO public.campaign_duplicate_leases(key,token,expires_at)
 SELECT k,_token,checked_at+interval '5 minutes' FROM unnest(keys) k
 ON CONFLICT (key) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at;
 RETURN true;
END;
$$;

CREATE FUNCTION public.release_campaign_duplicate_review(_token uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 DELETE FROM public.campaign_duplicate_leases WHERE token=_token
$$;

CREATE FUNCTION public.find_campaign_duplicates(_body text,_offer uuid,_recipients text[],_as_of timestamptz)
RETURNS TABLE(overlap bigint,matches jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH candidates AS MATERIALIZED (
  SELECT c.id,c.name,c.status,c.created_at,c.scheduled_at,c.send_expires_at,c.auto_pause_reason,
   md5(replace(c.html,chr(13)||chr(10),chr(10)))=_body AS same_body,
   coalesce(c.sponsor_offer_id=_offer,false) AS same_offer
  FROM public.campaigns c
  WHERE c.list_id IS NOT NULL AND c.placement_probe_of IS NULL AND NOT c.purchase_thank_you
   AND (md5(replace(c.html,chr(13)||chr(10),chr(10)))=_body OR c.sponsor_offer_id=_offer)
 ), common AS MATERIALIZED (
  SELECT c.id,r.email_md5
  FROM unnest(_recipients) AS r(email_md5)
  JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=r.email_md5
  JOIN candidates c ON c.id=m.campaign_id
  WHERE c.status IN ('queued','paused') AND m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL
   AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
   AND (c.send_expires_at IS NULL OR greatest(_as_of,c.scheduled_at,m.available_at)<c.send_expires_at)
  UNION
  SELECT c.id,r.email_md5
  FROM unnest(_recipients) AS r(email_md5)
  JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=r.email_md5
  JOIN candidates c ON c.id=m.campaign_id
  WHERE (m.sent_at IS NOT NULL OR m.permit_granted_at IS NOT NULL)
   AND greatest(m.sent_at,m.permit_granted_at)>=_as_of-interval '30 days'
   AND (m.status='sent' OR m.status='claimed' OR m.injection_uncertain_at IS NOT NULL)
 ), groups AS (
  SELECT c.id,c.name,c.status,c.created_at,c.scheduled_at,c.same_body,c.same_offer,
   count(*) AS overlap,md5(string_agg(d.email_md5,'' ORDER BY d.email_md5)) AS proof
  FROM common d JOIN candidates c ON c.id=d.id
  GROUP BY c.id,c.name,c.status,c.created_at,c.scheduled_at,c.same_body,c.same_offer
 )
 SELECT (SELECT count(DISTINCT email_md5) FROM common),
        coalesce((SELECT jsonb_agg(to_jsonb(g) ORDER BY g.id) FROM groups g),'[]'::jsonb)
$$;

REVOKE ALL ON FUNCTION public.lease_campaign_duplicate_review(text,uuid,uuid,boolean),
 public.release_campaign_duplicate_review(uuid),public.find_campaign_duplicates(text,uuid,text[],timestamptz)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.lease_campaign_duplicate_review(text,uuid,uuid,boolean),
 public.release_campaign_duplicate_review(uuid),public.find_campaign_duplicates(text,uuid,text[],timestamptz) TO service_role;

GRANT ALL ON public.campaign_duplicate_leases TO service_role;

-- Source: 0064_campaign_delivery_reconciliation.sql

CREATE FUNCTION public.read_campaign_delivery_reconciliation(_campaign uuid)
RETURNS TABLE(planned integer,tracked bigint,excluded_before integer,retries bigint,observed_at timestamptz,outcomes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH RECURSIVE target AS (
  SELECT c.id,c.total,c.suppressed,c.status,c.auto_pause_reason,c.send_expires_at
  FROM public.campaigns c WHERE c.id=_campaign
 ), retry_path(root,id,depth) AS (
  SELECT p.id,m.id,1
  FROM public.campaign_messages m JOIN target c ON c.id=m.campaign_id
  JOIN public.campaign_messages p ON p.id=m.retry_of AND p.campaign_id=c.id AND p.retry_of IS NULL
  UNION ALL
  SELECT path.root,m.id,path.depth+1
  FROM retry_path path JOIN public.campaign_messages m ON m.retry_of=path.id AND m.campaign_id=_campaign
 ), classified AS (
  SELECT m.id,coalesce(path.root,m.id) AS root,coalesce(path.depth,0) AS depth,
   CASE
    WHEN m.delivery_state='delivered' OR (m.delivery_state IN ('bounced','complained') AND EXISTS (
     SELECT 1 FROM public.delivery_events e WHERE e.message_id=m.id AND e.campaign_id=c.id AND e.event_type='delivered'
    )) THEN 'accepted'
    WHEN m.delivery_state='bounced' THEN 'smtp_bounced'
    WHEN m.delivery_state='complained' THEN 'complaint_unconfirmed'
    WHEN m.delivery_state='deferred' THEN 'smtp_deferred'
    WHEN m.status='sent' OR m.sent_at IS NOT NULL THEN 'smtp_pending'
    WHEN m.injection_uncertain_at IS NOT NULL OR m.error IN (
     'Injection KumoMTA non confirmée','Injection KumoMTA à vérifier','Envoi hebdomadaire déjà autorisé, résultat non confirmé'
    ) THEN 'injection_uncertain'
    WHEN m.status='claimed' AND m.permit_granted_at IS NOT NULL THEN 'injection_pending'
    WHEN m.status='expired' OR (
     c.send_expires_at<=statement_timestamp() AND c.status IN ('queued','paused')
     AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
     AND m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL
    ) THEN 'expired'
    WHEN m.status IN ('queued','claimed') THEN CASE WHEN c.status='cancelled' THEN 'cancelled' ELSE 'queued' END
    WHEN m.error='Destinataire supprimé avant injection' THEN 'suppressed'
    WHEN m.error IN (
     'Envois en pause a la demande du destinataire','Format non choisi dans les preferences',
     'Thème non choisi dans les préférences','Cadence de protection du destinataire',
     'Marque exclue dans les préférences du destinataire'
    ) THEN 'preferences'
    WHEN m.error IN ('Relance arrêtée après achat de cette offre','Achat annulé avant injection') THEN 'sponsor'
    WHEN m.error='Boîte pleine, suspension temporaire des campagnes' THEN 'mailbox_hold'
    WHEN m.error IN ('Injection KumoMTA refusée','injection refusée') THEN 'injection_refused'
    WHEN m.status='skipped' THEN 'excluded'
    ELSE 'other'
   END AS bucket
  FROM target c JOIN public.campaign_messages m ON m.campaign_id=c.id
  LEFT JOIN retry_path path ON path.id=m.id
 ), original_outcomes AS (
  -- An observed receipt or SMTP result on an earlier attempt still applies to the original message.
  SELECT DISTINCT ON (root) root,bucket
  FROM classified
  ORDER BY root,CASE bucket
   WHEN 'accepted' THEN 7 WHEN 'smtp_bounced' THEN 6 WHEN 'complaint_unconfirmed' THEN 6
   WHEN 'smtp_deferred' THEN 5 WHEN 'smtp_pending' THEN 4
   WHEN 'injection_uncertain' THEN 3 WHEN 'injection_pending' THEN 2 ELSE 0 END DESC,depth DESC,id
 ), counts AS (
  SELECT bucket,count(*) AS volume FROM original_outcomes GROUP BY bucket
 )
 SELECT c.total,coalesce((SELECT sum(volume)::bigint FROM counts),0),c.suppressed,
  (SELECT count(*) FROM retry_path),statement_timestamp(),
  coalesce((SELECT jsonb_object_agg(bucket,volume) FROM counts),'{}'::jsonb)
 FROM target c
$$;

REVOKE ALL ON FUNCTION public.read_campaign_delivery_reconciliation(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_campaign_delivery_reconciliation(uuid) TO service_role;

-- Source: 0065_operations_incident_center.sql

CREATE TABLE public.operations_incidents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 signal_key text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('campaign_blocked','injection_uncertain','agent_offline')),
 title text NOT NULL,
 detail text NOT NULL,
 server_id uuid,
 affected_campaigns jsonb NOT NULL DEFAULT '[]',
 affected_messages bigint CHECK (affected_messages>=0),
 started_at timestamptz NOT NULL,
 last_observed_at timestamptz NOT NULL,
 signal_cleared_at timestamptz,
 assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 resolved_at timestamptz,
 resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 resolution_note text CHECK (char_length(resolution_note)<=500)
);
CREATE UNIQUE INDEX operations_incident_active_signal ON public.operations_incidents(signal_key) WHERE signal_cleared_at IS NULL;
CREATE INDEX operations_incident_by_status ON public.operations_incidents(resolved_at,started_at DESC,id);
CREATE INDEX operations_incident_by_assignee ON public.operations_incidents(assigned_to,resolved_at,started_at DESC,id);
ALTER TABLE public.operations_incidents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operations_incidents FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.operations_incidents TO service_role;

CREATE FUNCTION public.sync_operations_incidents()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 checked_at timestamptz;
BEGIN
 IF NOT pg_try_advisory_xact_lock(65065) THEN RETURN false; END IF;
 checked_at := clock_timestamp();
 WITH due_campaigns AS MATERIALIZED (
  SELECT c.id,c.name,c.server_ids,c.status,c.auto_pause_reason,c.approval_required,c.approved_revision,c.review_revision,c.created_at
  FROM public.campaigns c
  WHERE c.status IN ('queued','paused') AND (c.scheduled_at IS NULL OR c.scheduled_at<=checked_at)
   AND (c.send_expires_at IS NULL OR c.send_expires_at>checked_at)
   AND c.placement_probe_of IS NULL AND NOT c.purchase_thank_you
 ), blocked AS (
  SELECT 'campaign:'||c.id::text AS signal_key,'campaign_blocked' AS kind,c.name AS title,
   CASE WHEN c.auto_pause_reason IS NOT NULL THEN left(c.auto_pause_reason,300)
        ELSE 'La version programmée attend une validation.' END AS detail,
   NULL::uuid AS server_id,jsonb_build_array(jsonb_build_object('id',c.id,'name',c.name)) AS affected_campaigns,
   NULL::bigint AS affected_messages,checked_at AS started_at
  FROM due_campaigns c
  WHERE (
   (c.auto_pause_reason IS NOT NULL AND CASE c.auto_pause_reason
    WHEN 'Préparation des destinataires en cours' THEN c.created_at<=checked_at-interval '15 minutes'
    WHEN 'Contrôle des boîtes témoins en attente' THEN c.created_at<=checked_at-interval '10 minutes'
    ELSE true END)
   OR (c.status='queued' AND c.approval_required AND c.approved_revision IS DISTINCT FROM c.review_revision)
  ) AND (c.auto_pause_reason='Préparation des destinataires en cours'
   OR EXISTS (SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.status IN ('queued','claimed')))
 ), uncertain AS (
  SELECT 'injection:'||c.id::text,'injection_uncertain',c.name,'Des messages attendent une vérification de leur injection.',
   NULL::uuid,jsonb_build_array(jsonb_build_object('id',c.id,'name',c.name)),count(*),min(m.injection_uncertain_at)
  FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
  WHERE m.injection_uncertain_at IS NOT NULL AND c.placement_probe_of IS NULL
  GROUP BY c.id,c.name
 ), offline AS (
  SELECT 'agent:'||s.id::text,'agent_offline',s.label,
   CASE WHEN a.last_seen<=checked_at-interval '5 minutes' THEN 'Aucun signal de l’agent depuis au moins cinq minutes.'
        ELSE 'L’agent KumoMTA signale une erreur.' END,
   s.id,coalesce(affected.items,'[]'::jsonb),NULL::bigint,
   CASE WHEN a.last_seen<=checked_at-interval '5 minutes' THEN a.last_seen+interval '5 minutes' ELSE a.last_seen END
  FROM public.server_agents a JOIN public.managed_servers s ON s.id=a.server_id
  CROSS JOIN LATERAL (
   SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.name,c.id) AS items
   FROM due_campaigns c WHERE s.id=ANY(c.server_ids) AND (c.status='queued' OR c.auto_pause_reason IS NOT NULL) AND EXISTS (
    SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.server_id=s.id AND m.status IN ('queued','claimed')
   )
  ) affected
  WHERE s.status<>'absent' AND s.maintenance_since IS NULL AND a.last_seen IS NOT NULL
   AND (a.status='error' OR a.last_seen<=checked_at-interval '5 minutes')
 ), incoming AS MATERIALIZED (
  SELECT * FROM blocked UNION ALL SELECT * FROM uncertain UNION ALL SELECT * FROM offline
 ), observed AS (
  INSERT INTO public.operations_incidents AS i(signal_key,kind,title,detail,server_id,affected_campaigns,affected_messages,started_at,last_observed_at)
  SELECT n.signal_key,n.kind,n.title,n.detail,n.server_id,n.affected_campaigns,n.affected_messages,n.started_at,checked_at FROM incoming n
  ON CONFLICT (signal_key) WHERE signal_cleared_at IS NULL DO UPDATE SET
   title=excluded.title,detail=excluded.detail,affected_campaigns=excluded.affected_campaigns,
   affected_messages=excluded.affected_messages,started_at=least(i.started_at,excluded.started_at),
   last_observed_at=excluded.last_observed_at
  RETURNING i.id
 )
 UPDATE public.operations_incidents i SET signal_cleared_at=checked_at
 WHERE i.signal_cleared_at IS NULL AND NOT EXISTS (SELECT 1 FROM incoming n WHERE n.signal_key=i.signal_key);
 RETURN true;
END;
$$;

CREATE FUNCTION public.can_work_operations_incidents(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT public.has_role(_user,'superadmin') OR (public.has_role(_user,'worker') AND EXISTS (
  SELECT 1 FROM public.worker_tasks t WHERE t.user_id=_user AND t.status='active' AND '/dashboard/incidents'=ANY(t.allowed_paths)
 ))
$$;

CREATE FUNCTION public.operations_incident_assignees()
RETURNS TABLE(id uuid,label text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT u.id,coalesce(nullif(btrim(p.full_name),''),u.email,'Compte '||left(u.id::text,8))
 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
 WHERE public.can_work_operations_incidents(u.id) ORDER BY 2,1
$$;

CREATE FUNCTION public.manage_operations_incident(_id uuid,_actor uuid,_action text,_assignee uuid DEFAULT NULL,_note text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE is_admin boolean := public.has_role(_actor,'superadmin');
BEGIN
 IF _action='assign' THEN
  IF NOT is_admin OR (_assignee IS NOT NULL AND NOT public.can_work_operations_incidents(_assignee)) THEN RETURN false; END IF;
  UPDATE public.operations_incidents SET assigned_to=_assignee WHERE id=_id AND resolved_at IS NULL;
 ELSIF _action='resolve' THEN
  IF NOT public.can_work_operations_incidents(_actor) OR char_length(_note)>500 THEN RETURN false; END IF;
  UPDATE public.operations_incidents SET resolved_at=clock_timestamp(),resolved_by=_actor,resolution_note=nullif(btrim(_note),'')
  WHERE id=_id AND resolved_at IS NULL AND (is_admin OR assigned_to=_actor);
 ELSIF _action='reopen' THEN
  IF NOT is_admin THEN RETURN false; END IF;
  UPDATE public.operations_incidents SET resolved_at=NULL,resolved_by=NULL,resolution_note=NULL WHERE id=_id AND resolved_at IS NOT NULL;
 ELSE
  RETURN false;
 END IF;
 RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.can_work_operations_incidents(uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.sync_operations_incidents(),public.operations_incident_assignees(),
 public.manage_operations_incident(uuid,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_operations_incidents(),public.operations_incident_assignees(),
 public.manage_operations_incident(uuid,uuid,text,uuid,text) TO service_role;

GRANT ALL ON public.operations_incidents TO service_role;

-- Source: 0066_sender_domain_daily_quota.sql

CREATE TABLE public.sender_domain_quotas (
 domain text PRIMARY KEY,
 daily_limit integer NOT NULL CHECK (daily_limit BETWEEN 1 AND 100000000)
);
CREATE TABLE public.sender_domain_daily_usage (
 domain text NOT NULL,
 utc_day date NOT NULL,
 used bigint NOT NULL CHECK (used>0),
 PRIMARY KEY (domain,utc_day)
);
ALTER TABLE public.sender_domain_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sender_domain_daily_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sender_domain_quotas,public.sender_domain_daily_usage FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.campaign_sender_quota_domain(_campaign public.campaigns)
RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT CASE WHEN _campaign.placement_probe_of IS NULL AND (_campaign.list_id IS NOT NULL OR _campaign.purchase_thank_you
  OR EXISTS (SELECT 1 FROM public.campaign_versions v WHERE v.campaign_id=_campaign.id))
  THEN nullif(lower(btrim(split_part(_campaign.from_email,'@',2))),'') END
$$;

-- Include authorizations already recorded today so enabling a quota mid-day retains the observed usage.
LOCK TABLE public.campaign_messages IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO public.sender_domain_daily_usage(domain,utc_day,used)
 SELECT d.domain,today.utc_day,count(*)
 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
 CROSS JOIN LATERAL (SELECT public.campaign_sender_quota_domain(c) AS domain) d
 CROSS JOIN (SELECT (statement_timestamp() AT TIME ZONE 'UTC')::date AS utc_day) today
 WHERE d.domain IS NOT NULL
  AND coalesce(m.permit_granted_at,m.sent_at)>=(today.utc_day::timestamp AT TIME ZONE 'UTC')
  AND coalesce(m.permit_granted_at,m.sent_at)<((today.utc_day+1)::timestamp AT TIME ZONE 'UTC')
 GROUP BY d.domain,today.utc_day;

CREATE FUNCTION public.sender_domain_quota_available(_domain text,_day date)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT NOT EXISTS (
  SELECT 1 FROM public.sender_domain_quotas q JOIN public.sender_domain_daily_usage u
   ON u.domain=q.domain AND u.utc_day=_day
  WHERE q.domain=_domain AND u.used>=q.daily_limit
 )
$$;

CREATE FUNCTION public.set_sender_domain_quota(_domain text,_daily_limit integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE domain_name text := lower(btrim(_domain));
BEGIN
 IF domain_name IS NULL OR char_length(domain_name)>253
  OR domain_name !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?([.][a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$'
  OR (_daily_limit IS NOT NULL AND _daily_limit NOT BETWEEN 1 AND 100000000) THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(domain_name,66066));
 IF _daily_limit IS NULL THEN
  DELETE FROM public.sender_domain_quotas WHERE domain=domain_name;
 ELSE
  INSERT INTO public.sender_domain_quotas(domain,daily_limit) VALUES (domain_name,_daily_limit)
  ON CONFLICT (domain) DO UPDATE SET daily_limit=excluded.daily_limit;
 END IF;
 RETURN true;
END;
$$;

CREATE FUNCTION public.read_sender_domain_quota(_domain text)
RETURNS TABLE(domain text,daily_limit integer,used bigint,reset_at timestamptz,exhausted boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT d.domain,q.daily_limit,coalesce(u.used,0),((d.utc_day+1)::timestamp AT TIME ZONE 'UTC'),
  coalesce(u.used>=q.daily_limit,false)
 FROM (SELECT lower(btrim(_domain)) AS domain,(statement_timestamp() AT TIME ZONE 'UTC')::date AS utc_day) d
 LEFT JOIN public.sender_domain_quotas q ON q.domain=d.domain
 LEFT JOIN public.sender_domain_daily_usage u ON u.domain=d.domain AND u.utc_day=d.utc_day
 WHERE d.domain IS NOT NULL AND d.domain<>''
$$;

CREATE FUNCTION public.read_campaign_sender_domain_quota(_campaign uuid)
RETURNS TABLE(domain text,daily_limit integer,used bigint,reset_at timestamptz,exhausted boolean,waiting boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT q.*,q.exhausted AND c.status='queued' AND c.auto_pause_reason IS NULL
  AND (NOT c.approval_required OR c.approved_revision=c.review_revision)
  AND (c.scheduled_at IS NULL OR c.scheduled_at<=statement_timestamp())
  AND (c.send_expires_at IS NULL OR c.send_expires_at>statement_timestamp())
  AND EXISTS (SELECT 1 FROM public.campaign_messages m WHERE m.campaign_id=c.id AND m.status='queued'
   AND (m.available_at IS NULL OR m.available_at<=statement_timestamp()))
 FROM public.campaigns c
 CROSS JOIN LATERAL public.read_sender_domain_quota(public.campaign_sender_quota_domain(c)) q
 WHERE c.id=_campaign
$$;

ALTER FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages) RENAME TO campaign_job_ready_before_domain_quota;
CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql SET search_path=public AS $$
 SELECT public.campaign_job_ready_before_domain_quota(_campaign,_message)
 AND public.sender_domain_quota_available(public.campaign_sender_quota_domain(_campaign),(clock_timestamp() AT TIME ZONE 'UTC')::date)
 AND (NOT EXISTS (SELECT 1 FROM public.sender_domain_quotas q WHERE q.domain=public.campaign_sender_quota_domain(_campaign))
  OR EXISTS (SELECT 1 FROM public.server_agents a WHERE a.server_id=_message.server_id AND a.metrics->>'preferencePermit'='true'))
$$;

ALTER FUNCTION public.agent_may_inject_approved(uuid,uuid,uuid) RENAME TO agent_may_inject_before_domain_quota;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_domain_quota(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject_approved(_server uuid,_id uuid,_revision uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 job public.campaign_messages;
 campaign public.campaigns;
 domain_name text;
 checked_at timestamptz;
 utc_day date;
 quota_limit integer;
BEGIN
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed';
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(md5(lower(btrim(job.email))),29029));
 SELECT * INTO campaign FROM public.campaigns WHERE id=job.campaign_id FOR NO KEY UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO job FROM public.campaign_messages WHERE id=_id AND server_id=_server AND status='claimed' AND campaign_id=campaign.id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 domain_name := public.campaign_sender_quota_domain(campaign);
 IF domain_name IS NULL THEN RETURN public.agent_may_inject_before_domain_quota(_server,_id,_revision); END IF;
 -- A permit is counted once. An acknowledgement can still arrive after the agent loses its response.
 IF job.permit_granted_at IS NOT NULL THEN RETURN false; END IF;
 IF NOT public.agent_may_inject_before_domain_quota(_server,_id,_revision) THEN RETURN false; END IF;

 -- Hold the shared domain lock only while issuing the final permit and updating the daily counter.
 PERFORM pg_advisory_xact_lock(hashtextextended(domain_name,66066));
 checked_at := clock_timestamp();
 utc_day := (checked_at AT TIME ZONE 'UTC')::date;
 IF campaign.send_expires_at IS NOT NULL AND campaign.send_expires_at<=checked_at THEN
  UPDATE public.campaign_messages SET status='expired',expired_at=campaign.send_expires_at,
   error='Date limite de campagne atteinte',permit_granted_at=NULL WHERE id=_id;
  PERFORM public.close_expired_campaign(campaign.id);
  RETURN false;
 END IF;
 SELECT q.daily_limit INTO quota_limit FROM public.sender_domain_quotas q WHERE q.domain=domain_name;
 INSERT INTO public.sender_domain_daily_usage AS u(domain,utc_day,used) VALUES (domain_name,utc_day,1)
 ON CONFLICT ON CONSTRAINT sender_domain_daily_usage_pkey DO UPDATE SET used=u.used+1
 WHERE quota_limit IS NULL OR u.used<quota_limit;
 IF NOT FOUND THEN
  UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,claimed_revision=NULL,permit_granted_at=NULL WHERE id=_id;
  RETURN false;
 END IF;
 UPDATE public.campaign_messages SET permit_granted_at=checked_at WHERE id=_id;
 RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.campaign_sender_quota_domain(public.campaigns),public.sender_domain_quota_available(text,date),
 public.campaign_job_ready(public.campaigns,public.campaign_messages) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.set_sender_domain_quota(text,integer),public.read_sender_domain_quota(text),public.read_campaign_sender_domain_quota(uuid),
 public.agent_may_inject_approved(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_sender_domain_quota(text,integer),public.read_sender_domain_quota(text),public.read_campaign_sender_domain_quota(uuid),
 public.agent_may_inject_approved(uuid,uuid,uuid) TO service_role;

GRANT ALL ON public.sender_domain_quotas,public.sender_domain_daily_usage TO service_role;

-- Source: 0067_sender_domain_quota_forecast.sql

CREATE INDEX campaign_pending_from_domain ON public.campaigns (lower(btrim(split_part(from_email,'@',2))))
 WHERE status IN ('queued','paused') AND placement_probe_of IS NULL;

CREATE FUNCTION public.forecast_sender_domain_queue(_domain text,_as_of timestamptz,_through date)
RETURNS TABLE(daily_limit integer,used bigint,cohorts jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH quota AS (
  SELECT q.daily_limit,coalesce(u.used,0) AS used
  FROM public.sender_domain_quotas q LEFT JOIN public.sender_domain_daily_usage u
   ON u.domain=q.domain AND u.utc_day=(_as_of AT TIME ZONE 'UTC')::date
  WHERE q.domain=_domain
 ), pending AS (
  SELECT (slot.ready_at AT TIME ZONE 'UTC')::date AS day,
   ((c.send_expires_at-interval '1 microsecond') AT TIME ZONE 'UTC')::date AS last_day,
   count(*) AS volume
  FROM quota CROSS JOIN public.campaigns c
  JOIN public.campaign_messages m ON m.campaign_id=c.id AND m.status IN ('queued','claimed')
  CROSS JOIN LATERAL (SELECT greatest(_as_of,c.scheduled_at,m.available_at) AS earliest) timing
  CROSS JOIN LATERAL (SELECT coalesce(public.campaign_quiet_next(c,m.send_time_zone,timing.earliest),timing.earliest) AS ready_at) slot
  WHERE lower(btrim(split_part(c.from_email,'@',2)))=_domain
   AND c.status IN ('queued','paused') AND c.placement_probe_of IS NULL
   AND public.campaign_sender_quota_domain(c)=_domain
   AND (c.status='queued' OR c.auto_pause_reason IS NOT NULL)
   AND c.auto_pause_reason IS DISTINCT FROM 'Préparation des destinataires en cours'
   AND m.permit_granted_at IS NULL AND m.sent_at IS NULL AND m.injection_uncertain_at IS NULL
   AND m.delivery_state='pending'
   AND timing.earliest<((_through+1)::timestamp AT TIME ZONE 'UTC')
   AND slot.ready_at<((_through+1)::timestamp AT TIME ZONE 'UTC')
   AND (c.send_expires_at IS NULL OR slot.ready_at<c.send_expires_at)
   AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(m.email))))
  GROUP BY 1,2
 )
 SELECT q.daily_limit,q.used,coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.day,p.last_day NULLS LAST) FROM pending p),'[]'::jsonb)
 FROM quota q
$$;

CREATE FUNCTION public.forecast_sender_domain_draft_days(
 _slots jsonb,_window_start integer,_window_end integer,_deadline timestamptz
)
RETURNS TABLE(day date,eligible boolean,volume bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH draft AS (
  SELECT jsonb_populate_record(NULL::public.campaigns,
   jsonb_build_object('send_window_start',_window_start,'send_window_end',_window_end)) AS config
 )
 SELECT (slot.ready_at AT TIME ZONE 'UTC')::date,_deadline IS NULL OR slot.ready_at<_deadline,sum(r.volume)::bigint
 FROM jsonb_to_recordset(_slots) AS r(planned_at timestamptz,zone text,volume integer) CROSS JOIN draft d
 CROSS JOIN LATERAL (SELECT coalesce(public.campaign_quiet_next(d.config,r.zone,r.planned_at),r.planned_at) AS ready_at) slot
 WHERE r.planned_at IS NOT NULL AND r.volume>0 GROUP BY 1,2 ORDER BY 1,2
$$;

REVOKE ALL ON FUNCTION public.forecast_sender_domain_queue(text,timestamptz,date),
 public.forecast_sender_domain_draft_days(jsonb,integer,integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.forecast_sender_domain_queue(text,timestamptz,date),
 public.forecast_sender_domain_draft_days(jsonb,integer,integer,timestamptz) TO service_role;

-- Source: 0068_verified_sender_profiles.sql

CREATE TABLE public.sender_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 120),
 from_name text NOT NULL CHECK (char_length(from_name) BETWEEN 1 AND 120),
 from_email text NOT NULL,
 reply_to text,
 enabled boolean NOT NULL DEFAULT true,
 from_verified_at timestamptz,
 reply_verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.sender_profile_challenges (
 profile_id uuid NOT NULL REFERENCES public.sender_profiles(id) ON DELETE CASCADE,
 email text NOT NULL,
 code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
 delivery_code text NOT NULL CHECK (delivery_code ~ '^[0-9]{8}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 attempts_left integer NOT NULL CHECK (attempts_left BETWEEN 0 AND 5),
 campaign_id uuid NOT NULL UNIQUE REFERENCES public.campaigns(id) ON DELETE CASCADE,
 PRIMARY KEY (profile_id,email)
);
ALTER TABLE public.campaigns ADD COLUMN sender_profile_id uuid REFERENCES public.sender_profiles(id) ON DELETE SET NULL;
ALTER TABLE public.sender_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sender_profile_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sender_profiles,public.sender_profile_challenges FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.sender_profiles TO service_role;

CREATE FUNCTION public.sender_profile_binding_available(_email text,_server uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.sending_domains d
  JOIN public.server_domain_bindings b ON b.domain_id=d.id AND b.server_id=_server AND b.status='installed'
  JOIN public.managed_servers s ON s.id=b.server_id AND s.status<>'absent'
  JOIN public.server_agents a ON a.server_id=b.server_id
  WHERE d.domain=lower(split_part(_email,'@',2)) AND a.status='online'
   AND a.metrics->>'vmtaRouting'='true' AND a.vmta_config_hash IS NOT NULL AND a.applied_hash=a.vmta_config_hash
 )
$$;

CREATE FUNCTION public.sender_profile_usable(_profile uuid,_server uuid,_from_name text,_from_email text,_reply_to text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.sender_profiles p
  WHERE p.id=_profile AND p.enabled AND p.from_verified_at IS NOT NULL
   AND (p.reply_to IS NULL OR p.reply_verified_at IS NOT NULL)
   AND p.from_name=btrim(_from_name) AND p.from_email=lower(btrim(_from_email))
   AND p.reply_to IS NOT DISTINCT FROM nullif(lower(btrim(_reply_to)),'')
   AND public.sender_profile_binding_available(p.from_email,_server)
 )
$$;

CREATE FUNCTION public.check_campaign_sender_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.sender_profile_id IS NULL THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.sender_profiles p WHERE p.id=NEW.sender_profile_id FOR SHARE;
 IF NOT FOUND OR coalesce(cardinality(NEW.server_ids),0)=0 OR EXISTS (
  SELECT 1 FROM unnest(NEW.server_ids) sid
  WHERE NOT public.sender_profile_usable(NEW.sender_profile_id,sid,NEW.from_name,NEW.from_email,NEW.reply_to)
 ) THEN RAISE EXCEPTION 'Le profil expéditeur a changé ou son domaine est indisponible sur ce serveur.'; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER check_campaign_sender_profile BEFORE INSERT ON public.campaigns
 FOR EACH ROW WHEN (NEW.sender_profile_id IS NOT NULL) EXECUTE FUNCTION public.check_campaign_sender_profile();

CREATE FUNCTION public.invalidate_sender_profile_challenges()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.from_email IS DISTINCT FROM OLD.from_email THEN NEW.from_verified_at := NULL; END IF;
 IF NEW.reply_to IS DISTINCT FROM OLD.reply_to THEN NEW.reply_verified_at := NULL; END IF;
 IF NEW.reply_to=NEW.from_email THEN NEW.reply_verified_at := NEW.from_verified_at; END IF;
 UPDATE public.campaigns SET status='cancelled' WHERE id IN (
  SELECT c.campaign_id FROM public.sender_profile_challenges c WHERE c.profile_id=OLD.id
 ) AND status IN ('queued','paused');
 DELETE FROM public.sender_profile_challenges WHERE profile_id=OLD.id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER invalidate_sender_profile_challenges BEFORE UPDATE OF from_email,reply_to,enabled ON public.sender_profiles
 FOR EACH ROW WHEN (ROW(OLD.from_email,OLD.reply_to,OLD.enabled) IS DISTINCT FROM ROW(NEW.from_email,NEW.reply_to,NEW.enabled))
 EXECUTE FUNCTION public.invalidate_sender_profile_challenges();

CREATE FUNCTION public.issue_sender_profile_code(_profile uuid,_server uuid,_email text,_code text,_hash text,_actor uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 profile public.sender_profiles;
 previous public.sender_profile_challenges;
 issued timestamptz;
 deadline timestamptz;
 verification_campaign uuid;
BEGIN
 IF NOT public.has_role(_actor,'superadmin') OR _code IS NULL OR _code !~ '^[0-9]{8}$'
  OR _hash IS NULL OR _hash !~ '^[0-9a-f]{64}$' THEN RETURN 'unavailable'; END IF;
 SELECT * INTO profile FROM public.sender_profiles WHERE id=_profile AND enabled FOR UPDATE;
 IF NOT FOUND OR (_email IS DISTINCT FROM profile.from_email AND _email IS DISTINCT FROM profile.reply_to) OR _email IS NULL THEN
  RETURN 'unavailable';
 END IF;
 IF NOT public.sender_profile_binding_available(profile.from_email,_server) OR NOT EXISTS (
  SELECT 1 FROM public.server_agents a WHERE a.server_id=_server AND a.metrics->>'preferencePermit'='true'
 ) THEN RETURN 'binding'; END IF;
 IF EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(_email)) THEN RETURN 'suppressed'; END IF;
 SELECT * INTO previous FROM public.sender_profile_challenges WHERE profile_id=_profile AND email=_email;
 issued := clock_timestamp();
 IF previous.issued_at>issued-interval '1 minute' THEN RETURN 'throttled'; END IF;
 deadline := issued+interval '15 minutes';
 INSERT INTO public.campaigns(name,from_name,from_email,subject,html,status,server_ids,total,created_by,send_expires_at)
 VALUES ('Vérification du profil expéditeur','Email Direct',profile.from_email,'Votre code de vérification Email Direct',
  '<p>Vérification de votre profil expéditeur Email Direct.</p>',
  'queued',ARRAY[_server],1,_actor,deadline) RETURNING id INTO verification_campaign;
 IF NOT EXISTS (SELECT 1 FROM public.campaigns c WHERE c.id=verification_campaign AND public.campaign_can_claim(c,_server)) THEN
  DELETE FROM public.campaigns WHERE id=verification_campaign;
  RETURN 'binding';
 END IF;
 IF previous.campaign_id IS NOT NULL THEN
  UPDATE public.campaigns SET status='cancelled' WHERE id=previous.campaign_id AND status IN ('queued','paused');
 END IF;
 INSERT INTO public.campaign_messages(campaign_id,server_id,email) VALUES (verification_campaign,_server,_email);
 INSERT INTO public.sender_profile_challenges(profile_id,email,code_hash,delivery_code,issued_at,expires_at,attempts_left,campaign_id)
 VALUES (_profile,_email,_hash,_code,issued,deadline,5,verification_campaign)
 ON CONFLICT (profile_id,email) DO UPDATE SET code_hash=excluded.code_hash,delivery_code=excluded.delivery_code,issued_at=excluded.issued_at,
  expires_at=excluded.expires_at,attempts_left=5,campaign_id=excluded.campaign_id;
 RETURN 'queued';
END;
$$;

CREATE FUNCTION public.confirm_sender_profile_code(_profile uuid,_email text,_hash text,_actor uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
 profile public.sender_profiles;
 challenge public.sender_profile_challenges;
 confirmed timestamptz;
BEGIN
 IF NOT public.has_role(_actor,'superadmin') THEN RETURN 'unavailable'; END IF;
 SELECT * INTO profile FROM public.sender_profiles WHERE id=_profile AND enabled FOR UPDATE;
 IF NOT FOUND OR (_email IS DISTINCT FROM profile.from_email AND _email IS DISTINCT FROM profile.reply_to) OR _email IS NULL THEN
  RETURN 'unavailable';
 END IF;
 SELECT * INTO challenge FROM public.sender_profile_challenges WHERE profile_id=_profile AND email=_email FOR UPDATE;
 confirmed := clock_timestamp();
 IF NOT FOUND OR challenge.expires_at<=confirmed OR challenge.attempts_left=0 THEN RETURN 'expired'; END IF;
 IF challenge.code_hash IS DISTINCT FROM _hash THEN
  UPDATE public.sender_profile_challenges SET attempts_left=attempts_left-1 WHERE profile_id=_profile AND email=_email;
  RETURN 'invalid';
 END IF;
 UPDATE public.sender_profiles SET
  from_verified_at=CASE WHEN from_email=_email THEN confirmed ELSE from_verified_at END,
  reply_verified_at=CASE WHEN reply_to=_email THEN confirmed ELSE reply_verified_at END WHERE id=_profile;
 DELETE FROM public.sender_profile_challenges WHERE profile_id=_profile AND email=_email;
 UPDATE public.campaigns SET status='cancelled' WHERE id=challenge.campaign_id AND status IN ('queued','paused');
 RETURN 'verified';
END;
$$;

CREATE FUNCTION public.read_agent_sender_profile_codes(_server uuid,_ids uuid[])
RETURNS TABLE(message_id uuid,code text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT m.id,p.delivery_code FROM public.campaign_messages m
 JOIN public.sender_profile_challenges p ON p.campaign_id=m.campaign_id AND p.email=m.email
 JOIN public.campaigns c ON c.id=m.campaign_id AND c.status='queued'
 WHERE m.id=ANY(_ids) AND m.server_id=_server AND m.status='claimed' AND p.expires_at>now()
$$;

REVOKE ALL ON FUNCTION public.sender_profile_binding_available(text,uuid),public.check_campaign_sender_profile(),
 public.invalidate_sender_profile_challenges() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.sender_profile_usable(uuid,uuid,text,text,text),
 public.issue_sender_profile_code(uuid,uuid,text,text,text,uuid),public.confirm_sender_profile_code(uuid,text,text,uuid),
 public.read_agent_sender_profile_codes(uuid,uuid[])
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sender_profile_usable(uuid,uuid,text,text,text),
 public.issue_sender_profile_code(uuid,uuid,text,text,text,uuid),public.confirm_sender_profile_code(uuid,text,text,uuid),
 public.read_agent_sender_profile_codes(uuid,uuid[])
 TO service_role;

GRANT ALL ON public.sender_profiles,public.sender_profile_challenges TO service_role;

-- Source: 0069_sponsor_monitoring_and_reconciliation.sql

ALTER TABLE public.campaigns ADD COLUMN sponsor_monitor_tracking_url text;
CREATE FUNCTION public.snapshot_sponsor_monitor_url()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  SELECT o.tracking_url INTO NEW.sponsor_monitor_tracking_url FROM public.sponsor_offers o WHERE o.id=NEW.sponsor_offer_id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER snapshot_sponsor_monitor_url BEFORE INSERT ON public.campaigns
  FOR EACH ROW WHEN (NEW.sponsor_offer_id IS NOT NULL) EXECUTE FUNCTION public.snapshot_sponsor_monitor_url();

CREATE TABLE public.sponsor_link_monitor (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  checked_at timestamptz,
  next_check_at timestamptz NOT NULL DEFAULT '-infinity',
  lease_id uuid,
  active_until timestamptz NOT NULL,
  result jsonb,
  baseline jsonb NOT NULL DEFAULT '{}',
  alert_since timestamptz
);
CREATE INDEX sponsor_link_monitor_due ON public.sponsor_link_monitor(next_check_at,campaign_id);
CREATE INDEX sponsor_campaigns_for_monitor ON public.campaigns(id) WHERE sponsor_offer_id IS NOT NULL AND list_id IS NOT NULL;
CREATE INDEX sponsor_message_last_send ON public.campaign_messages(campaign_id,sent_at DESC) WHERE sent_at IS NOT NULL;
ALTER TABLE public.sponsor_link_monitor ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_link_monitor FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.sponsor_link_monitor TO service_role;

CREATE FUNCTION public.claim_sponsor_link_checks()
RETURNS TABLE(campaign_id uuid,lease_id uuid,html text,tracking_url text,offer_status text,baseline jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT pg_try_advisory_xact_lock(69001) THEN RETURN; END IF;
  INSERT INTO public.sponsor_link_monitor(campaign_id,active_until)
  SELECT c.id,latest.sent_at+interval '30 days'
  FROM public.campaigns c LEFT JOIN public.sponsor_link_monitor s ON s.campaign_id=c.id
  CROSS JOIN LATERAL (
    SELECT m.sent_at FROM public.campaign_messages m
    WHERE m.campaign_id=c.id AND m.sent_at>=now()-interval '30 days'
      AND (s.active_until IS NULL OR m.sent_at>s.active_until-interval '30 days')
    ORDER BY m.sent_at DESC LIMIT 1
  ) latest
  WHERE c.sponsor_offer_id IS NOT NULL AND c.list_id IS NOT NULL
  ORDER BY c.id LIMIT 100
  ON CONFLICT ON CONSTRAINT sponsor_link_monitor_pkey DO UPDATE SET active_until=excluded.active_until;

  RETURN QUERY
  WITH leased AS (
    UPDATE public.sponsor_link_monitor s SET lease_id=gen_random_uuid(),next_check_at=now()+interval '10 minutes'
    WHERE s.campaign_id IN (
      SELECT m.campaign_id FROM public.sponsor_link_monitor m
      JOIN public.campaigns c ON c.id=m.campaign_id
      WHERE m.active_until>now() AND m.next_check_at<=now() AND c.sponsor_offer_id IS NOT NULL
      ORDER BY m.next_check_at,m.campaign_id LIMIT 4 FOR UPDATE OF m SKIP LOCKED
    )
    RETURNING s.*
  )
  SELECT l.campaign_id,l.lease_id,c.html,coalesce(c.sponsor_monitor_tracking_url,o.tracking_url),o.status,l.baseline
  FROM leased l JOIN public.campaigns c ON c.id=l.campaign_id
  JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id;
END;
$$;

CREATE FUNCTION public.finish_sponsor_link_check(_campaign uuid,_lease uuid,_result jsonb,_baseline jsonb,_alert boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  UPDATE public.sponsor_link_monitor s SET checked_at=now(),next_check_at=now()+interval '6 hours',lease_id=NULL,
    result=_result,baseline=_baseline,alert_since=CASE WHEN _alert THEN coalesce(s.alert_since,now()) ELSE NULL END
  WHERE s.campaign_id=_campaign AND s.lease_id=_lease AND s.next_check_at>now();
  RETURN FOUND;
END;
$$;

CREATE TABLE public.sponsor_conversion_reports (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  date_from date NOT NULL,
  date_to date NOT NULL CHECK (date_to-date_from BETWEEN 0 AND 30),
  transaction_ids text[] NOT NULL CHECK (cardinality(transaction_ids)<=5000),
  imported_at timestamptz NOT NULL DEFAULT now(),
  imported_by uuid NOT NULL,
  PRIMARY KEY (campaign_id,date_from,date_to)
);
ALTER TABLE public.sponsor_conversion_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_conversion_reports FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.sponsor_conversion_reports TO service_role;
CREATE INDEX sponsor_finance_postbacks_by_campaign ON public.finance_entries(campaign_id,occurred_on)
  WHERE source='api' AND kind='revenue';

CREATE FUNCTION public.read_sponsor_conversion_reconciliation(_campaign uuid,_from date,_to date,_offset integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH report AS MATERIALIZED (
   SELECT r.imported_at,r.transaction_ids,c.sponsor_offer_id,o.account_id
   FROM public.sponsor_conversion_reports r JOIN public.campaigns c ON c.id=r.campaign_id
   JOIN public.sponsor_offers o ON o.id=c.sponsor_offer_id
   WHERE r.campaign_id=_campaign AND r.date_from=_from AND r.date_to=_to
 ), classified AS MATERIALIZED (
   SELECT tx.id AS transaction_id,CASE
     WHEN f.id IS NULL THEN 'missing'
     WHEN f.campaign_id IS DISTINCT FROM _campaign OR f.offer_id IS DISTINCT FROM r.sponsor_offer_id THEN 'attribution'
     WHEN p.finance_id IS NULL THEN 'unverified'
     WHEN p.status<>'approved' THEN 'status'
     ELSE 'matched' END AS reason,coalesce(p.status,f.status) AS local_status
   FROM report r CROSS JOIN LATERAL unnest(r.transaction_ids) tx(id)
   LEFT JOIN public.finance_entries f ON f.account_id=r.account_id AND f.external_id='pb:'||tx.id AND f.source='api' AND f.kind='revenue'
   LEFT JOIN public.sponsor_purchases p ON p.finance_id=f.id
   UNION ALL
   SELECT substr(f.external_id,4),'local_only',p.status
   FROM report r JOIN public.finance_entries f ON f.campaign_id=_campaign AND f.offer_id=r.sponsor_offer_id AND f.account_id=r.account_id
     AND f.source='api' AND f.kind='revenue' AND f.occurred_on BETWEEN _from AND _to
   JOIN public.sponsor_purchases p ON p.finance_id=f.id AND p.status='approved'
   WHERE left(f.external_id,3)='pb:' AND NOT substr(f.external_id,4)=ANY(r.transaction_ids)
 ), counts AS (
   SELECT count(*) FILTER (WHERE reason='matched') AS matched,
     count(*) FILTER (WHERE reason='missing') AS missing,
     count(*) FILTER (WHERE reason='attribution') AS attribution,
     count(*) FILTER (WHERE reason='unverified') AS unverified,
     count(*) FILTER (WHERE reason='status') AS status,
     count(*) FILTER (WHERE reason='local_only') AS local_only
   FROM classified
 )
 SELECT jsonb_build_object('importedAt',r.imported_at,'reported',cardinality(r.transaction_ids),'counts',to_jsonb(n),
   'issues',coalesce((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.reason,i.transaction_id) FROM (
     SELECT transaction_id,reason,local_status FROM classified WHERE reason<>'matched'
     ORDER BY reason,transaction_id LIMIT 50 OFFSET greatest(0,_offset)
   ) i),'[]'::jsonb))
 FROM report r CROSS JOIN counts n
$$;

REVOKE ALL ON FUNCTION public.claim_sponsor_link_checks(), public.finish_sponsor_link_check(uuid,uuid,jsonb,jsonb,boolean),
 public.read_sponsor_conversion_reconciliation(uuid,date,date,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.snapshot_sponsor_monitor_url() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.claim_sponsor_link_checks(), public.finish_sponsor_link_check(uuid,uuid,jsonb,jsonb,boolean),
 public.read_sponsor_conversion_reconciliation(uuid,date,date,integer) TO service_role;

GRANT ALL ON public.sponsor_link_monitor,public.sponsor_conversion_reports TO service_role;

-- Source: 0070_sponsor_postback_diagnostics.sql

CREATE TABLE public.sponsor_postback_rejections (
  account_id uuid NOT NULL REFERENCES public.sponsor_accounts(id) ON DELETE CASCADE,
  bucket timestamptz NOT NULL,
  reason text NOT NULL CHECK (reason IN ('body','click','amount','payout','unknown_click','unknown_campaign','other_account','no_offer','transaction_conflict','service')),
  reference_hash text NOT NULL CHECK (reference_hash='' OR reference_hash ~ '^[0-9a-f]{64}$'),
  attempts integer NOT NULL DEFAULT 1,
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id,bucket,reason,reference_hash)
);
CREATE INDEX sponsor_postback_rejections_recent ON public.sponsor_postback_rejections(last_seen DESC);
ALTER TABLE public.sponsor_postback_rejections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_postback_rejections FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,DELETE ON public.sponsor_postback_rejections TO service_role;

CREATE FUNCTION public.log_sponsor_postback_rejection(_account uuid,_reason text,_reference_hash text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  INSERT INTO public.sponsor_postback_rejections(account_id,bucket,reason,reference_hash)
  SELECT _account,date_trunc('hour',now(),'UTC'),_reason,coalesce(_reference_hash,'')
  FROM public.sponsor_accounts WHERE id=_account
  ON CONFLICT (account_id,bucket,reason,reference_hash) DO UPDATE
  SET attempts=least(public.sponsor_postback_rejections.attempts::bigint+1,2147483647)::integer,last_seen=now()
$$;

CREATE TABLE public.sponsor_postback_diagnostics (
  account_id uuid PRIMARY KEY REFERENCES public.sponsor_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expected_event text NOT NULL CHECK (expected_event ~ '^[a-zA-Z0-9_.:-]{1,100}$'),
  expires_at timestamptz NOT NULL,
  checked_at timestamptz,
  succeeded boolean,
  detail text,
  CHECK (detail IS NULL OR length(detail)<=150)
);
ALTER TABLE public.sponsor_postback_diagnostics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_postback_diagnostics FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sponsor_postback_diagnostics TO service_role;
REVOKE ALL ON FUNCTION public.log_sponsor_postback_rejection(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.log_sponsor_postback_rejection(uuid,text,text) TO service_role;

GRANT ALL ON public.sponsor_postback_rejections,public.sponsor_postback_diagnostics TO service_role;

-- Source: 0071_operations_and_sponsor_widgets.sql

CREATE INDEX campaign_queue_by_campaign ON public.campaign_messages(campaign_id,available_at)
  WHERE status IN ('queued','claimed');

CREATE FUNCTION public.read_operations_widgets()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH pending AS MATERIALIZED (
   SELECT c.id,c.name,c.status,c.created_at,c.scheduled_at,c.auto_pause_reason,c.send_expires_at
   FROM public.campaigns c
   WHERE c.list_id IS NOT NULL AND c.status IN ('queued','paused')
    AND (c.send_expires_at IS NULL OR c.send_expires_at>now())
 ), due AS MATERIALIZED (
   SELECT m.server_id,public.campaign_recipient_provider(lower(split_part(m.email,'@',2))) AS provider,
     extract(epoch FROM now()-greatest(p.created_at,p.scheduled_at,m.available_at))::bigint AS age
   FROM pending p JOIN public.campaign_messages m ON m.campaign_id=p.id
   WHERE m.status IN ('queued','claimed') AND m.permit_granted_at IS NULL
    AND greatest(p.created_at,p.scheduled_at,m.available_at)<=now()
 ), ages AS (
   SELECT d.server_id,s.label,d.provider,count(*) AS waiting,max(age) AS oldest,
     percentile_disc(0.5) WITHIN GROUP (ORDER BY age) AS median
   FROM due d JOIN public.managed_servers s ON s.id=d.server_id GROUP BY d.server_id,s.label,d.provider
 ), planner AS (
   SELECT p.id,p.name,p.status,p.auto_pause_reason,first_job.next_at
   FROM pending p
   CROSS JOIN LATERAL (
     SELECT min(greatest(p.created_at,p.scheduled_at,m.available_at)) AS next_at
     FROM public.campaign_messages m WHERE m.campaign_id=p.id AND m.status='queued'
       AND greatest(p.created_at,p.scheduled_at,m.available_at) BETWEEN now() AND now()+interval '24 hours'
       AND (p.send_expires_at IS NULL OR greatest(p.created_at,p.scheduled_at,m.available_at)<p.send_expires_at)
   ) first_job
   WHERE first_job.next_at IS NOT NULL ORDER BY first_job.next_at,p.id LIMIT 20
 ), servers AS (
   SELECT s.id,s.label,a.last_seen,scan.observed_through,
     CASE WHEN coalesce(a.vmta_config_hash,a.config_hash) IS NULL THEN NULL
          ELSE coalesce(a.vmta_config_hash,a.config_hash)=a.applied_hash AND a.applied_hash IS NOT NULL END AS applied
   FROM public.managed_servers s LEFT JOIN public.server_agents a ON a.server_id=s.id
   LEFT JOIN public.agent_smtp_scans scan ON scan.server_id=s.id WHERE s.status<>'absent'
 ), recent_reports AS (
   SELECT r.campaign_id,r.date_from,r.date_to
   FROM public.sponsor_conversion_reports r WHERE r.imported_at>=now()-interval '7 days'
   ORDER BY r.imported_at DESC,r.campaign_id,r.date_from,r.date_to LIMIT 10
 )
 SELECT jsonb_build_object(
   'observedAt',now(),
   'openIncidents',(SELECT count(*) FROM public.operations_incidents WHERE resolved_at IS NULL AND signal_cleared_at IS NULL),
   'sponsorAlerts',(SELECT count(*) FROM public.sponsor_link_monitor WHERE alert_since IS NOT NULL AND active_until>now()),
   'unreviewedInjections',(SELECT count(*) FROM public.campaign_messages WHERE injection_uncertain_at IS NOT NULL),
   'recentReports',(SELECT count(*) FROM recent_reports),
   'reportsWithGaps',(SELECT count(*) FROM recent_reports r
     CROSS JOIN LATERAL (SELECT public.read_sponsor_conversion_reconciliation(r.campaign_id,r.date_from,r.date_to,0) AS report) summary
     WHERE (summary.report->>'reported')::bigint<>(summary.report#>>'{counts,matched}')::bigint
        OR (summary.report#>>'{counts,local_only}')::bigint>0),
   'lastSeed',(SELECT max(observed_at) FROM public.campaign_placement_monitors),
   'queue',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.oldest DESC,q.server_id,q.provider) FROM (
     SELECT * FROM ages ORDER BY oldest DESC,server_id,provider LIMIT 25
   ) q),'[]'::jsonb),
   'planner',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.next_at,p.id) FROM planner p),'[]'::jsonb),
   'servers',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.label,s.id) FROM servers s),'[]'::jsonb)
 )
$$;

CREATE TABLE public.sponsor_offer_daily_targets (
  offer_id uuid PRIMARY KEY REFERENCES public.sponsor_offers(id) ON DELETE CASCADE,
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN 1 AND 10000000)
);
ALTER TABLE public.sponsor_offer_daily_targets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_offer_daily_targets FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sponsor_offer_daily_targets TO service_role;

CREATE FUNCTION public.read_sponsor_offer_widgets(_offer uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH purchases AS MATERIALIZED (
   SELECT p.approved_at,p.consent_at,p.thank_you_message_id,m.clicked_at,m.verified_click_id,
     lower(btrim(m.email)) AS buyer,
     lag(p.approved_at) OVER (PARTITION BY lower(btrim(m.email)) ORDER BY p.approved_at,p.finance_id) AS previous_purchase
   FROM public.sponsor_purchases p JOIN public.campaign_messages m ON m.id=p.source_message_id
   WHERE p.offer_id=_offer AND p.status='approved' AND p.approved_at>=now()-interval '90 days'
 ), people AS (
   SELECT count(DISTINCT buyer) AS buyers,count(DISTINCT buyer) FILTER (WHERE previous_purchase IS NOT NULL) AS repeat_buyers,
     percentile_disc(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM approved_at-previous_purchase)::bigint)
       FILTER (WHERE previous_purchase IS NOT NULL) AS median_repeat_seconds
   FROM purchases
 ), timing AS (
   SELECT count(*) FILTER (WHERE verified_click_id IS NOT NULL AND clicked_at<=approved_at) AS measured,
     percentile_disc(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM approved_at-clicked_at)::bigint)
       FILTER (WHERE verified_click_id IS NOT NULL AND clicked_at<=approved_at) AS median_click_seconds,
     percentile_disc(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM approved_at-clicked_at)::bigint)
       FILTER (WHERE verified_click_id IS NOT NULL AND clicked_at<=approved_at) AS p90_click_seconds
   FROM purchases
 ), followup AS (
   SELECT count(*) AS purchases,count(*) FILTER (WHERE thank_you_message_id IS NOT NULL) AS thank_yous_created,
     count(*) FILTER (WHERE t.delivery_state='delivered' OR EXISTS (
       SELECT 1 FROM public.delivery_events e WHERE e.message_id=t.id AND e.campaign_id=t.campaign_id AND e.event_type='delivered'
     )) AS smtp_accepted,count(*) FILTER (WHERE consent_at IS NOT NULL) AS consent
   FROM purchases p LEFT JOIN public.campaign_messages t ON t.id=p.thank_you_message_id
 ), today AS (
   SELECT count(*) AS confirmed FROM purchases WHERE approved_at>=date_trunc('day',now(),'UTC')
 )
 SELECT jsonb_build_object('people',to_jsonb(people),'timing',to_jsonb(timing),'followup',to_jsonb(followup),
  'today',today.confirmed,'limit',(SELECT daily_limit FROM public.sponsor_offer_daily_targets WHERE offer_id=_offer),
  'resetAt',((now() AT TIME ZONE 'UTC')::date+1)::timestamp AT TIME ZONE 'UTC')
 FROM people CROSS JOIN timing CROSS JOIN followup CROSS JOIN today
$$;

REVOKE ALL ON FUNCTION public.read_operations_widgets(),public.read_sponsor_offer_widgets(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_operations_widgets(),public.read_sponsor_offer_widgets(uuid) TO service_role;

GRANT ALL ON public.sponsor_offer_daily_targets TO service_role;

-- Source: 0072_campaign_calendar_and_notes.sql

CREATE TABLE public.campaign_no_send_days (
  day date PRIMARY KEY,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 160)
);
ALTER TABLE public.campaign_no_send_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_no_send_days FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.campaign_no_send_days TO service_role;

CREATE FUNCTION public.set_campaign_no_send_day(_day date,_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF _day IS NULL OR (_reason IS NOT NULL AND (_day<(now() AT TIME ZONE 'UTC')::date
    OR char_length(btrim(_reason)) NOT BETWEEN 1 AND 160)) THEN RETURN false; END IF;
  PERFORM pg_advisory_xact_lock(72072);
  IF _reason IS NULL THEN
    DELETE FROM public.campaign_no_send_days WHERE day=_day;
  ELSE
    INSERT INTO public.campaign_no_send_days VALUES (_day,btrim(_reason))
    ON CONFLICT (day) DO UPDATE SET reason=excluded.reason;
  END IF;
  RETURN true;
END;
$$;

ALTER FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages) RENAME TO campaign_job_ready_before_calendar;
CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql SET search_path=public AS $$
  SELECT public.campaign_job_ready_before_calendar(_campaign,_message)
   AND (_campaign.list_id IS NULL OR (
    NOT EXISTS (SELECT 1 FROM public.campaign_no_send_days WHERE day=(clock_timestamp() AT TIME ZONE 'UTC')::date)
    AND (NOT EXISTS (SELECT 1 FROM public.campaign_no_send_days WHERE day>=(clock_timestamp() AT TIME ZONE 'UTC')::date)
      OR EXISTS (SELECT 1 FROM public.server_agents a WHERE a.server_id=_message.server_id AND a.metrics->>'preferencePermit'='true'))
   ))
$$;

ALTER FUNCTION public.agent_may_inject_approved(uuid,uuid,uuid) RENAME TO agent_may_inject_before_calendar;
REVOKE ALL ON FUNCTION public.agent_may_inject_before_calendar(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.agent_may_inject_approved(_server uuid,_id uuid,_revision uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.campaign_messages m JOIN public.campaigns c ON c.id=m.campaign_id
    WHERE m.id=_id AND m.server_id=_server AND c.list_id IS NOT NULL
  ) THEN
    PERFORM pg_advisory_xact_lock_shared(72072);
    IF EXISTS (SELECT 1 FROM public.campaign_no_send_days WHERE day=(clock_timestamp() AT TIME ZONE 'UTC')::date) THEN
      UPDATE public.campaign_messages SET status='queued',claimed_at=NULL,claimed_revision=NULL
      WHERE id=_id AND server_id=_server AND status='claimed' AND permit_granted_at IS NULL;
      RETURN false;
    END IF;
  END IF;
  RETURN public.agent_may_inject_before_calendar(_server,_id,_revision);
END;
$$;

CREATE TABLE public.campaign_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('hypothesis','observation','decision')),
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 2000),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaign_notes_recent ON public.campaign_notes(campaign_id,created_at DESC,id);
ALTER TABLE public.campaign_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_notes FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.campaign_notes TO service_role;
REVOKE ALL ON FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages),
  public.campaign_job_ready_before_calendar(public.campaigns,public.campaign_messages) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.set_campaign_no_send_day(date,text),public.agent_may_inject_approved(uuid,uuid,uuid)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_campaign_no_send_day(date,text),public.agent_may_inject_approved(uuid,uuid,uuid) TO service_role;

GRANT ALL ON public.campaign_no_send_days,public.campaign_notes TO service_role;

-- Source: 0073_contact_and_incident_insights.sql

CREATE INDEX contact_message_history ON public.campaign_messages(md5(lower(btrim(email))),sent_at DESC)
  WHERE sent_at IS NOT NULL;
CREATE INDEX sponsor_purchase_message_lookup ON public.sponsor_purchases(source_message_id);

CREATE TABLE public.campaign_unsubscribe_reasons (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  recipient_hash text NOT NULL CHECK (recipient_hash ~ '^[a-f0-9]{32}$'),
  reason text NOT NULL CHECK (reason IN ('too_many','irrelevant','not_requested','other')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id,recipient_hash)
);
CREATE INDEX campaign_unsubscribe_reasons_recent ON public.campaign_unsubscribe_reasons(created_at DESC);
ALTER TABLE public.campaign_unsubscribe_reasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_unsubscribe_reasons FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_campaign_unsubscribe_reason(_token text,_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  INSERT INTO public.campaign_unsubscribe_reasons(campaign_id,recipient_hash,reason)
  SELECT m.campaign_id,s.email_md5,_reason FROM public.campaign_messages m
  JOIN public.suppressions s ON s.email_md5=md5(lower(btrim(m.email))) AND s.reason='unsubscribe'
    AND s.source='campagne '||m.campaign_id::text
  WHERE m.unsub_token=_token AND s.created_at>=now()-interval '30 days' AND m.email NOT LIKE 'email-direct-unsub-%@example.invalid'
  ON CONFLICT (campaign_id,recipient_hash) DO UPDATE SET reason=excluded.reason;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.read_campaign_unsubscribe_reasons()
RETURNS TABLE(reason text,total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT r.reason,count(*) FROM public.campaign_unsubscribe_reasons r
  WHERE r.created_at>=now()-interval '30 days' GROUP BY r.reason ORDER BY count(*) DESC,r.reason
$$;

CREATE TABLE public.sponsor_purchase_reviews (
  finance_id uuid PRIMARY KEY REFERENCES public.sponsor_purchases(finance_id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (char_length(comment)<=500),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sponsor_purchase_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sponsor_purchase_reviews FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.record_sponsor_purchase_review(_hash text,_rating integer,_comment text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF _rating NOT BETWEEN 1 AND 5 OR _comment IS NULL OR char_length(_comment)>500 THEN RETURN false; END IF;
  INSERT INTO public.sponsor_purchase_reviews(finance_id,rating,comment)
  SELECT p.finance_id,_rating,btrim(_comment) FROM public.sponsor_purchases p
  WHERE p.feedback_hash=_hash AND p.status='approved' AND p.approved_at>now()-interval '180 days'
  ON CONFLICT (finance_id) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,submitted_at=now();
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.read_sponsor_purchase_reviews(_offer uuid)
RETURNS TABLE(total bigint, average_rating double precision)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT count(*),avg(r.rating)::double precision FROM public.sponsor_purchases p
  JOIN public.sponsor_purchase_reviews r ON r.finance_id=p.finance_id
  WHERE p.offer_id=_offer AND p.status='approved' AND p.approved_at>=now()-interval '90 days'
$$;

CREATE FUNCTION public.read_contact_history(_email text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH target AS (SELECT md5(lower(btrim(_email))) AS hash), events AS (
  SELECT c.created_at AS at,'list' AS kind,l.name AS label,c.status AS detail
  FROM target JOIN public.contacts c ON c.email_md5=target.hash JOIN public.contact_lists l ON l.id=c.list_id
  UNION ALL
  SELECT p.confirmed_at,'consent',l.name,NULL
  FROM target JOIN public.subscription_confirmations p ON p.email_md5=target.hash JOIN public.contact_lists l ON l.id=p.list_id
  UNION ALL
  SELECT s.created_at,'suppression',s.reason,NULL
  FROM target JOIN public.suppressions s ON s.email_md5=target.hash
  UNION ALL
  SELECT m.sent_at,'send',c.name,m.delivery_state FROM target
  CROSS JOIN LATERAL (
    SELECT j.campaign_id,j.sent_at,j.delivery_state FROM public.campaign_messages j
    WHERE md5(lower(btrim(j.email)))=target.hash AND j.sent_at IS NOT NULL ORDER BY j.sent_at DESC LIMIT 25
  ) m JOIN public.campaigns c ON c.id=m.campaign_id
  UNION ALL
  SELECT p.approved_at,'purchase',o.name,NULL
  FROM target JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=target.hash
  JOIN public.sponsor_purchases p ON p.source_message_id=m.id AND p.status='approved' AND p.approved_at IS NOT NULL
  JOIN public.sponsor_offers o ON o.id=p.offer_id
  UNION ALL
  SELECT p.consent_at,'purchase_consent',o.name,NULL
  FROM target JOIN public.campaign_messages m ON md5(lower(btrim(m.email)))=target.hash
  JOIN public.sponsor_purchases p ON p.source_message_id=m.id AND p.consent_at IS NOT NULL
  JOIN public.sponsor_offers o ON o.id=p.offer_id
 ), limited AS (
   SELECT * FROM events ORDER BY at DESC,kind,label LIMIT 50
 )
 SELECT jsonb_build_object(
   'events',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.at DESC,l.kind,l.label) FROM limited l),'[]'),
   'topics', (SELECT p.topics FROM public.recipient_topic_preferences p WHERE p.email_md5=target.hash),
   'weekly', EXISTS(SELECT 1 FROM public.recipient_weekly_preferences p WHERE p.email_md5=target.hash),
   'digest', EXISTS(SELECT 1 FROM public.recipient_digest_preferences p WHERE p.email_md5=target.hash)
 ) FROM target
$$;

CREATE FUNCTION public.read_offer_contact_cohorts(_offer uuid)
RETURNS TABLE(month date, accepted bigint, purchases bigint, unsubscribed bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH sent AS MATERIALIZED (
   SELECT m.id,m.campaign_id,md5(lower(btrim(m.email))) AS hash,
     date_trunc('month',ct.created_at AT TIME ZONE 'UTC')::date AS month,
     m.delivery_state='delivered' OR EXISTS (SELECT 1 FROM public.delivery_events e
       WHERE e.message_id=m.id AND e.campaign_id=m.campaign_id AND e.event_type='delivered') AS accepted
   FROM public.campaigns c JOIN public.campaign_messages m ON m.campaign_id=c.id
   LEFT JOIN public.contacts ct ON ct.id=m.contact_id
   WHERE c.sponsor_offer_id=_offer AND m.sent_at>=now()-interval '90 days' AND c.list_id IS NOT NULL
 ), by_month AS (
   SELECT s.month,count(*) FILTER (WHERE s.accepted) AS accepted,0::bigint AS purchases,0::bigint AS unsubscribed
   FROM sent s GROUP BY s.month
   UNION ALL
   SELECT s.month,0,count(*),0 FROM sent s JOIN public.sponsor_purchases p ON p.source_message_id=s.id
   WHERE p.offer_id=_offer AND p.status='approved' GROUP BY s.month
   UNION ALL
   SELECT s.month,0,0,count(DISTINCT sup.email_md5)
   FROM sent s JOIN public.suppressions sup ON sup.email_md5=s.hash AND sup.reason='unsubscribe'
    AND sup.source='campagne '||s.campaign_id::text GROUP BY s.month
 )
 SELECT b.month,sum(b.accepted)::bigint,sum(b.purchases)::bigint,sum(b.unsubscribed)::bigint
 FROM by_month b GROUP BY b.month ORDER BY b.month DESC NULLS LAST
$$;

CREATE FUNCTION public.read_contact_list_insights(_list uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH purchase_consent AS MATERIALIZED (
   SELECT md5(lower(btrim(m.email))) AS hash,min(p.consent_at) AS at
   FROM public.sponsor_purchases p JOIN public.campaign_messages m ON m.id=p.source_message_id
   WHERE p.consent_list_id=_list AND p.consent_at IS NOT NULL GROUP BY 1
 ), active AS (
   SELECT count(*) AS active,
     count(*) FILTER (WHERE t.email_md5 IS NULL) AS no_topics,
     count(*) FILTER (WHERE w.email_md5 IS NULL) AS no_weekly_preference
   FROM public.contacts c
   LEFT JOIN public.recipient_topic_preferences t ON t.email_md5=c.email_md5
   LEFT JOIN public.recipient_weekly_preferences w ON w.email_md5=c.email_md5
   LEFT JOIN public.suppressions s ON s.email_md5=c.email_md5
   WHERE c.list_id=_list AND c.status='active' AND s.email_md5 IS NULL
 ), messages AS MATERIALIZED (
   SELECT m.id,m.campaign_id,md5(lower(btrim(m.email))) AS hash,c.topic,m.delivery_state,m.sent_at
   FROM public.campaigns c JOIN public.campaign_messages m ON m.campaign_id=c.id
   WHERE c.list_id=_list AND m.sent_at>=now()-interval '30 days'
 ), quality AS (
   SELECT CASE WHEN doi.at IS NOT NULL AND (pc.at IS NULL OR doi.at<=pc.at) THEN 'confirmation'
     WHEN pc.at IS NOT NULL THEN 'after_purchase' ELSE 'unknown' END AS source,
     count(*) FILTER (WHERE m.delivery_state='delivered') AS accepted,
     count(*) FILTER (WHERE m.delivery_state='bounced') AS bounced,
     count(*) FILTER (WHERE m.delivery_state='complained') AS complained,
     sum((SELECT count(*) FROM public.sponsor_purchases p WHERE p.source_message_id=m.id AND p.status='approved'))::bigint AS purchases
   FROM messages m LEFT JOIN purchase_consent pc ON pc.hash=m.hash AND pc.at<=m.sent_at
   LEFT JOIN LATERAL (
     SELECT min(x.confirmed_at) AS at FROM public.subscription_confirmations x
     WHERE x.list_id=_list AND x.email_md5=m.hash AND x.confirmed_at<=m.sent_at
   ) doi ON true
   GROUP BY 1
 ), by_topic AS (
   SELECT m.topic,m.hash,count(*) AS sent FROM messages m WHERE m.topic IS NOT NULL GROUP BY m.topic,m.hash
 ), saturation AS (
   SELECT t.topic,count(*) AS recipients,sum(t.sent)::bigint AS sent,max(t.sent) AS peak,
     percentile_disc(0.5) WITHIN GROUP (ORDER BY t.sent) AS median
   FROM by_topic t GROUP BY t.topic
 )
 SELECT jsonb_build_object('preferences',to_jsonb(active),
   'quality',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.source) FROM quality q),'[]'),
   'saturation',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.topic) FROM saturation s),'[]'))
 FROM active
$$;

REVOKE ALL ON FUNCTION public.read_contact_history(text),public.read_offer_contact_cohorts(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_contact_history(text),public.read_offer_contact_cohorts(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.read_contact_list_insights(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_contact_list_insights(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.record_campaign_unsubscribe_reason(text,text),public.read_campaign_unsubscribe_reasons(),
 public.record_sponsor_purchase_review(text,integer,text),public.read_sponsor_purchase_reviews(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_campaign_unsubscribe_reason(text,text),public.read_campaign_unsubscribe_reasons(),
 public.record_sponsor_purchase_review(text,integer,text),public.read_sponsor_purchase_reviews(uuid) TO service_role;

GRANT ALL ON public.campaign_unsubscribe_reasons,public.sponsor_purchase_reviews TO service_role;

-- Source: 0074_contact_segment_preview.sql

CREATE TABLE public.contact_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.contact_lists(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  provider text CHECK (provider IN ('Gmail','Microsoft','Yahoo','Orange','SFR','Free','La Poste','Autre')),
  preference text NOT NULL CHECK (preference IN ('any','recorded','none')),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  UNIQUE(list_id,name)
);
ALTER TABLE public.contact_segments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.contact_segments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.contact_segments TO service_role;

CREATE FUNCTION public.contact_segment_matches(_contact public.contacts,_provider text,_preference text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
  SELECT (_provider IS NULL OR CASE
    WHEN lower(split_part(_contact.email,'@',2))='laposte.net' THEN 'La Poste'
    WHEN public.campaign_recipient_provider(lower(split_part(_contact.email,'@',2))) IN ('Gmail','Microsoft','Yahoo','Orange','SFR','Free')
      THEN public.campaign_recipient_provider(lower(split_part(_contact.email,'@',2)))
    ELSE 'Autre' END=_provider)
    AND (_preference='any' OR (_preference='recorded')=EXISTS(
      SELECT 1 FROM public.recipient_topic_preferences p WHERE p.email_md5=_contact.email_md5
    ))
$$;

CREATE FUNCTION public.preview_contact_segment(_list uuid,_segment uuid,_provider text,_preference text)
RETURNS TABLE(revision uuid,previous bigint,next bigint,entering bigint,leaving bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH chosen AS (
   SELECT s.revision,s.provider,s.preference FROM public.contact_segments s WHERE s.id=_segment AND s.list_id=_list
 ), counts AS (
   SELECT (_segment IS NOT NULL AND EXISTS (
      SELECT 1 FROM chosen p WHERE public.contact_segment_matches(c,p.provider,p.preference)
    )) AS old_match,public.contact_segment_matches(c,_provider,_preference) AS new_match
   FROM public.contacts c
   WHERE c.list_id=_list AND c.status='active'
     AND NOT EXISTS (SELECT 1 FROM public.suppressions s WHERE s.email_md5=c.email_md5)
 )
 SELECT (SELECT chosen.revision FROM chosen),count(*) FILTER (WHERE old_match),count(*) FILTER (WHERE new_match),
  count(*) FILTER (WHERE NOT old_match AND new_match),count(*) FILTER (WHERE old_match AND NOT new_match)
 FROM counts
$$;

CREATE FUNCTION public.filter_contact_segment_page(_list uuid,_ids uuid[],_provider text,_preference text)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT c.id FROM public.contacts c WHERE c.list_id=_list AND c.id=ANY(_ids)
   AND public.contact_segment_matches(c,_provider,_preference)
$$;

REVOKE ALL ON FUNCTION public.contact_segment_matches(public.contacts,text,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.preview_contact_segment(uuid,uuid,text,text),public.filter_contact_segment_page(uuid,uuid[],text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.preview_contact_segment(uuid,uuid,text,text),public.filter_contact_segment_page(uuid,uuid[],text,text) TO service_role;

GRANT ALL ON public.contact_segments TO service_role;

-- Source: 0075_sender_profile_replies.sql

CREATE TABLE public.sender_reply_channels (
  profile_id uuid PRIMARY KEY REFERENCES public.sender_profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[a-f0-9]{64}$')
);
CREATE TABLE public.sender_profile_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.sender_profiles(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.campaign_messages(id) ON DELETE CASCADE,
  source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
  received_at timestamptz NOT NULL,
  handled_at timestamptz,
  UNIQUE (profile_id,source_hash)
);
CREATE INDEX sender_profile_replies_queue ON public.sender_profile_replies(profile_id,handled_at,received_at DESC);
ALTER TABLE public.sender_reply_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sender_profile_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sender_reply_channels,public.sender_profile_replies FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.sender_reply_channels TO service_role;
GRANT SELECT,UPDATE ON public.sender_profile_replies TO service_role;

CREATE FUNCTION public.invalidate_sender_reply_channel_on_address_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.from_email IS DISTINCT FROM OLD.from_email OR NEW.reply_to IS DISTINCT FROM OLD.reply_to THEN
    DELETE FROM public.sender_reply_channels WHERE profile_id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.invalidate_sender_reply_channel_on_address_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER sender_profile_reply_address_changed
AFTER UPDATE OF from_email,reply_to ON public.sender_profiles
FOR EACH ROW EXECUTE FUNCTION public.invalidate_sender_reply_channel_on_address_change();

CREATE FUNCTION public.record_sender_profile_reply(_token_hash text,_message uuid,_domain text,_source_hash text,_received_at timestamptz)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE profile uuid;
BEGIN
  SELECT ch.profile_id INTO profile FROM public.sender_reply_channels ch WHERE ch.token_hash=_token_hash;
  IF NOT FOUND THEN RETURN 'unauthorized'; END IF;
  IF _received_at IS NULL OR _received_at>now()+interval '5 minutes' THEN RETURN 'ignored'; END IF;
  INSERT INTO public.sender_profile_replies(profile_id,message_id,source_hash,received_at)
  SELECT profile,m.id,_source_hash,_received_at FROM public.campaign_messages m
  JOIN public.campaigns c ON c.id=m.campaign_id
  WHERE m.id=_message AND c.sender_profile_id=profile AND c.list_id IS NOT NULL AND m.sent_at IS NOT NULL
    AND _received_at>=m.sent_at AND lower(split_part(c.from_email,'@',2))=_domain
  ON CONFLICT (profile_id,source_hash) DO NOTHING;
  RETURN CASE WHEN FOUND THEN 'stored' ELSE 'ignored' END;
END;
$$;
REVOKE ALL ON FUNCTION public.record_sender_profile_reply(text,uuid,text,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_sender_profile_reply(text,uuid,text,text,timestamptz) TO service_role;

GRANT ALL ON public.sender_reply_channels,public.sender_profile_replies TO service_role;

-- Source: 0076_campaign_outcomes.sql

CREATE TABLE public.campaign_followup_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  task_key text NOT NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 180),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_at timestamptz,
  UNIQUE (campaign_id,task_key)
);
CREATE INDEX campaign_followup_queue ON public.campaign_followup_tasks(status,created_at DESC);
ALTER TABLE public.campaign_followup_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_followup_tasks FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE ON public.campaign_followup_tasks TO service_role;

CREATE FUNCTION public.seed_campaign_followup_tasks()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.status='done' AND OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO public.campaign_followup_tasks(campaign_id,task_key,title) VALUES
      (NEW.id,'delivery-review','Examiner les résultats SMTP et les boîtes témoins'),
      (NEW.id,'audience-review','Examiner les plaintes, rebonds et désinscriptions');
    IF NEW.sponsor_offer_id IS NOT NULL THEN
      INSERT INTO public.campaign_followup_tasks(campaign_id,task_key,title)
      VALUES (NEW.id,'conversion-reconciliation','Rapprocher les conversions avec le réseau sponsor');
    END IF;
    INSERT INTO public.campaign_followup_tasks(campaign_id,task_key,title)
    VALUES (NEW.id,'reply-review','Consulter les réponses remontées par le connecteur');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.seed_campaign_followup_tasks() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER campaign_followup_on_completion AFTER UPDATE OF status ON public.campaigns
FOR EACH ROW EXECUTE FUNCTION public.seed_campaign_followup_tasks();
INSERT INTO public.campaign_followup_tasks(campaign_id,task_key,title)
SELECT c.id,t.task_key,t.title FROM public.campaigns c CROSS JOIN (VALUES
 ('delivery-review','Examiner les résultats SMTP et les boîtes témoins'),
 ('audience-review','Examiner les plaintes, rebonds et désinscriptions'),
 ('reply-review','Consulter les réponses remontées par le connecteur')
) t(task_key,title) WHERE c.status='done'
ON CONFLICT (campaign_id,task_key) DO NOTHING;
INSERT INTO public.campaign_followup_tasks(campaign_id,task_key,title)
SELECT id,'conversion-reconciliation','Rapprocher les conversions avec le réseau sponsor'
FROM public.campaigns WHERE status='done' AND sponsor_offer_id IS NOT NULL
ON CONFLICT (campaign_id,task_key) DO NOTHING;

CREATE FUNCTION public.read_campaign_outcome_comparison(_left uuid,_right uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH chosen AS (
   SELECT c.id,c.name,c.status,c.created_at,c.total,c.suppressed,c.sponsor_offer_id
   FROM public.campaigns c WHERE c.id IN (_left,_right) AND _left IS DISTINCT FROM _right
 ), stats AS (
   SELECT c.id,
     count(m.id)::bigint AS queued_total,
     count(m.id) FILTER (WHERE m.sent_at IS NOT NULL OR m.status='sent')::bigint AS attempted,
     count(m.id) FILTER (WHERE m.delivery_state='delivered' OR EXISTS (
       SELECT 1 FROM public.delivery_events e WHERE e.message_id=m.id AND e.campaign_id=c.id AND e.event_type='delivered'))::bigint AS accepted,
     count(m.id) FILTER (WHERE m.status='failed' OR m.delivery_state='bounced' OR EXISTS (
       SELECT 1 FROM public.delivery_events e WHERE e.message_id=m.id AND e.campaign_id=c.id AND e.event_type='bounced'))::bigint AS bounced,
     count(m.id) FILTER (WHERE m.opened_at IS NOT NULL)::bigint AS opens,
     count(m.id) FILTER (WHERE m.clicked_at IS NOT NULL)::bigint AS clicks,
     count(DISTINCT m.id) FILTER (WHERE EXISTS (
       SELECT 1 FROM public.delivery_events e WHERE e.message_id=m.id AND e.campaign_id=c.id AND e.event_type='complained'))::bigint AS complaints,
     count(DISTINCT md5(lower(btrim(m.email)))) FILTER (WHERE EXISTS (
       SELECT 1 FROM public.suppressions s WHERE s.email_md5=md5(lower(btrim(m.email)))
         AND s.reason='unsubscribe' AND s.source='campagne '||c.id::text))::bigint AS unsubscribes
   FROM chosen c LEFT JOIN public.campaign_messages m ON m.campaign_id=c.id
   GROUP BY c.id
 ), purchases AS (
   SELECT c.id,count(*) FILTER (WHERE p.status='approved')::bigint AS count,
     coalesce(sum(f.amount_cents) FILTER (WHERE p.status='approved'),0)::bigint AS amount_cents
   FROM chosen c LEFT JOIN public.campaign_messages m ON m.campaign_id=c.id
   LEFT JOIN public.sponsor_purchases p ON p.source_message_id=m.id AND p.offer_id=c.sponsor_offer_id
   LEFT JOIN public.finance_entries f ON f.id=p.finance_id
   GROUP BY c.id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'id',c.id,'name',c.name,'status',c.status,'created_at',c.created_at,
   'audience',c.total,'suppressed',c.suppressed,'attempted',s.attempted,
   'smtp_accepted',s.accepted,'bounced',s.bounced,'opens',s.opens,'clicks',s.clicks,
   'complaints',s.complaints,'unsubscribes',s.unsubscribes,
   'approved_purchases',p.count,'purchase_amount_cents',p.amount_cents,
   'acceptance_rate',CASE WHEN s.attempted=0 THEN NULL ELSE round(100.0*s.accepted/s.attempted,2) END,
   'open_rate_observed',CASE WHEN s.attempted=0 THEN NULL ELSE round(100.0*s.opens/s.attempted,2) END,
   'click_rate_observed',CASE WHEN s.attempted=0 THEN NULL ELSE round(100.0*s.clicks/s.attempted,2) END,
   'complaint_rate',CASE WHEN s.attempted=0 THEN NULL ELSE round(100.0*s.complaints/s.attempted,3) END
 ) ORDER BY c.id), '[]'::jsonb) FROM chosen c JOIN stats s ON s.id=c.id JOIN purchases p ON p.id=c.id
$$;
REVOKE ALL ON FUNCTION public.read_campaign_outcome_comparison(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_campaign_outcome_comparison(uuid,uuid) TO service_role;

GRANT ALL ON public.campaign_followup_tasks TO service_role;

-- Source: 0077_email_template_library.sql

CREATE TABLE public.email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  subject text NOT NULL DEFAULT '' CHECK (length(subject)<=300), html text NOT NULL DEFAULT '' CHECK (length(html)<=500000),
  version integer NOT NULL DEFAULT 1 CHECK (version>0), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.email_template_versions (
  template_id uuid NOT NULL REFERENCES public.email_templates(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version>0), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  snapshot jsonb NOT NULL, PRIMARY KEY(template_id,version)
);
CREATE TABLE public.email_content_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  html text NOT NULL CHECK (length(html) BETWEEN 1 AND 100000), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_content_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_templates,public.email_template_versions,public.email_content_blocks FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.email_templates,public.email_template_versions,public.email_content_blocks TO service_role;

CREATE FUNCTION public.save_email_template(_id uuid,_name text,_subject text,_html text)
RETURNS TABLE(id uuid,version integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE saved public.email_templates;
BEGIN
 IF length(btrim(_name)) NOT BETWEEN 1 AND 120 OR length(_subject)>300 OR length(_html)>500000 THEN RAISE EXCEPTION 'template_invalid'; END IF;
 IF _id IS NULL THEN
   INSERT INTO public.email_templates(name,subject,html) VALUES(btrim(_name),_subject,_html) RETURNING * INTO saved;
 ELSE
   SELECT * INTO saved FROM public.email_templates WHERE email_templates.id=_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'template_missing'; END IF;
   UPDATE public.email_templates AS t SET name=btrim(_name),subject=_subject,html=_html,version=t.version+1,updated_at=clock_timestamp()
    WHERE email_templates.id=_id RETURNING * INTO saved;
 END IF;
 INSERT INTO public.email_template_versions(template_id,version,snapshot)
 VALUES(saved.id,saved.version,jsonb_build_object('name',saved.name,'subject',saved.subject,'html',saved.html));
 RETURN QUERY SELECT saved.id,saved.version;
END;
$$;
CREATE FUNCTION public.restore_email_template_version(_id uuid,_version integer)
RETURNS TABLE(id uuid,version integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous jsonb; saved public.email_templates;
BEGIN
 SELECT snapshot INTO previous FROM public.email_template_versions WHERE template_id=_id AND email_template_versions.version=_version;
 IF previous IS NULL THEN RAISE EXCEPTION 'template_version_missing'; END IF;
 UPDATE public.email_templates AS t SET name=previous->>'name',subject=previous->>'subject',html=previous->>'html',version=t.version+1,updated_at=clock_timestamp()
 WHERE email_templates.id=_id RETURNING * INTO saved;
 IF NOT FOUND THEN RAISE EXCEPTION 'template_missing'; END IF;
 INSERT INTO public.email_template_versions(template_id,version,snapshot)
 VALUES(saved.id,saved.version,jsonb_build_object('name',saved.name,'subject',saved.subject,'html',saved.html));
 RETURN QUERY SELECT saved.id,saved.version;
END;
$$;
REVOKE ALL ON FUNCTION public.save_email_template(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.restore_email_template_version(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_email_template(uuid,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_email_template_version(uuid,integer) TO service_role;

GRANT ALL ON public.email_templates,public.email_template_versions,public.email_content_blocks TO service_role;

-- Source: 0078_complete_ab_holdout.sql

-- Keep the holdout audience queued until the testing window is decided.
ALTER FUNCTION public.campaign_job_ready(public.campaigns,public.campaign_messages) RENAME TO campaign_job_ready_before_ab_holdout;
CREATE FUNCTION public.campaign_job_ready(_campaign public.campaigns,_message public.campaign_messages)
RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT (_campaign.ab_variants IS NULL OR _campaign.ab_winner IS NOT NULL OR _message.variant IS NOT NULL)
   AND public.campaign_job_ready_before_ab_holdout(_campaign,_message)
$$;

CREATE OR REPLACE FUNCTION public.decide_ab_winners()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 WITH candidate AS (
   SELECT c.id,CASE WHEN jsonb_typeof(c.ab_variants)='array' THEN jsonb_array_length(c.ab_variants) ELSE 0 END AS variant_count
   FROM public.campaigns c WHERE c.ab_variants IS NOT NULL AND c.ab_winner IS NULL
     AND c.ab_decide_at IS NOT NULL AND c.ab_decide_at<=clock_timestamp()
     AND jsonb_typeof(c.ab_variants)='array' AND jsonb_array_length(c.ab_variants) BETWEEN 2 AND 3
 ), variant AS (
   SELECT c.id,g.idx,count(m.id) FILTER (WHERE m.sent_at IS NOT NULL OR m.status='sent')::bigint AS attempted,
     count(m.id) FILTER (WHERE CASE c.ab_metric WHEN 'click' THEN m.clicked_at IS NOT NULL ELSE m.opened_at IS NOT NULL END)::bigint AS engaged
   FROM candidate c JOIN public.campaigns c0 ON c0.id=c.id
   CROSS JOIN LATERAL generate_series(0,c.variant_count-1) g(idx)
   LEFT JOIN public.campaign_messages m ON m.campaign_id=c.id AND m.variant=g.idx
   GROUP BY c.id,g.idx,c0.ab_metric
 ), eligible AS (
   SELECT id FROM variant GROUP BY id HAVING bool_and(attempted>0)
 ), winner AS (
   SELECT DISTINCT ON (v.id) v.id,v.idx
   FROM variant v JOIN eligible e ON e.id=v.id
   ORDER BY v.id,(v.engaged::numeric/NULLIF(v.attempted,0)) DESC,v.attempted DESC,v.idx ASC
 )
 UPDATE public.campaigns c SET ab_winner=w.idx
 FROM winner w WHERE c.id=w.id AND c.ab_winner IS NULL;
END;
$$;

ALTER FUNCTION public.claim_campaign_messages(uuid,integer) RENAME TO claim_campaign_messages_before_ab_holdout;
CREATE FUNCTION public.claim_campaign_messages(_server uuid,_limit integer)
RETURNS SETOF public.campaign_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  PERFORM public.decide_ab_winners();
  RETURN QUERY SELECT * FROM public.claim_campaign_messages_before_ab_holdout(_server,_limit);
END;
$$;
REVOKE ALL ON FUNCTION public.decide_ab_winners() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.decide_ab_winners() TO service_role;
REVOKE ALL ON FUNCTION public.claim_campaign_messages(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_campaign_messages(uuid,integer) TO service_role;
REVOKE ALL ON FUNCTION public.claim_campaign_messages_before_ab_holdout(uuid,integer) FROM PUBLIC,anon,authenticated,service_role;

-- Source: 0079_server_config_history.sql

CREATE TABLE public.server_config_revisions (
  server_id uuid NOT NULL REFERENCES public.managed_servers(id) ON DELETE CASCADE,
  config_hash text NOT NULL CHECK (config_hash ~ '^[a-f0-9]{64}$'),
  first_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(server_id,config_hash)
);
CREATE INDEX server_config_revisions_recent ON public.server_config_revisions(server_id,first_seen_at DESC);
ALTER TABLE public.server_config_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.server_config_revisions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.server_config_revisions TO service_role;
CREATE FUNCTION public.record_server_config_revision(_server uuid,_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 INSERT INTO public.server_config_revisions(server_id,config_hash) VALUES(_server,_hash) ON CONFLICT DO NOTHING;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.record_server_config_revision(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_server_config_revision(uuid,text) TO service_role;

GRANT ALL ON public.server_config_revisions TO service_role;

-- Source: 0080_operational_job_health.sql

CREATE TABLE public.operational_job_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job text NOT NULL CHECK (job IN ('daily-report','incident-notifications')),
  status text NOT NULL CHECK (status IN ('running','succeeded','failed')),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms>=0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((status='running' AND finished_at IS NULL) OR (status<>'running' AND finished_at IS NOT NULL))
);
CREATE INDEX operational_job_runs_recent ON public.operational_job_runs(job,started_at DESC);
ALTER TABLE public.operational_job_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operational_job_runs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.operational_job_runs TO service_role;
CREATE FUNCTION public.start_operational_job(_job text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE run_id uuid;
BEGIN
 IF _job NOT IN ('daily-report','incident-notifications') THEN RAISE EXCEPTION 'unknown operational job'; END IF;
 INSERT INTO public.operational_job_runs(job,status) VALUES(_job,'running') RETURNING id INTO run_id;
 RETURN run_id;
END;
$$;
CREATE FUNCTION public.finish_operational_job(_id uuid,_success boolean,_duration_ms integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.operational_job_runs SET status=CASE WHEN _success THEN 'succeeded' ELSE 'failed' END,
   finished_at=clock_timestamp(),duration_ms=greatest(0,least(coalesce(_duration_ms,0),2147483647))
 WHERE id=_id AND status='running';
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.start_operational_job(text),public.finish_operational_job(uuid,boolean,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_operational_job(text),public.finish_operational_job(uuid,boolean,integer) TO service_role;

GRANT ALL ON public.operational_job_runs TO service_role;

-- Source: 0081_contact_privacy_requests.sql

CREATE FUNCTION public.erase_contact_data(_email_md5 text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE message_count integer; contact_count integer;
BEGIN
 IF _email_md5 !~ '^[0-9a-f]{32}$' THEN RAISE EXCEPTION 'invalid contact hash'; END IF;
 INSERT INTO public.suppressions(email_md5,reason,source)
 VALUES(_email_md5,'manual','privacy erasure') ON CONFLICT(email_md5) DO NOTHING;

 UPDATE public.sponsor_purchases p SET feedback_hash=NULL,consent_at=NULL,consent_list_id=NULL,
   consent_topics=NULL,consent_weekly=NULL,consent_statement=NULL
 FROM public.campaign_messages m WHERE p.source_message_id=m.id AND md5(lower(btrim(m.email)))=_email_md5;

 DELETE FROM public.sender_profile_replies r USING public.campaign_messages m
 WHERE r.message_id=m.id AND md5(lower(btrim(m.email)))=_email_md5;
 DELETE FROM public.campaign_unsubscribe_reasons WHERE recipient_hash=_email_md5;
 DELETE FROM public.recipient_sponsor_blocks WHERE recipient_md5=_email_md5;
 DELETE FROM public.recipient_snoozes WHERE email_md5=_email_md5;
 DELETE FROM public.recipient_topic_preferences WHERE email_md5=_email_md5;
 DELETE FROM public.recipient_weekly_preferences WHERE email_md5=_email_md5;
 DELETE FROM public.recipient_digest_preferences WHERE email_md5=_email_md5;
 DELETE FROM public.recipient_mailbox_holds WHERE email_md5=_email_md5;
 DELETE FROM public.subscription_confirmations WHERE email_md5=_email_md5;

 UPDATE public.campaign_messages SET email='erased+'||id::text||'@redacted.invalid',first_name=NULL,error=NULL,
   unsub_token=encode(extensions.gen_random_bytes(18),'hex')
 WHERE md5(lower(btrim(email)))=_email_md5;
 GET DIAGNOSTICS message_count=ROW_COUNT;
 DELETE FROM public.contacts WHERE email_md5=_email_md5;
 GET DIAGNOSTICS contact_count=ROW_COUNT;
 RETURN jsonb_build_object('messages_anonymized',message_count,'contacts_removed',contact_count,'suppression_hash_retained',true);
END;
$$;
REVOKE ALL ON FUNCTION public.erase_contact_data(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.erase_contact_data(text) TO service_role;

-- Source: 0082_audit_and_weekly_report.sql

CREATE TABLE public.audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 100),
  entity_type text NOT NULL CHECK (length(entity_type) BETWEEN 1 AND 80),
  entity_id text CHECK (entity_id IS NULL OR length(entity_id)<=160),
  summary jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (octet_length(summary::text)<=4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_recent ON public.audit_log(created_at DESC,id DESC);
CREATE INDEX audit_log_entity ON public.audit_log(entity_type,entity_id,created_at DESC);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_log FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.audit_log TO service_role;

CREATE FUNCTION public.read_weekly_operations_report(_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  WITH bounds AS (SELECT _now-interval '7 days' AS since_at,_now AS until_at),
  campaign_counts AS (
    SELECT count(*)::bigint AS created,
      count(*) FILTER (WHERE c.status='done')::bigint AS completed,
      count(*) FILTER (WHERE c.status='paused')::bigint AS paused
    FROM public.campaigns c,bounds b WHERE c.created_at>=b.since_at AND c.created_at<b.until_at
      AND c.placement_probe_of IS NULL
  ),
  message_counts AS (
    SELECT count(*) FILTER (WHERE m.sent_at>=b.since_at AND m.sent_at<b.until_at)::bigint AS injected,
      count(*) FILTER (WHERE m.status='failed' AND m.created_at>=b.since_at AND m.created_at<b.until_at)::bigint AS failed
    FROM public.campaign_messages m,bounds b
  ),
  event_counts AS (
    SELECT count(*) FILTER (WHERE e.event_type='delivered')::bigint AS smtp_accepted,
      count(*) FILTER (WHERE e.event_type='bounce')::bigint AS bounces,
      count(*) FILTER (WHERE e.event_type='deferred')::bigint AS deferred,
      count(*) FILTER (WHERE e.event_type='complaint')::bigint AS complaints
    FROM public.delivery_events e,bounds b WHERE e.occurred_at>=b.since_at AND e.occurred_at<b.until_at
  ),
  incident_counts AS (
    SELECT count(*) FILTER (WHERE i.started_at>=b.since_at AND i.started_at<b.until_at)::bigint AS opened,
      count(*) FILTER (WHERE i.resolved_at>=b.since_at AND i.resolved_at<b.until_at)::bigint AS resolved,
      count(*) FILTER (WHERE i.resolved_at IS NULL)::bigint AS still_open
    FROM public.operations_incidents i,bounds b
  )
  SELECT jsonb_build_object(
    'since',b.since_at,'until',b.until_at,'campaigns',to_jsonb(c),
    'messages',to_jsonb(m),'smtp',to_jsonb(e),'incidents',to_jsonb(i)
  ) FROM bounds b CROSS JOIN campaign_counts c CROSS JOIN message_counts m
    CROSS JOIN event_counts e CROSS JOIN incident_counts i;
$$;
REVOKE ALL ON FUNCTION public.read_weekly_operations_report(timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_weekly_operations_report(timestamptz) TO service_role;

GRANT ALL ON public.audit_log TO service_role;

-- Source: 0083_campaign_exclusion_ledger.sql

CREATE TABLE public.campaign_exclusions (
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  email_md5 text NOT NULL CHECK (email_md5 ~ '^[a-f0-9]{32}$'),
  reason text NOT NULL CHECK (reason IN ('segment','suppression','format','invalid_address','role_address','domain_typo','inactive','purchased','brand_block','dns_unavailable')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id,email_md5)
);
CREATE INDEX campaign_exclusions_by_reason ON public.campaign_exclusions(campaign_id,reason,email_md5);
ALTER TABLE public.campaign_exclusions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_exclusions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.campaign_exclusions TO service_role;

GRANT ALL ON public.campaign_exclusions TO service_role;

-- Source: 0084_vendor_invoices_and_webhook_retries.sql

CREATE TABLE public.infrastructure_invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 vendor text NOT NULL CHECK (length(vendor) BETWEEN 1 AND 120),
 invoice_number text NOT NULL CHECK (length(invoice_number) BETWEEN 1 AND 160),
 amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
 currency text NOT NULL CHECK (currency IN ('EUR','USD','GBP')),
 status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid','overdue','void')),
 issued_on date NOT NULL,
 due_on date,
 description text NOT NULL DEFAULT '',
 imported_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE (vendor, invoice_number)
);
CREATE INDEX infrastructure_invoices_due ON public.infrastructure_invoices(status,due_on);
ALTER TABLE public.infrastructure_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.infrastructure_invoices FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.infrastructure_invoices TO service_role;

CREATE TABLE public.webhook_retry_deliveries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 endpoint_id uuid NOT NULL REFERENCES public.webhook_endpoints(id) ON DELETE CASCADE,
 event text NOT NULL,
 payload jsonb NOT NULL,
 attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count BETWEEN 1 AND 12),
 status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','dead')),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_until timestamptz,
 last_status integer,
 last_error text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 sent_at timestamptz
);
CREATE INDEX webhook_retry_due ON public.webhook_retry_deliveries(next_attempt_at) WHERE status IN ('queued','sending');
ALTER TABLE public.webhook_retry_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_retry_deliveries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.webhook_retry_deliveries TO service_role;

CREATE FUNCTION public.claim_webhook_retries(_limit integer DEFAULT 50)
RETURNS SETOF public.webhook_retry_deliveries LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 WITH candidates AS (
  SELECT id FROM public.webhook_retry_deliveries
  WHERE (status='queued' AND next_attempt_at<=clock_timestamp()) OR (status='sending' AND lease_until<clock_timestamp())
  ORDER BY next_attempt_at,created_at FOR UPDATE SKIP LOCKED LIMIT greatest(1,least(_limit,100))
 )
 UPDATE public.webhook_retry_deliveries q SET status='sending',lease_until=clock_timestamp()+interval '2 minutes'
 FROM candidates c WHERE q.id=c.id RETURNING q.*;
$$;
REVOKE ALL ON FUNCTION public.claim_webhook_retries(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_webhook_retries(integer) TO service_role;

CREATE TABLE public.tls_certificate_checks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 domain_id uuid NOT NULL REFERENCES public.sending_domains(id) ON DELETE CASCADE,
 certificate_host text NOT NULL,
 certificate_status text NOT NULL,
 expires_on timestamptz,
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(domain_id,certificate_host)
);
CREATE INDEX tls_certificate_checks_expiry ON public.tls_certificate_checks(expires_on);
ALTER TABLE public.tls_certificate_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tls_certificate_checks FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.tls_certificate_checks TO service_role;

ALTER TABLE public.operational_job_runs DROP CONSTRAINT operational_job_runs_job_check;
ALTER TABLE public.operational_job_runs ADD CONSTRAINT operational_job_runs_job_check CHECK (job IN ('daily-report','incident-notifications','webhook-retries'));
CREATE OR REPLACE FUNCTION public.start_operational_job(_job text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE run_id uuid;
BEGIN
 IF _job NOT IN ('daily-report','incident-notifications','webhook-retries') THEN RAISE EXCEPTION 'unknown operational job'; END IF;
 INSERT INTO public.operational_job_runs(job,status) VALUES(_job,'running') RETURNING id INTO run_id;
 RETURN run_id;
END;
$$;
REVOKE ALL ON FUNCTION public.start_operational_job(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.start_operational_job(text) TO service_role;

GRANT ALL ON public.infrastructure_invoices,public.webhook_retry_deliveries,public.tls_certificate_checks TO service_role;

-- Source: 0085_monitoring_reconciliation_and_revisions.sql

ALTER TABLE public.infrastructure_invoices
 ADD COLUMN paid_on date,
 ADD COLUMN payment_reference text CHECK (payment_reference IS NULL OR length(payment_reference)<=200),
 ADD COLUMN settled_amount_cents bigint CHECK (settled_amount_cents IS NULL OR settled_amount_cents>=0);
CREATE TABLE public.infrastructure_invoice_payments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 invoice_id uuid NOT NULL REFERENCES public.infrastructure_invoices(id) ON DELETE CASCADE,
 payment_reference text NOT NULL CHECK (length(payment_reference) BETWEEN 1 AND 200),
 amount_cents bigint NOT NULL CHECK (amount_cents>0),
 currency text NOT NULL CHECK (currency IN ('EUR','USD','GBP')),
 paid_on date NOT NULL,
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(invoice_id,payment_reference)
);
ALTER TABLE public.infrastructure_invoice_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.infrastructure_invoice_payments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.infrastructure_invoice_payments TO service_role;
CREATE FUNCTION public.record_vendor_invoice_payment(_invoice uuid,_reference text,_amount bigint,_currency text,_paid_on date,_actor uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE inv public.infrastructure_invoices%ROWTYPE; inserted_id uuid; settled bigint; current_settled bigint;
BEGIN
 SELECT * INTO inv FROM public.infrastructure_invoices WHERE id=_invoice FOR UPDATE;
 IF NOT FOUND OR inv.status='void' OR _amount<=0 OR _currency<>inv.currency OR length(btrim(_reference)) NOT BETWEEN 1 AND 200 THEN RETURN false; END IF;
 SELECT coalesce(sum(amount_cents),0) INTO current_settled FROM public.infrastructure_invoice_payments WHERE invoice_id=_invoice;
 IF current_settled+_amount>inv.amount_cents THEN RETURN false; END IF;
 INSERT INTO public.infrastructure_invoice_payments(invoice_id,payment_reference,amount_cents,currency,paid_on,created_by)
 VALUES(_invoice,btrim(_reference),_amount,_currency,_paid_on,_actor) ON CONFLICT(invoice_id,payment_reference) DO NOTHING RETURNING id INTO inserted_id;
 IF inserted_id IS NULL THEN RETURN false; END IF;
 SELECT coalesce(sum(amount_cents),0) INTO settled FROM public.infrastructure_invoice_payments WHERE invoice_id=_invoice;
 UPDATE public.infrastructure_invoices SET settled_amount_cents=settled,
  status=CASE WHEN settled>=amount_cents THEN 'paid' WHEN due_on IS NOT NULL AND due_on<_paid_on THEN 'overdue' ELSE 'unpaid' END,
  paid_on=CASE WHEN settled>=amount_cents THEN (SELECT max(paid_on) FROM public.infrastructure_invoice_payments WHERE invoice_id=_invoice) ELSE NULL END,
  payment_reference=btrim(_reference)
 WHERE id=_invoice;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.record_vendor_invoice_payment(uuid,text,bigint,text,date,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_vendor_invoice_payment(uuid,text,bigint,text,date,uuid) TO service_role;

ALTER TABLE public.webhook_endpoints ADD COLUMN last_duration_ms integer CHECK (last_duration_ms IS NULL OR last_duration_ms>=0);
ALTER TABLE public.tls_certificate_checks ADD COLUMN last_alerted_at timestamptz;
CREATE TABLE public.webhook_delivery_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 endpoint_id uuid REFERENCES public.webhook_endpoints(id) ON DELETE SET NULL,
 event text NOT NULL,
 ok boolean NOT NULL,
 status_code integer,
 duration_ms integer NOT NULL CHECK (duration_ms>=0),
 error text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX webhook_delivery_attempts_recent ON public.webhook_delivery_attempts(created_at DESC);
ALTER TABLE public.webhook_delivery_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.webhook_delivery_attempts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.webhook_delivery_attempts TO service_role;

CREATE TABLE public.dns_config_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 domain_id uuid NOT NULL REFERENCES public.sending_domains(id) ON DELETE CASCADE,
 account_id uuid,
 zone_id text NOT NULL,
 records jsonb NOT NULL CHECK (jsonb_typeof(records)='array'),
 managed_records jsonb NOT NULL CHECK (jsonb_typeof(managed_records)='array'),
 reason text NOT NULL CHECK (reason IN ('before_publish','before_restore')),
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX dns_config_revisions_recent ON public.dns_config_revisions(domain_id,created_at DESC);
ALTER TABLE public.dns_config_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dns_config_revisions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.dns_config_revisions TO service_role;
CREATE FUNCTION public.trim_dns_config_revisions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 DELETE FROM public.dns_config_revisions WHERE domain_id=NEW.domain_id AND id NOT IN (
  SELECT id FROM public.dns_config_revisions WHERE domain_id=NEW.domain_id ORDER BY created_at DESC,id DESC LIMIT 100
 );
 RETURN NEW;
END;
$$;
CREATE TRIGGER dns_config_revisions_keep_recent AFTER INSERT ON public.dns_config_revisions
 FOR EACH ROW EXECUTE FUNCTION public.trim_dns_config_revisions();
REVOKE ALL ON FUNCTION public.trim_dns_config_revisions() FROM PUBLIC,anon,authenticated,service_role;

ALTER TABLE public.operations_incidents DROP CONSTRAINT operations_incidents_kind_check;
ALTER TABLE public.operations_incidents ADD CONSTRAINT operations_incidents_kind_check
 CHECK (kind IN ('campaign_blocked','injection_uncertain','agent_offline','campaign_stalled'));
CREATE FUNCTION public.sync_stalled_campaign_incidents()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE checked_at timestamptz:=clock_timestamp(); observed integer;
BEGIN
 IF NOT pg_try_advisory_xact_lock(65085) THEN RETURN 0; END IF;
 WITH stalled AS (
  SELECT c.id,c.name,count(*) FILTER(WHERE m.status='queued') AS queued_count,
   min(m.created_at) FILTER(WHERE m.status='queued') AS oldest_queued,
   max(greatest(coalesce(m.sent_at,'-infinity'::timestamptz),coalesce(m.claimed_at,'-infinity'::timestamptz))) AS last_progress
  FROM public.campaigns c JOIN public.campaign_messages m ON m.campaign_id=c.id
  WHERE c.status='queued' AND c.auto_pause_reason IS NULL AND (c.scheduled_at IS NULL OR c.scheduled_at<=checked_at)
   AND (c.send_expires_at IS NULL OR c.send_expires_at>checked_at) AND c.placement_probe_of IS NULL AND NOT c.purchase_thank_you
   AND NOT (c.approval_required AND c.approved_revision IS DISTINCT FROM c.review_revision)
   AND m.status IN ('queued','claimed','sent')
  GROUP BY c.id,c.name
  HAVING count(*) FILTER(WHERE m.status='queued')>0
   AND min(m.created_at) FILTER(WHERE m.status='queued')<checked_at-interval '30 minutes'
   AND coalesce(max(greatest(coalesce(m.sent_at,'-infinity'::timestamptz),coalesce(m.claimed_at,'-infinity'::timestamptz))),'-infinity'::timestamptz)<checked_at-interval '20 minutes'
 ), incoming AS (
  INSERT INTO public.operations_incidents AS i(signal_key,kind,title,detail,affected_campaigns,affected_messages,started_at,last_observed_at)
  SELECT 'campaign-stalled:'||s.id::text,'campaign_stalled','Envoi sans progression · '||s.name,
   'Aucun message injecté ou réclamé depuis 20 minutes; messages en attente: '||s.queued_count,
   jsonb_build_array(jsonb_build_object('id',s.id,'name',s.name)),s.queued_count,s.oldest_queued,checked_at FROM stalled s
  ON CONFLICT(signal_key) WHERE signal_cleared_at IS NULL DO UPDATE SET
   detail=excluded.detail,affected_messages=excluded.affected_messages,last_observed_at=checked_at
  RETURNING id
 ) SELECT count(*) INTO observed FROM incoming;
 UPDATE public.operations_incidents i SET signal_cleared_at=checked_at
 WHERE i.kind='campaign_stalled' AND i.signal_cleared_at IS NULL AND NOT EXISTS (
  SELECT 1 FROM public.campaigns c JOIN public.campaign_messages m ON m.campaign_id=c.id
  WHERE i.signal_key='campaign-stalled:'||c.id::text AND c.status='queued' AND c.auto_pause_reason IS NULL
   AND (c.scheduled_at IS NULL OR c.scheduled_at<=checked_at) AND (c.send_expires_at IS NULL OR c.send_expires_at>checked_at)
   AND c.placement_probe_of IS NULL AND NOT c.purchase_thank_you AND NOT (c.approval_required AND c.approved_revision IS DISTINCT FROM c.review_revision) AND m.status='queued'
  GROUP BY c.id HAVING min(m.created_at)<checked_at-interval '30 minutes'
   AND coalesce(max(greatest(coalesce(m.sent_at,'-infinity'::timestamptz),coalesce(m.claimed_at,'-infinity'::timestamptz))),'-infinity'::timestamptz)<checked_at-interval '20 minutes'
 );
 RETURN observed;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_stalled_campaign_incidents() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_stalled_campaign_incidents() TO service_role;

GRANT ALL ON public.infrastructure_invoice_payments,public.webhook_delivery_attempts,public.dns_config_revisions TO service_role;

-- Source: 0086_testing_editorial_and_link_preflight.sql

ALTER TABLE public.campaigns
 ADD COLUMN ab_min_sample integer NOT NULL DEFAULT 100 CHECK (ab_min_sample BETWEEN 30 AND 1000),
 ADD COLUMN ab_decision_state text CHECK (ab_decision_state IS NULL OR ab_decision_state IN ('significant','inconclusive','insufficient_sample'));

CREATE FUNCTION public.ab_normal_cdf(_z double precision)
RETURNS double precision LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=public AS $$
DECLARE x double precision; t double precision; erf_value double precision;
BEGIN
 x:=abs(_z)/sqrt(2.0); t:=1.0/(1.0+0.3275911*x);
 erf_value:=1.0-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*exp(-x*x);
 RETURN 0.5*(1.0+CASE WHEN _z<0 THEN -erf_value ELSE erf_value END);
END;
$$;
CREATE FUNCTION public.ab_proportion_p_value(_a bigint,_n_a bigint,_b bigint,_n_b bigint)
RETURNS double precision LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=public AS $$
DECLARE pooled double precision; se double precision;
BEGIN
 IF _n_a<=0 OR _n_b<=0 OR _a<0 OR _b<0 OR _a>_n_a OR _b>_n_b THEN RETURN NULL; END IF;
 pooled:=(_a+_b)::double precision/(_n_a+_n_b)::double precision;
 se:=sqrt(pooled*(1-pooled)*(1.0::double precision/_n_a::double precision+1.0::double precision/_n_b::double precision));
 IF se=0 THEN RETURN CASE WHEN _a::numeric/_n_a=_b::numeric/_n_b THEN 1.0 ELSE 0.0 END; END IF;
 RETURN least(1.0,2.0*(1.0-public.ab_normal_cdf(abs(_a::double precision/_n_a-_b::double precision/_n_b)/se)));
END;
$$;

CREATE OR REPLACE FUNCTION public.decide_ab_winners()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 WITH candidate AS (
  SELECT c.id,c.ab_min_sample,c.ab_metric,
   CASE WHEN jsonb_typeof(c.ab_variants)='array' THEN jsonb_array_length(c.ab_variants) ELSE 0 END AS variant_count
  FROM public.campaigns c WHERE c.ab_variants IS NOT NULL AND c.ab_winner IS NULL
   AND c.ab_decide_at IS NOT NULL AND c.ab_decide_at<=clock_timestamp()
   AND jsonb_typeof(c.ab_variants)='array' AND jsonb_array_length(c.ab_variants) BETWEEN 2 AND 3
 ), variant AS (
  SELECT c.id,c.ab_min_sample,c.variant_count,g.idx,
   count(m.id) FILTER(WHERE m.sent_at IS NOT NULL OR m.status='sent')::bigint AS attempted,
   count(m.id) FILTER(WHERE CASE c.ab_metric WHEN 'click' THEN m.clicked_at IS NOT NULL ELSE m.opened_at IS NOT NULL END)::bigint AS engaged
  FROM candidate c CROSS JOIN LATERAL generate_series(0,c.variant_count-1) g(idx)
  LEFT JOIN public.campaign_messages m ON m.campaign_id=c.id AND m.variant=g.idx
  GROUP BY c.id,c.ab_min_sample,c.variant_count,g.idx
 ), top_variant AS (
  SELECT DISTINCT ON(v.id) v.id,v.idx,v.attempted,v.engaged,v.ab_min_sample,v.variant_count
  FROM variant v WHERE v.attempted>0
  ORDER BY v.id,v.engaged::numeric/NULLIF(v.attempted,0) DESC,v.attempted DESC,v.idx ASC
 ), comparison AS (
  SELECT top.id,top.idx,top.ab_min_sample,top.variant_count,top.attempted AS top_attempted,
   bool_and(other.attempted>=top.ab_min_sample AND top.attempted>=top.ab_min_sample) AS enough,
   bool_and(top.engaged::numeric/NULLIF(top.attempted,0)>other.engaged::numeric/NULLIF(other.attempted,0)
    AND public.ab_proportion_p_value(top.engaged,top.attempted,other.engaged,other.attempted)<0.05::double precision/(top.variant_count-1)::double precision) AS significant
  FROM top_variant top JOIN variant other ON other.id=top.id AND other.idx<>top.idx
  GROUP BY top.id,top.idx,top.ab_min_sample,top.variant_count,top.attempted,top.engaged
 )
 UPDATE public.campaigns c SET
  ab_winner=CASE WHEN x.enough AND x.significant THEN x.idx ELSE 0 END,
  ab_decision_state=CASE WHEN x.enough AND x.significant THEN 'significant'
    WHEN EXISTS(SELECT 1 FROM variant v WHERE v.id=x.id AND v.attempted<x.ab_min_sample) THEN 'insufficient_sample'
    ELSE 'inconclusive' END
 FROM comparison x WHERE c.id=x.id AND c.ab_winner IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.ab_normal_cdf(double precision),public.ab_proportion_p_value(bigint,bigint,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ab_normal_cdf(double precision),public.ab_proportion_p_value(bigint,bigint,bigint,bigint) TO service_role;

CREATE TABLE public.campaign_editorial_workflow (
 campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
 brief text NOT NULL DEFAULT '' CHECK (char_length(brief)<=5000),
 owner text NOT NULL DEFAULT '' CHECK (char_length(owner)<=160),
 state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','review','approved')),
 due_on date,
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.campaign_editorial_workflow ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_editorial_workflow FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.campaign_editorial_workflow TO service_role;

CREATE TABLE public.seed_placement_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 placement_id text NOT NULL UNIQUE,
 token text NOT NULL,
 status text NOT NULL CHECK (status IN ('waiting','done','expired','error')),
 seeds jsonb NOT NULL CHECK (jsonb_typeof(seeds)='array'),
 started_by uuid,
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 checked_at timestamptz,
 completed_at timestamptz,
 expires_at timestamptz NOT NULL
);
CREATE INDEX seed_placement_runs_recent ON public.seed_placement_runs(started_at DESC);
ALTER TABLE public.seed_placement_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seed_placement_runs FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.seed_placement_runs TO service_role;

GRANT ALL ON public.campaign_editorial_workflow,public.seed_placement_runs TO service_role;
