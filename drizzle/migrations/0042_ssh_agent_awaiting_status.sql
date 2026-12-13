CREATE OR REPLACE FUNCTION public.receipt_ssh_install(_relay uuid,_job uuid,_lease uuid,_stage text,_code text) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$ DECLARE j public.ssh_install_jobs; BEGIN
 PERFORM 1 FROM public.ssh_relays WHERE id=_relay AND enabled FOR SHARE; IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO j FROM public.ssh_install_jobs WHERE id=_job AND relay_id=_relay AND lease_token=_lease AND status='running' AND lease_expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF _stage='installing' AND j.stage='connecting' THEN
 PERFORM 1 FROM public.managed_servers WHERE id=j.server_id AND ipv4=j.target_ip AND status<>'absent'; IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.server_agents(server_id,token_hash,status) VALUES(j.server_id,j.pending_token_hash,'awaiting') ON CONFLICT(server_id) DO UPDATE SET token_hash=excluded.token_hash,status='awaiting',last_seen=NULL,last_error=NULL;
 UPDATE public.ssh_install_jobs SET stage='installing',pending_token_hash=NULL WHERE id=j.id; RETURN true;
 ELSIF _stage='completed' AND j.stage='installing' AND _code='installer_exit_zero' THEN
 UPDATE public.ssh_install_jobs SET status='completed',stage='completed',result_code=_code,pending_token_hash=NULL,completed_at=now() WHERE id=j.id; RETURN true;
 ELSIF _stage='failed' AND _code IN ('host_key_mismatch','auth_failed','target_denied','connection_failed','installer_failed','timeout','relay_error') THEN
 UPDATE public.ssh_install_jobs SET status='failed',stage='failed',result_code=_code,pending_token_hash=NULL,completed_at=now() WHERE id=j.id; RETURN true; END IF;
 RETURN false; END $$;