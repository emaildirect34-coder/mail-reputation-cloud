CREATE OR REPLACE FUNCTION public.claim_ssh_install(_relay uuid) RETURNS SETOF public.ssh_install_jobs LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j public.ssh_install_jobs; BEGIN
 PERFORM 1 FROM public.ssh_relays WHERE id=_relay AND enabled FOR SHARE; IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.ssh_install_jobs SET status='expired',encrypted_payload=NULL,pending_token_hash=NULL WHERE (status='queued' AND expires_at<=now()) OR (status='running' AND lease_expires_at<=now());
 SELECT * INTO j FROM public.ssh_install_jobs WHERE relay_id=_relay AND status='queued' AND expires_at>now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.ssh_install_jobs SET status='running',stage='connecting',lease_token=gen_random_uuid(),lease_expires_at=least(expires_at,now()+interval '15 minutes'),encrypted_payload=NULL WHERE id=j.id RETURNING lease_token,lease_expires_at INTO j.lease_token,j.lease_expires_at;
 j.status:='running'; j.stage:='connecting'; RETURN NEXT j; END $$;
CREATE OR REPLACE FUNCTION public.receipt_ssh_install(_relay uuid,_job uuid,_lease uuid,_stage text,_code text) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j public.ssh_install_jobs; BEGIN
 PERFORM 1 FROM public.ssh_relays WHERE id=_relay AND enabled FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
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
CREATE FUNCTION public.revoke_ssh_relay(_relay uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 UPDATE public.ssh_relays SET enabled=false WHERE id=_relay; IF NOT FOUND THEN RETURN false; END IF;
 UPDATE public.ssh_install_jobs SET status='expired',encrypted_payload=NULL,pending_token_hash=NULL WHERE relay_id=_relay AND status IN ('queued','running'); RETURN true; END $$;
REVOKE ALL ON FUNCTION public.revoke_ssh_relay(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_ssh_relay(uuid) TO service_role;