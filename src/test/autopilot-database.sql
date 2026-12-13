-- Run with privileged Lovable Cloud tooling. Every fixture is rolled back in a subtransaction.
DO $$
DECLARE srv uuid:=gen_random_uuid(); camp uuid:=gen_random_uuid(); msg uuid:=gen_random_uuid(); ip uuid:=gen_random_uuid(); plan uuid:=gen_random_uuid(); i integer; v text; n integer;
BEGIN
 BEGIN
  INSERT INTO public.managed_servers(id,provider,label,status) VALUES(srv,'linode','autopilot isolated test','absent');
  INSERT INTO public.campaigns(id,name,from_name,from_email,subject,html,status,server_ids) VALUES(camp,'autopilot isolated test','Test','test@example.invalid','Test','<p>Isolated database test</p>','queued',ARRAY[srv]);
  INSERT INTO public.server_ips(id,server_id,address,family,active) VALUES(ip,srv,'192.0.2.250',4,true);
  INSERT INTO public.warmup_plans(id,ip_id,isp,daily_limits,current_day,status,autonomous,evaluated_at) VALUES(plan,ip,'Gmail',ARRAY[20,40,80],1,'active',true,now()-interval '25 hours');
  FOR i IN 1..20 LOOP
   msg:=gen_random_uuid();
   INSERT INTO public.campaign_messages(id,campaign_id,email,server_id) VALUES(msg,camp,'test-'||i||'@gmail.com',srv);
   INSERT INTO public.delivery_events(server_id,event_key,message_id,campaign_id,campaign_name,recipient,isp,event_type,smtp_code,occurred_at)
    VALUES(srv,'delivered-'||i,msg,camp,'test','test-'||i||'@gmail.com','Gmail','delivered',250,now()-interval '1 hour');
   UPDATE public.delivery_events SET source_ipv4='192.0.2.250' WHERE server_id=srv AND event_key='delivered-'||i;
  END LOOP;
  SELECT sample_size INTO n FROM public.autopilot_states WHERE campaign_id=camp AND provider='Gmail';
  IF n<>20 THEN RAISE EXCEPTION 'Distinct message observation failed'; END IF;
  PERFORM public.evaluate_autonomous_warmup(srv);
  SELECT current_day INTO n FROM public.warmup_plans WHERE id=plan;
  IF n<>2 THEN RAISE EXCEPTION 'Attributed warmup progression failed'; END IF;
  INSERT INTO public.delivery_events(server_id,event_key,message_id,campaign_id,campaign_name,recipient,isp,event_type,smtp_code,occurred_at)
    VALUES(srv,'retry',msg,camp,'test','test-20@gmail.com','Gmail','deferred',451,now());
  SELECT sample_size INTO n FROM public.autopilot_states WHERE campaign_id=camp AND provider='Gmail';
  IF n<>20 THEN RAISE EXCEPTION 'Repeated event inflated sample'; END IF;
  INSERT INTO public.delivery_events(server_id,event_key,message_id,campaign_id,campaign_name,recipient,isp,event_type,occurred_at)
    VALUES(srv,'complaint',msg,camp,'test','test-20@gmail.com','Gmail','complaint',now());
  SELECT status INTO v FROM public.campaigns WHERE id=camp;
  IF v<>'paused' THEN RAISE EXCEPTION 'Complaint did not stop campaign'; END IF;
  SELECT decision INTO v FROM public.autopilot_states WHERE campaign_id=camp AND provider='Gmail';
  IF v<>'hold' THEN RAISE EXCEPTION 'Protective hold not recorded'; END IF;
  RAISE EXCEPTION USING ERRCODE='P0099',MESSAGE='Tests passed; roll back fixtures';
 EXCEPTION WHEN SQLSTATE 'P0099' THEN NULL;
 END;
 IF EXISTS(SELECT 1 FROM public.managed_servers WHERE id=srv) THEN RAISE EXCEPTION 'Fixture rollback failed'; END IF;
END $$;
