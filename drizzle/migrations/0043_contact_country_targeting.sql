ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS country_code text, ADD COLUMN IF NOT EXISTS country_seen_at timestamptz;
ALTER TABLE public.contacts ADD CONSTRAINT contacts_country_code_format CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$');
CREATE INDEX IF NOT EXISTS contacts_list_country_idx ON public.contacts (list_id, country_code);
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS target_countries text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.campaigns ADD CONSTRAINT campaigns_target_countries_format CHECK (cardinality(target_countries) <= 30 AND array_to_string(target_countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$');
ALTER TABLE public.campaign_exclusions DROP CONSTRAINT campaign_exclusions_reason_check;
ALTER TABLE public.campaign_exclusions ADD CONSTRAINT campaign_exclusions_reason_check CHECK (reason = ANY (ARRAY['segment','suppression','format','invalid_address','role_address','domain_typo','inactive','purchased','brand_block','dns_unavailable','country']));