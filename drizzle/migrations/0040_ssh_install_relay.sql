CREATE TABLE public.ssh_relays (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, public_key text NOT NULL, token_hash text NOT NULL UNIQUE, enabled boolean NOT NULL DEFAULT true, last_seen timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.ssh_relays TO service_role;
ALTER TABLE public.ssh_relays ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.ssh_install_jobs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), server_id uuid NOT NULL REFERENCES public.managed_servers(id), relay_id uuid NOT NULL REFERENCES public.ssh_relays(id), actor_id uuid NOT NULL, target_ip text NOT NULL, status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','completed','failed','expired')), stage text NOT NULL DEFAULT 'queued' CHECK(stage IN ('queued','connecting','installing','completed','failed')), result_code text, encrypted_payload jsonb, pending_token_hash text, lease_token uuid, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '30 minutes', lease_expires_at timestamptz, completed_at timestamptz);
CREATE INDEX ssh_install_jobs_server_idx ON public.ssh_install_jobs(server_id,created_at DESC);
CREATE INDEX ssh_install_jobs_relay_idx ON public.ssh_install_jobs(relay_id,status,created_at);
CREATE INDEX ssh_install_jobs_actor_idx ON public.ssh_install_jobs(actor_id);
GRANT ALL ON public.ssh_install_jobs TO service_role;
ALTER TABLE public.ssh_install_jobs ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.enqueue_ssh_install(_server uuid,_relay uuid,_actor uuid,_ip text,_payload jsonb,_hash text) RETURNS uuid LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j uuid; BEGIN
 PERFORM 1 FROM public.managed_servers WHERE id=_server AND ipv4=_ip AND status<>'absent' FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'Invalid server'; END IF;
 PERFORM 1 FROM public.ssh_relays WHERE id=_relay AND enabled; IF NOT FOUND THEN RAISE EXCEPTION 'Invalid relay'; END IF;
 UPDATE public.ssh_install_jobs SET status='expired',encrypted_payload=NULL,pending_token_hash=NULL WHERE (status='queued' AND expires_at<=now()) OR (status='running' AND lease_expires_at<=now());
 IF EXISTS(SELECT 1 FROM public.ssh_install_jobs WHERE server_id=_server AND status IN ('queued','running')) THEN RAISE EXCEPTION 'Job already pending'; END IF;
 INSERT INTO public.ssh_install_jobs(server_id,relay_id,actor_id,target_ip,encrypted_payload,pending_token_hash) VALUES(_server,_relay,_actor,_ip,_payload,_hash) RETURNING id INTO j; RETURN j; END $$;
CREATE FUNCTION public.claim_ssh_install(_relay uuid) RETURNS SETOF public.ssh_install_jobs LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j public.ssh_install_jobs; BEGIN
 UPDATE public.ssh_install_jobs SET status='expired',encrypted_payload=NULL,pending_token_hash=NULL WHERE (status='queued' AND expires_at<=now()) OR (status='running' AND lease_expires_at<=now());
 SELECT * INTO j FROM public.ssh_install_jobs WHERE relay_id=_relay AND status='queued' AND expires_at>now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.ssh_install_jobs SET status='running',stage='connecting',lease_token=gen_random_uuid(),lease_expires_at=least(expires_at,now()+interval '15 minutes'),encrypted_payload=NULL WHERE id=j.id RETURNING lease_token,lease_expires_at INTO j.lease_token,j.lease_expires_at;
 j.status:='running'; j.stage:='connecting'; RETURN NEXT j; END $$;
CREATE FUNCTION public.receipt_ssh_install(_relay uuid,_job uuid,_lease uuid,_stage text,_code text) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j public.ssh_install_jobs; BEGIN
 SELECT * INTO j FROM public.ssh_install_jobs WHERE id=_job AND relay_id=_relay AND lease_token=_lease AND status='running' AND lease_expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF _stage='installing' AND j.stage='connecting' THEN
 PERFORM 1 FROM public.managed_servers WHERE id=j.server_id AND ipv4=j.target_ip AND status<>'absent'; IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.server_agents(server_id,token_hash,status) VALUES(j.server_id,j.pending_token_hash,'pending') ON CONFLICT(server_id) DO UPDATE SET token_hash=excluded.token_hash,status='pending';
 UPDATE public.ssh_install_jobs SET stage='installing',pending_token_hash=NULL WHERE id=j.id; RETURN true;
 ELSIF _stage='completed' AND j.stage='installing' AND _code='installer_exit_zero' THEN
 UPDATE public.ssh_install_jobs SET status='completed',stage='completed',result_code=_code,pending_token_hash=NULL,completed_at=now() WHERE id=j.id; RETURN true;
 ELSIF _stage='failed' AND _code IN ('host_key_mismatch','auth_failed','target_denied','connection_failed','installer_failed','timeout','relay_error') THEN
 UPDATE public.ssh_install_jobs SET status='failed',stage='failed',result_code=_code,pending_token_hash=NULL,completed_at=now() WHERE id=j.id; RETURN true; END IF;
 RETURN false; END $$;
REVOKE ALL ON FUNCTION public.enqueue_ssh_install(uuid,uuid,uuid,text,jsonb,text),public.claim_ssh_install(uuid),public.receipt_ssh_install(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_ssh_install(uuid,uuid,uuid,text,jsonb,text),public.claim_ssh_install(uuid),public.receipt_ssh_install(uuid,uuid,uuid,text,text) TO service_role;