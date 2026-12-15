# Delivery management

- Delivery management leaf pages share `delivery-workspace` and the servers task area; why: one inventory and permissions across installers, interfaces and status.
- MTA profiles are validated finite data, compiled as additional per-source ceilings below warmup/ISP limits; why: editable settings never execute Lua or override protection.
- Server operations use scoped expiring leases and fixed diagnostic/inventory/reload actions; why: no browser SSH shell, secret output or falsely confirmed installation.
- SMTP/API credentials stay service-role-only and configured is not verified; why: storing a connection must not silently enable campaign delivery.

- SSH bootstrap uses scoped sealed jobs, owned IPs and pinned keys; no arbitrary commands or inferred agent health, to protect root access.
- Email API "Tester la connexion" uses read-only provider endpoints and only marks credentials verified; why: a passing check must never route campaigns.
- Fotbo power/rebuild/console/PTR actions go through `fotbo.functions.ts` (superadmin, synced Fotbo servers only, explicit confirm); rebuild never claims the agent is reinstalled, because the disk is erased.

- Operational preflight is shared by the checklist, draft audit and campaign launch; unknown PTR/HTTPS/provider state blocks launch, and probes use owned public source IPs without recipient tokens, to prevent stale approvals or synthetic clicks.

- The reviewed provider directory is a finite capability matrix separate from enabled account adapters; documentary SMTP policies never authorize injection, and leased prefixes never imply routed VPS IPs, to avoid false integrations and network readiness.
- Provider capability metadata lives in `provider-settings.ts`; read-only adapters use fixed HTTPS hosts, bounded pagination/bodies and account-owned zone checks in `provider-read.server.ts`. Credential replacement verifies before saving, so partial API access cannot imply purchase, DNS automation or SMTP permission.
- The hourly incident job also runs a PTR/FCrDNS watch and DNSBL sweep; only confirmed DNS answers quarantine or release, and a PTR release never lifts a blacklist quarantine, so DNS outages cannot reopen sending.
- Contact country is set only from verified clicks; X-Forwarded-For is trusted only when the connecting IP is a managed server (Caddy relay), via `geo-targeting.server.ts`; why: opens come from image proxies and direct callers can spoof headers.
- Studio pacing (rate, batch, pause) is compiled at launch into each message's available_at via `campaign-pacing.ts`, never into server config; why: campaign limits can only slow sending, never bypass warm-up/ISP caps.
- Studio queue status uses scoped exact head counts and recent agent heartbeats behind the existing superadmin delivery gate; why: no sampled totals, recipient exposure or false local-spool health.
- Sponsor menus use approved_subjects/approved_from_lines; AI reviews load account-scoped sponsor rules server-side and require explicit sponsor confirmation for new variants, because an attractive suggestion is not network approval or a Gmail placement prediction.
- Creative image recovery uses bounded raster downloads from configured reviewed hosts and private Cloud storage; rebranding requires an owned tracking host returning exact stored bytes, because DNS configuration alone cannot prove image hosting.

- Self-hosted Supabase migration clients use only the owner's endpoint and SELF_HOSTED_SUPABASE_SERVICE_ROLE_KEY; never fall back to Cloud credentials. Active application imports use the self-hosted clients and session middleware together; generated Cloud modules stay untouched, to avoid split databases and lost access.
- AI diagnosis and subject generation are disabled at their server helpers until the owner chooses an independent AI provider; never substitute a fabricated analysis or call Lovable AI.

- HappyDeliver uses fixed-host Basic API calls with bounded responses and native 0–100 scores; use manual redirects and reject every 3xx without following, to protect credentials and support Workers without extra flags. Legacy IMAP placement stays unconfigured because a technical report never measures inbox placement. No Supabase schema or report persistence is added.
