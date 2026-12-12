ALTER TABLE public.sponsor_accounts DROP CONSTRAINT sponsor_accounts_provider_check;
ALTER TABLE public.sponsor_accounts ADD CONSTRAINT sponsor_accounts_provider_check CHECK (provider IN ('manual','everflow','cake','tune','affise'));
ALTER TABLE public.sponsor_accounts ADD COLUMN network_id text NOT NULL DEFAULT '', ADD COLUMN auto_activate_imports boolean NOT NULL DEFAULT false;
ALTER TABLE public.sponsor_offers ADD COLUMN network_approved boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.sponsor_daily_stats.cake_offer_id IS 'External offer identifier for the account provider (Cake, TUNE, Affise or Everflow); retained name for compatibility.';