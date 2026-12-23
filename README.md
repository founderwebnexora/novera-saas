# novera — WhatsApp AI Agent Business Suite

Commercial multi-tenant WhatsApp AI Agent dashboard built with **Next.js App Router + React + TypeScript + Tailwind CSS + Recharts**, with tenant-scoped webhook Route Handlers for Vercel and a local Node webhook listener (`server/`) for development, backed by **Supabase PostgreSQL + RLS** (`supabase/schema.sql`).

## Requirements Coverage (A–J)

- **A. Client Onboarding (`Onboarding`)**: Manual WhatsApp Cloud API credential setup (WABA ID, Phone Number ID, Meta Catalog ID, System-User Token encrypted at rest via AES-256-GCM in `server/crypto.ts`), server-side webhook verification (`server/metaWebhook.ts`), pre-activation permission checks, and an honest admin-assisted official Meta Coexistence onboarding flow.
- **B. Advanced WhatsApp Inbox (`Inbox`)**: Three-panel desktop layout with Priority / Recent / General sorting, full filter suite, customer/AI/human/mobile-echo message differentiation, product cards, order/cart payloads, internal notes, template selector, CRM intelligence drawer, and distinct `lead_stage` vs `lead_priority`.
- **C. AI/Human Collaboration Modes**: `autopilot`, `copilot` (approve/modify/reject drafts), and `human_only`, immediate takeover/return, `smb_message_echoes` mobile app echo recording & auto-handoff (testable live via **Sim Echo**), concurrency locks (`server/conversationLock.ts`), staff reassignment, and audit logs.
- **D. Product Recommendation Experience (`Catalog`)**: Meta Commerce Catalog as sole source of truth, price/category/stock filtering, 1–10 items, Single/Multi-Product interactive messages defaulting to 1 interactive message (optional 2-message detailed mode), zero invented prices/discounts/stock.
- **E. Lead Qualification (`Leads`)**: AI + tenant-defined rules, 0–100 score, distinct `lead_stage` vs `lead_priority`, explicit `Not provided` values for missing facts, manual overrides with full audit history.
- **F. Booking Engine (`Bookings`)**: Unified architecture supporting Simple (1 shared Google Calendar) and Advanced (multi-staff, multi-calendar, buffers), availability revalidation & double-booking prevention (`server/bookingEngine.ts`).
- **G. Multilingual Communication**: English (`en`), Hindi (`hi`), and Telugu (`te`) with automatic detection, preference memory, code-switching support, and approved Meta template translations outside the 24h service window.
- **H. Usage & Cost Tracking (`Usage & Cost`)**: Billing deferred, metering active. Tracks AI provider/model/input/output/reasoning tokens & cost (Novera infra) separately from Meta direct-pay messaging categories (`service` free quota vs `service` billable vs `utility` vs `marketing`) and Cloudinary storage/transformations.
- **I. Language, Timezone & Business Configuration (`Settings`)**: Languages, timezone, business hours, holidays, AI default mode & handoff rules, services & durations, staff schedules.
- **J. Commercial SaaS Readiness (`Admin & Health`)**: Superadmin tenant switching with strict RLS isolation, Owner/Admin/Agent RBAC, immutable audit logs, integration health monitoring, background job retries, error monitoring, data retention & account deletion workflows.

## Commands

```bash
npm install
npm run dev           # Start Next.js dashboard on http://localhost:3000 (rewrites /api -> :3001)
npm run server        # Start WhatsApp Webhook & Integration API server on http://localhost:3001
npm run typecheck     # TypeScript verification
npm run build         # Next.js production build
npm run start         # Start the production Next.js server
npm run server:check  # Run server-side crypto, webhook, coexistence, lock, catalog & booking checks
```

## Environment & WhatsApp Webhook Setup

1. Copy `.env.example` to `.env`. The browser needs only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Never put a Supabase secret key or Meta secret in a `NEXT_PUBLIC_` variable.
2. Set the server-only `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (`sb_secret_...`), and `TOKEN_ENCRYPTION_KEY` (32-byte hex). Retrieve the secret key from Supabase Project Settings → API Keys and keep it only in your deployment secret store or local `.env`.
3. Generate a strong `TOKEN_ENCRYPTION_KEY`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. Deploy the full Next.js app to Vercel and add `novera.webnexora.com` as its custom domain. Initially set server-only `WEBHOOK_PUBLIC_BASE_URL=https://novera.webnexora.com`; Meta callbacks use `/api/webhooks/whatsapp/<tenant-slug>` on the same deployment. If a dedicated hook hostname is preferred later, add `novera-hooks.webnexora.com` to this same Vercel project, change the variable, redeploy, then update tenant callback URLs in Meta. No separate port-3001 webhook process or tunnel is needed in production. The standalone Node server remains available for local development.
5. The initial account flow uses Supabase Auth email and password only. Configure email confirmation and SMTP in Supabase Auth before production use; add the app origin to Supabase Auth’s allowed redirect URLs.
6. Each client enters their own Meta App ID, App Secret, webhook verify token, WABA ID, phone ID, catalog ID, and system-user access token. The server checks the token and required Graph permissions, encrypts credentials, and saves them to that tenant. The client then copies the returned callback URL and verify token into **Meta Developer Console → WhatsApp → Configuration** and subscribes to `messages`. Meta must accept the challenge before webhook readiness is active.
7. Default Graph API version is `v25.0` and can be changed with `META_GRAPH_API_VERSION`.
8. Check `GET http://localhost:3001/api/health`; it returns configuration flags only.

## Current Tech Stack

- **Next.js 16** + **React 19** + **TypeScript 5.9**
- **Tailwind CSS 3.4** + **Lucide React 1.95** + **Recharts 3.11**
- **Node.js** webhook route (`src/app/api/webhooks/whatsapp/[tenantSlug]/route.ts`) with raw-body `X-Hub-Signature-256` verification and AES-256-GCM tenant-secret decryption; `server/index.ts` is the local development listener
- **Supabase PostgreSQL** multi-tenant RLS schema (`supabase/schema.sql`)
