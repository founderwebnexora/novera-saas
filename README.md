# Novera AI

A Next.js App Router application for WhatsApp business teams. Supabase handles email authentication, tenant memberships and persistent queues. The public demo includes a scripted local chat. Real WhatsApp conversations require the backend setup below.

## Run on a development machine

Use Node 22.18+ and npm. Copy `.env.example` to a private `.env` only if one does not already exist. Point browser and server Supabase settings at the same **staging** project. Populate only public values in NEXT_PUBLIC variables. Rebuild after changing them.

```sh
npm ci
npm run dev
```

Open http://localhost:3000 for the site, /demo for the preview, /signup for onboarding and /hq for staff. Run a single Next server. The former standalone server/index.ts is historical and does not implement the current workflows. The server command is now an alias for development.

## Verify

```sh
npm run typecheck
npm test
npm run build
npm start
```

In another terminal, run `npm run test:http -- http://127.0.0.1:3000`. This checks rendered page responses and anonymous access denials. The database suite runs the current schema and platform migration in an isolated PostgreSQL engine with fictional accounts and mock Auth roles. It does not use the hosted project.

## Prepare staging before cutover

1. Back up the target and rehearse restore. On a fresh project run [schema.sql](supabase/schema.sql) once. This snapshot already includes the December 23 catalogue changes. On an existing pre-catalogue project apply [the historical catalogue migration](supabase/migrations/20261223110000_meta_catalog_two_way_sync.sql) only if those changes are missing. Never replay the base schema on an existing project.
2. Apply [the platform migration](supabase/migrations/20261226193000_novera_platform.sql) once with a privileged SQL connection. The transaction replaces cross-table relationships and restricts browser writes. Resolve mismatched tenant links before retrying a failed migration. Coordinate this with the app cutover because the prototype used direct browser writes and the new APIs require the new schema.
3. Set APP_PUBLIC_URL to the canonical origin. Allow the /workspaces and /reset-password callback URLs in Supabase Auth. Enable email verification and TOTP. Create the founder through Auth and independently verify the account. Run the following once in the trusted SQL console with the actual confirmed UUID. Verify exactly one row was inserted.

```sql
insert into public.platform_staff(user_id,email,roles,founder_slot)
select id, lower(email), array['founder']::text[], 1
from auth.users
where id = '<verified-founder-uuid>'::uuid and email_confirmed_at is not null;
```

4. Sign in to /hq, enrol the authenticator and verify staff access with separate fictional sales, projects and management accounts. Only founders grant staff roles. Additional verified founders require a distinct free slot from 2 to 5 in the trusted SQL console. Customer team invitations are accepted in Workspaces by a verified matching email. They do not send an email.
5. Set TOKEN_ENCRYPTION_KEY to 32 random bytes encoded as 64 hex characters. Preserve existing keys for existing integrations. Set WEBHOOK_PUBLIC_BASE_URL to the public HTTPS app origin. Connect a test number in Settings, then verify the tenant-specific /api/webhooks/whatsapp/:tenantSlug callback. Manual credentials belong in Settings. Optional Embedded Signup also requires a configured Meta provider app, login configuration and provider secret.
6. The assistant is pinned to gpt-6-luna with reasoning disabled and no fallback. Configure OPENAI_API_KEY, per-million-token rates and a high-entropy CRON_SECRET. Keep ENABLE_AUTOPILOT false for the initial pilot. Configure a dedicated noncustomer test workspace for NOVERA_DEMO_TENANT and its digits-only NOVERA_DEMO_NUMBER. Without those values use the browser sample.
7. Run `npm run worker` on a supervised Node host using the same CRON_SECRET and a trusted WORKER_ORIGIN. The loop calls POST /api/worker with a bearer token. Each call leases one due job. Review failed and uncertain sends with the provider before retrying. Stop the worker and pause the assistant from Settings if there is a delivery issue.
8. Google Calendar is optional. Configure its client, secret and exact /api/integrations/google/callback URL. Choose a writable calendar from Settings. Novera checks for conflicts and pushes appointment changes to Google. Changes made in Google are not imported into Novera.
9. Use a controlled test number and synthetic messages for the [release checklist](REWORK.md). Verify the HTTPS proxy replaces untrusted forwarding headers, limits request sizes and applies rate limits. Review logging, retention, support contacts, regional privacy terms, provider consent and incident response before collecting customer data.

## Scope

Self-Service uses a business preview. Assisted Setup uses an owner-authorized private WhatsApp test. Only the owner can approve activation. Copilot drafts require review. Autopilot requires a separate server flag and is disabled for clinics. Staff confirm bookings and orders. Text-only utility templates support positional body fields. Subscription records are maintained manually. The two displayed prices are provisional. No payment provider runs in this app.

## Pilot controls

- Use Settings or Inbox to pause automation across a business, set hours or mark a closure. Use Take over in a conversation for a timed or indefinite handoff. After expiry, test with a new inbound message. Review outstanding drafts before sending.
- Keep WHATSAPP_VERIFIED_CATALOGS empty until Meta confirms that the catalog belongs to the connected WhatsApp business account. Each comma-separated entry uses tenantUUID:phoneNumberID:catalogID with no spaces. Verify the product feed and a test recipient before enabling native cards. Catalogue read access alone is insufficient.
- Review the [assistant instructions](src/lib/novera-ai-instructions.ts) before activating each pilot. Use only public business facts in the assistant profile. The configured provider receives limited chat history and selected profile fields. Verify provider terms and permissions before processing real conversations.
- Run npm test for offline checks. The optional paid command `node --env-file=.env --experimental-transform-types server/ai.test.mjs --live` uses fictional test cases and calls OpenAI directly. It does not send WhatsApp messages.

## Demo and catalogue operations

Use Node 24.14 or newer for the worker. ENABLE_BROWSER_DEMO=true adds a live GPT-6 Luna option to the public and sales samples. It requires NOVERA_DEMO_TENANT and OPENAI_API_KEY. The shared endpoint limits requests per IP and allows 30 browser AI requests per demo tenant per hour. The sample chat remains available without API spend. Keep all founder credentials private. Never share the founder login with a prospect.

Run `npm run catalogue:sync` for one refresh. For local scheduling only, LOCAL_CATALOGUE_SCHEDULE=true makes the supervised worker refresh on startup and every six hours. Keep this unset when using Supabase Cron. The local targets are NOVERA_DEMO_TENANT and additional explicitly approved UUIDs in CATALOGUE_SYNC_TENANTS. The automatic job upserts without deleting. Use manual sync for removal reconciliation. AI lookup excludes products older than 24 hours.

ENABLE_WHATSAPP_DEMO is separate. Keep it false until the new webhook and worker run against the same database and the matching demo number is verified. Enable on a controlled pilot first. A demo workspace is reserved for demos. Only session-bound test messages are eligible for its WhatsApp replies. This flag is independent of ordinary business autopilot.

## Hosted catalogue schedule

Apply the scheduled refresh and network restriction migrations once on a dedicated Novera database. Check the HTTPS destination in private.dispatch_catalogues before enabling a job. Register each approved workspace UUID in private.catalogue_schedule with enabled true. Schedule the SQL command below through Supabase Cron using the postgres role. The job dispatches one short-lived ticket per workspace. Only the app server can redeem it, once. A missing or expired ticket returns 401. Watch net._http_response for the request_id from private.catalogue_schedule. A completed sync returns 200. No WhatsApp messages are sent. Disable a workspace by setting enabled false.

```sql
select cron.schedule('novera-catalogues', '17 */6 * * *', 'select private.dispatch_catalogues()');
```
