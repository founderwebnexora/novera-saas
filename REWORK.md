# Novera release checklist

Preserve the original wordmark and tenant data. Defer the icon. Never send a live message or collect payment during local verification.

1. Inventory existing auth, migrations, webhooks, Inbox, Catalogue, and prototype-only paths. Verify the installed Next.js conventions.
2. Replace root redirect with an accessible, responsive site. Keep one agent-first demo for inbound visitors and attributed sales sessions.
3. Keep Supabase email auth. Add dedicated account screens, workspace selection, resumable industry onboarding, two service options, editable knowledge, assistant testing and owner-controlled activation.
4. Restrict database privileges and enforce tenant relationships. Separate HQ roles from customer roles. Test cross-workspace denial with fictional data.
5. Preserve verified WhatsApp setup, human replies and catalogue workflows. Add durable job processing, takeover, scoped knowledge, suggestions, private tests and gated automation.
6. Refine six business areas, native bookings, operational reporting, settings and failure states.
7. Deliver internal sales, enquiries, demos, handoffs, implementation projects, subscription tracking, access approvals and operational views.
8. Verify routes, styling, build, TypeScript, server checks, database migrations, critical flows and release dependencies. Record outcomes and outstanding external setup.

## Local review completed

- [x] Installed Next.js App Router guides reviewed. Public pages, auth entry points, business dashboard, HQ and APIs run from the same Next application.
- [x] The wordmark is live text. Typography, animated linework and chat controls supply the artwork. No new icon or photography. Public demo chat and the interactive product tour work without a provider.
- [x] Implemented email auth, six onboarding steps, nine industry scenarios, two plans and six workspace areas. WhatsApp setup follows the business profile. Self-Service supports a private dashboard preview. Assisted Setup uses a time-limited, single-sender WhatsApp test.
- [x] Added sales activity, assigned lead queues, referrals, demos, assisted projects, support and management views. Staff require MFA and founder-issued roles.
- [x] Added service-only database functions, scoped foreign keys, RLS changes, worker leases, revision approval and send reservations.
- [x] TypeScript, production build, webhook checks, isolated PostgreSQL tests and 30 HTTP page checks passed. The unknown route returned 404. Six protected API checks returned 401. Browser checks covered desktop and mobile public layouts, sign-in entry, industry selection, sample chat and tour interactions.

## Required before a live release

- [ ] Rehearse backup, migration and restore with a staging copy. Follow [the runbook](README.md). The hosted migration was applied by the owner. Verify restore separately.
- [ ] Verify real Supabase email confirmation, recovery, multiple workspace selection, invitation acceptance and revocation. Confirm the same email across businesses cannot read another tenant's contacts, calendars, knowledge or messages without membership.
- [ ] The verified owner has founder access. Enrol TOTP and test, sales assignment, transfer, assisted handoff, expiry, revocation and management views with separate test accounts. Check no staff role grants automatic access to private conversations.
- [ ] Configure dedicated demo and test numbers, webhook HTTPS verification, scheduled worker and provider rates. Test one controlled conversation from receipt to Copilot review. Validate handoff, private sender restriction, opt-out, duplicate webhook, delivery failure, window expiry, rate limits and recovery. Keep automatic sending disabled through the pilot.
- [ ] Validate manual Meta connection, optional Embedded Signup, catalogue, approved utility templates and optional Google Calendar with provider test accounts. The local suite does not certify external delivery or model quality.
- [ ] Confirm prices, plan terms, data handling, consent, retention and monitoring. Subscription changes currently record manual billing events only. Approve and integrate a payment provider before automatic collection.
- [ ] Load-test polling and worker throughput. The UI currently shows bounded recent records, including 50 inbox threads, 300 messages per thread and up to 1,000 records per HQ source. Add pagination before exceeding these limits. Check product search quality beyond the first 12 ranked matches. Booking and order requests require staff confirmation.

## Integration verification update

- Verified role scopes with simulated identities and checked worker behavior with simulated Meta delivery. Rendered the inbox, settings, company overview, sales, employee access and onboarding with synthetic records at phone and desktop widths. HQ uses a mobile section selector and a desktop sidebar.
- Six fictional assistant scenarios passed the live model smoke suite. Repeat after material instruction changes. The database and WhatsApp delivery were simulated for those scenarios.
- On 27 December the hosted migration and founder grant were verified. Meta denied automatic discovery for this SMB account. Direct catalogue sync and product lookup succeeded. Keep native cards gated pending a test recipient.

## Demo cutover

- [x] Verified one connected workspace and its Meta number. Configured the demo profile with simulated retail hours. The pending plan has no billing. Public simulations use fictional data and never expose the account login.
- [x] Two successful syncs preserved one product. A GPT-6 Luna test selected its correct SKU and price. The sample catalogue lives separately in business.ts.
- [x] Local and hosted handlers accepted signed empty events. Meta's active messages callback matches the saved HTTPS origin. The prior tunnel setting was stale.
- [ ] Deploy this build to the existing hosting project. At review time the public demo and demo API returned 404. Confirm the correct production environment and Supabase redirect allowlist. Do not reapply the migration or founder grant.
- [ ] Configure a supervised worker. Verify the real WhatsApp sender, number, signed inbound events, duplicate receipt, expiry, handoff and actual delivery using a controlled test before launching WhatsApp demos.
