<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the overview cockpit in its leaf route, with dashboard-scoped semantic CSS tokens and existing shared controls, to prevent presentation changes from altering delivery logic.
- Keep the single-page campaign studio in its existing leaf route, with section navigation, shared controls and one persistent draft; reuse the existing guarded launch panel so presentation changes never alter delivery services.
- Access control: roles live in `user_roles` (superadmin|worker); workers see only dashboard paths listed in their active `worker_tasks`, enforced by `canOpen` in `src/lib/access.ts` and the dashboard layout; why: one source for menu filtering and redirects.
- Provider credentials live in `provider_accounts` (service-role only, multi-account per provider); all provider HTTP calls go through `src/lib/providers.server.ts` adapters behind superadmin-checked server functions; why: keys never reach the browser and new providers plug in one place.
- Infrastructure pages share a task-gated read model and admin-only writes; provider inventory preserves assignments and marks missing resources rather than deleting them, so synchronization cannot silently discard configuration.
- Server-domain bindings track requested DKIM installation separately from confirmed installation; private signing keys are never exported through browser RPCs, so phase-3 agents can receive configuration without exposing keys in the UI.
- KumoMTA agents pull their server's config and DKIM keys from `/api/public/agent/*` with a per-server bearer token stored only as a SHA-256 hash; config is generated in `src/lib/kumo.server.ts`; why: servers converge without inbound access and keys never pass through browser RPCs.
- Campaign sending is a database queue: launching snapshots recipients (minus MD5 suppressions) into `campaign_messages`; agents claim batches via `claim_campaign_messages` and inject into their local KumoMTA; why: no inbound access to servers and pausing works mid-send.
- Delivery ingestion is an atomic service-role RPC scoped to the authenticated agent's server, with deduplicated events, suppression and circuit breakers; why: replayed reports cannot inflate statistics or bypass campaign protection. Local VPS log cursors advance only after acknowledgment, and SMTP delivery remains separate from injection acceptance.
- AI diagnostics use a fixed server-side skill registry, task-gated RLS reads and minimized evidence; model output never executes commands or changes infrastructure, and text proposals require explicit draft confirmation, so AI cannot bypass delivery protection or leak credentials.
- Sponsor offers belong to persistent multi-accounts; API credentials are service-role-only, while financial reads are finance-task-gated and writes superadmin-only. The deduplicated cent-based ledger separates currency, recognition and payment states; campaign eCPM uses distinct SMTP deliveries, never estimated inbox rates, so reports do not invent income or cash balances.
- Codex/VPS work communicates only via the HTTP contracts in docs/CODEX.md; why: server code and the dashboard evolve independently.
- Before any Cloudflare publish, domains self-heal their zone (matched by name across accounts) and sending IP (from a connected server); why: a stale zone or empty IP silently blocked SPF/DKIM publication.
- Inbound mail for sending domains (ISP FBL/ARF, async bounces, mailto unsubscribe) is accepted by KumoMTA, logged and dropped; the VPS events script forwards it (complaints via ingestion, mailto tokens to /api/public/unsub); why: one suppression path for every opt-out channel.

- Use the narrow nullableRpc adapter for existing PostgreSQL functions that explicitly accept SQL NULL; generated argument types omit nullability, so preserve null instead of changing defaults or editing generated clients.

- Cake sponsor sync uses an explicit reviewed HTTPS host allowlist and bounded XML reads; never log provider URLs/bodies or parser errors because the affiliate API can echo its query credentials.
- New Cake offers remain paused without a campaign tracking link; refresh preserves approved links, creatives and activation, and never treats preview links as sending URLs.
- The seeded cx3 account uses CX3_CAKE_API_KEY server-side as a fallback to its per-account credential; the binding is scoped to its account ID so other sponsors cannot reuse it.
- Cake daily reports are upserted by account/offer/date in sponsor_daily_stats, separate from finance_entries; never sum reports with S2S conversions or infer paid status from reported revenue.
- Cake creatives are downloaded only from the reviewed HTTPS dc.ashx host with bounded ZIP/HTML decoding; readiness requires an approved campaign, email permission, HTML and an affiliate link, and activation remains explicit.
- Resolve sponsor macros only after the public click handler verifies the literal campaign link; preserve independent click IDs and encode each macro value so recipient data cannot change the destination.
- Sponsor revenue reporting lives under the finance access area with full-width stacked panels; the portal button is navigation, never a simulated authenticated session.
- Creative ZIP images are stored privately and served as public marketing imagery only when referenced by an offer HTML; reject non-raster MIME signatures, arbitrary paths, and archives with missing images.

- Keep the sponsor catalog and revenue pages in the dashboard theme with account-scoped URL filters and a local wrapping table; why: driver badges and compact offer models must not alter shared tables or delivery rules.

- Driver workspaces reuse shared catalog/revenue components under templates and finance leaf paths; why: existing worker task gates remain intact and account data never crosses drivers.
- TUNE/Affise adapters use bounded HTTPS affiliate calls and per-account credentials; auto activation applies only to new verified, email-approved offers with creative and tracking, while user pauses survive refresh.
- Sponsor campaign tracking views leave recipient email and independent click IDs unresolved until verified public clicks; why: previews must not expose recipients or invent attribution.
- Sent campaign journeys use a service-role-only aggregate RPC behind a superadmin check, with paginated recipients and bounded SMTP events; why: complete totals must not require loading the full audience or exposing private recipient data.

- Operational automation uses event-driven `autopilot_observations`/`autopilot_states`, existing injection permits and provider holds; no LLM may execute or override delivery decisions, because safety must be auditable and fail closed.
- Autonomous warmup uses the stored measured day and source-attributed SMTP evidence, never elapsed-time catch-up; generate each source's own pacing cap so pool totals cannot inflate an individual IP's limit.
- Sponsor yield is a same-currency recommendation using campaign-attributed approved ledger revenue and distinct SMTP deliveries, never daily-report sums or live offer substitution, to preserve attribution and approved creative integrity.
- DNSBL unknown/refused responses never authorize quarantine release; shared scanners stay in server-only helpers, to prevent false recovery and server-function boundary leaks.
- The single-page installer remains under the servers access area and reuses guarded declaration, domain bindings and token issuance; command preparation is never reported as remote installation, and reinstallation explicitly confirms token invalidation.
- Fotbo uses bounded App-Token requests and documented inventory fields, never follows provider pagination URLs, and keeps purchase disabled until account-tested pricing/create response contracts exist; unknown prices and floating-IP PTR APIs must not be presented as primary-IP purchase/PTR support.

- VPS probes use scoped leases and an owned tester; never app TCP or inferred provider closure.
- Daily SQL reports deduplicate messages, persist once per Paris date and gate UTC slots; notifications are requests only.
- Yield previews respect source/ISP caps; activation needs evidence and approved multi-offer campaigns.

