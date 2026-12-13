ALTER TABLE public.warmup_plans ADD COLUMN autonomous boolean NOT NULL DEFAULT true, ADD COLUMN evaluated_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN health_reason text NOT NULL DEFAULT 'En attente de mesures SMTP';
CREATE TABLE public.autopilot_observations (
 message_id uuid PRIMARY KEY REFERENCES public.campaign_messages(id) ON DELETE CASCADE,
 campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
 server_id uuid NOT NULL REFERENCES public.managed_servers(id), provider text NOT NULL,
 source_ipv4 text, delivered boolean NOT NULL DEFAULT false, bounced boolean NOT NULL DEFAULT false,
 complained boolean NOT NULL DEFAULT false, deferred boolean NOT NULL DEFAULT false,
 first_seen timestamptz NOT NULL, last_seen timestamptz NOT NULL
);
CREATE INDEX autopilot_observations_window ON public.autopilot_observations(campaign_id,provider,first_seen DESC,message_id);
CREATE INDEX autopilot_observations_source ON public.autopilot_observations(server_id,source_ipv4,last_seen DESC);
GRANT SELECT ON public.autopilot_observations TO authenticated;
GRANT ALL ON public.autopilot_observations TO service_role;
ALTER TABLE public.autopilot_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY autopilot_observations_admin ON public.autopilot_observations FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'superadmin'));
CREATE TABLE public.autopilot_states (
 campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
 provider text NOT NULL, decision text NOT NULL CHECK(decision IN ('observe','normal','slow','hold')),
 reason text NOT NULL, sample_size integer NOT NULL, delivered integer NOT NULL, bounced integer NOT NULL,
 complained integer NOT NULL, deferred integer NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(campaign_id,provider)
);
GRANT SELECT ON public.autopilot_states TO authenticated;
GRANT ALL ON public.autopilot_states TO service_role;
ALTER TABLE public.autopilot_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY autopilot_states_admin ON public.autopilot_states FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'superadmin'));
CREATE FUNCTION public.autopilot_decision(_sample integer,_delivered integer,_bounce integer,_complaint integer,_deferred integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN _sample<=0 THEN 'observe'
 WHEN _complaint::numeric/_sample>0.0008 OR _bounce::numeric/_sample>0.03 THEN 'hold'
 WHEN _deferred>0 THEN 'slow'
 WHEN _sample<20 THEN 'observe' ELSE 'normal' END;
$$;
REVOKE ALL ON FUNCTION public.autopilot_decision(integer,integer,integer,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.autopilot_decision(integer,integer,integer,integer,integer) TO authenticated,service_role;
CREATE FUNCTION public.observe_autopilot_event() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE n integer; d integer; b integer; c integer; f integer; choice text; why text; policy text;
BEGIN
 PERFORM id FROM public.campaigns WHERE id=NEW.campaign_id FOR NO KEY UPDATE;
 policy:=public.provider_smtp_policy(NEW.isp,NEW.smtp_code,NEW.detail);
 INSERT INTO public.autopilot_observations(message_id,campaign_id,server_id,provider,source_ipv4,delivered,bounced,complained,deferred,first_seen,last_seen)
 VALUES(NEW.message_id,NEW.campaign_id,NEW.server_id,NEW.isp,NEW.source_ipv4,
 NEW.event_type='delivered',NEW.event_type='bounce' AND policy IS NULL,NEW.event_type='complaint',NEW.event_type='deferred' OR policy IS NOT NULL,NEW.occurred_at,NEW.occurred_at)
 ON CONFLICT(message_id) DO UPDATE SET
 delivered=autopilot_observations.delivered OR EXCLUDED.delivered,
 bounced=autopilot_observations.bounced OR EXCLUDED.bounced,
 complained=autopilot_observations.complained OR EXCLUDED.complained,
 deferred=autopilot_observations.deferred OR EXCLUDED.deferred,
 source_ipv4=COALESCE(EXCLUDED.source_ipv4,autopilot_observations.source_ipv4),
 first_seen=LEAST(autopilot_observations.first_seen,EXCLUDED.first_seen),last_seen=GREATEST(autopilot_observations.last_seen,EXCLUDED.last_seen);
 SELECT count(*),count(*) FILTER(WHERE delivered),count(*) FILTER(WHERE bounced),count(*) FILTER(WHERE complained),count(*) FILTER(WHERE deferred AND NOT delivered AND NOT bounced)
 INTO n,d,b,c,f FROM (SELECT * FROM public.autopilot_observations WHERE campaign_id=NEW.campaign_id AND provider=NEW.isp ORDER BY first_seen DESC,message_id LIMIT 1000) s;
 choice:=public.autopilot_decision(n,d,b,c,f);
 why:=CASE WHEN choice='hold' AND c::numeric/n>0.0008 THEN 'Plaintes > 0,08 % sur les dernières observations SMTP'
 WHEN choice='hold' THEN 'Rebonds durs > 3 % sur les dernières observations SMTP'
 WHEN choice='slow' THEN 'Reports SMTP : freinage, sans changement d’IP'
 WHEN choice='observe' THEN 'Échantillon insuffisant : aucune accélération' ELSE 'Aucune limite protectrice dépassée' END;
 INSERT INTO public.autopilot_states(campaign_id,provider,decision,reason,sample_size,delivered,bounced,complained,deferred)
 VALUES(NEW.campaign_id,NEW.isp,choice,why,n,d,b,c,f)
 ON CONFLICT(campaign_id,provider) DO UPDATE SET decision=CASE WHEN autopilot_states.decision='hold' THEN 'hold' ELSE EXCLUDED.decision END,
 reason=CASE WHEN autopilot_states.decision='hold' THEN autopilot_states.reason ELSE EXCLUDED.reason END,
 sample_size=n,delivered=d,bounced=b,complained=c,deferred=f,updated_at=now();
 IF choice='hold' THEN
 UPDATE public.campaigns SET status='paused',auto_pause_reason=COALESCE(auto_pause_reason,why||' · '||NEW.isp) WHERE id=NEW.campaign_id AND status='queued';
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.observe_autopilot_event() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.observe_autopilot_event() TO service_role;
CREATE TRIGGER delivery_autopilot_observer AFTER INSERT ON public.delivery_events FOR EACH ROW EXECUTE FUNCTION public.observe_autopilot_event();
CREATE FUNCTION public.evaluate_autonomous_warmup(_server uuid) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE w record; n integer; d integer; errors integer; complaints integer; next_day integer; why text; changed integer:=0;
BEGIN
 FOR w IN SELECT p.*,ip.address FROM public.warmup_plans p JOIN public.server_ips ip ON ip.id=p.ip_id
 WHERE ip.server_id=_server AND p.status='active' AND p.autonomous AND p.evaluated_at<=now()-interval '24 hours' ORDER BY p.id FOR UPDATE OF p SKIP LOCKED LOOP
 SELECT count(*),count(*) FILTER(WHERE delivered AND NOT bounced),count(*) FILTER(WHERE bounced OR (deferred AND NOT delivered)),count(*) FILTER(WHERE complained)
 INTO n,d,errors,complaints FROM (
 SELECT o.* FROM public.autopilot_observations o WHERE o.server_id=_server AND o.source_ipv4=w.address
 AND o.first_seen>=now()-interval '24 hours' AND o.first_seen<=now()
 AND (o.provider=w.isp OR (w.isp='Free / SFR' AND o.provider IN ('Free','SFR')))
 ORDER BY o.first_seen DESC,o.message_id LIMIT 1000) samples;
 next_day:=w.current_day;
 IF n<20 THEN why:='Moins de 20 observations attribuées à cette IP : palier conservé';
 ELSIF complaints>0 OR errors::numeric/n>0.02 THEN next_day:=GREATEST(1,w.current_day-1); why:='Plaintes ou erreurs > 2 % : palier réduit';
 ELSIF d::numeric/n>=0.98 THEN next_day:=LEAST(cardinality(w.daily_limits),w.current_day+1); why:='Au moins 98 % de livraisons mesurées : palier suivant';
 ELSE why:='Résultats insuffisants : palier conservé'; END IF;
 UPDATE public.warmup_plans SET current_day=next_day,evaluated_at=now(),health_reason=why WHERE id=w.id;
 changed:=changed+1;
 END LOOP;
 RETURN changed;
END; $$;
REVOKE ALL ON FUNCTION public.evaluate_autonomous_warmup(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_autonomous_warmup(uuid) TO service_role;
DO $$ BEGIN
 IF public.autopilot_decision(1000,900,0,1,0)<>'hold' THEN RAISE EXCEPTION 'Complaint guard failed'; END IF;
 IF public.autopilot_decision(1000,900,30,0,0)<>'normal' THEN RAISE EXCEPTION 'Strict bounce threshold failed'; END IF;
 IF public.autopilot_decision(1000,900,31,0,0)<>'hold' THEN RAISE EXCEPTION 'Bounce guard failed'; END IF;
 IF public.autopilot_decision(10,9,0,0,1)<>'slow' THEN RAISE EXCEPTION 'Deferral guard failed'; END IF;
END $$;