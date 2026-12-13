-- Privileged integration check: every fixture and transition rolls back.
DO $$
DECLARE s uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); j uuid; claimed public.ssh_install_jobs; h text;
BEGIN
 BEGIN
  INSERT INTO public.managed_servers(id,label,provider,ipv4,status) VALUES(s,'SSH isolated fixture','test','8.8.8.8','running');
  INSERT INTO public.ssh_relays(id,name,public_key,token_hash) VALUES(r,'SSH isolated fixture','fixture',replace(gen_random_uuid()::text,'-',''));
  j:=public.enqueue_ssh_install(s,r,gen_random_uuid(),'8.8.8.8','{"ciphertext":"fixture"}'::jsonb,repeat('a',64));
  IF EXISTS(SELECT 1 FROM public.server_agents WHERE server_id=s) THEN RAISE EXCEPTION 'Token rotated too early'; END IF;
  BEGIN
   PERFORM public.enqueue_ssh_install(s,r,gen_random_uuid(),'8.8.8.8','{}'::jsonb,repeat('a',64));
   RAISE EXCEPTION USING ERRCODE='P0098',MESSAGE='Duplicate was allowed';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN NULL; END;
  SELECT * INTO claimed FROM public.claim_ssh_install(r);
  IF claimed.id<>j OR claimed.encrypted_payload IS NULL OR claimed.lease_token IS NULL THEN RAISE EXCEPTION 'Invalid claim'; END IF;
  IF EXISTS(SELECT 1 FROM public.ssh_install_jobs WHERE id=j AND encrypted_payload IS NOT NULL) THEN RAISE EXCEPTION 'Ciphertext retained after claim'; END IF;
  IF EXISTS(SELECT 1 FROM public.claim_ssh_install(r)) THEN RAISE EXCEPTION 'Claim replay allowed'; END IF;
  IF public.receipt_ssh_install(r,j,gen_random_uuid(),'installing','installer_exit_zero') THEN RAISE EXCEPTION 'Wrong lease accepted'; END IF;
  IF public.receipt_ssh_install(r,j,claimed.lease_token,'completed','installer_exit_zero') THEN RAISE EXCEPTION 'Completion before SSH accepted'; END IF;
  IF NOT public.receipt_ssh_install(r,j,claimed.lease_token,'installing','installer_exit_zero') THEN RAISE EXCEPTION 'SSH transition failed'; END IF;
  SELECT token_hash INTO h FROM public.server_agents WHERE server_id=s;
  IF h<>repeat('a',64) THEN RAISE EXCEPTION 'Token not rotated'; END IF;
  IF NOT public.receipt_ssh_install(r,j,claimed.lease_token,'completed','installer_exit_zero') THEN RAISE EXCEPTION 'Completion failed'; END IF;
  IF public.receipt_ssh_install(r,j,claimed.lease_token,'completed','installer_exit_zero') THEN RAISE EXCEPTION 'Receipt replay allowed'; END IF;
  j:=public.enqueue_ssh_install(s,r,gen_random_uuid(),'8.8.8.8','{}'::jsonb,repeat('b',64));
  PERFORM public.revoke_ssh_relay(r);
  IF EXISTS(SELECT 1 FROM public.claim_ssh_install(r)) THEN RAISE EXCEPTION 'Revoked relay claimed'; END IF;
  IF EXISTS(SELECT 1 FROM public.ssh_install_jobs WHERE id=j AND (status<>'expired' OR encrypted_payload IS NOT NULL)) THEN RAISE EXCEPTION 'Revocation did not erase request'; END IF;
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Checks passed; rollback';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.managed_servers WHERE id=s) THEN RAISE EXCEPTION 'Fixture rollback failed'; END IF;
END $$;
