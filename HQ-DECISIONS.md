# Novera HQ decision record

This record covers the founder dashboard and the sales demo. The live team directory in Employees & access is the source of truth for people and email addresses. No credentials, private demo links or authenticator material belong in this file.

## Access

- The original business owner account is a customer only. It keeps its business workspace, inbox, WhatsApp integration and catalogue. Staff access is separate.
- Five confirmed accounts occupy the founder slots. Their responsibilities are one manager, one social media handler and three sales leads. These titles describe work assignments. They all have founder permissions.
- Only the designated manager founder can see Security & audit. The confirmed company-domain account was selected over the different Gmail address initially mentioned. The database permits at most one audit reader. The HQ server checks verified identity, staff status, founder role and the audit flag before fetching audit records. Changing a display name or a title never grants access.
- During the trial, HQ accepts single-factor staff sessions by default. Set HQ_REQUIRE_MFA=true on the server and redeploy to require an authenticator for HQ again, including existing single-factor sessions. Keep enrolled factors for recovery. Never share a setup QR, key or verification code.
- Management covers business oversight, subscriptions, usage, integration checks and support. Sales staff work with assigned leads, follow-ups and demos. Project staff handle assigned onboarding within their access window. Only founders can administer ordinary staff permissions. Founder appointments and audit designation are protected database changes.
- HQ access does not confer membership of every customer's private inbox. Maintain tenant isolation.

## Navigation and design

- Keep the client dashboard separate. The shared HQ shell stays mounted between screens, keeps the current account in memory and refreshes after changes, on return to the tab, periodically and on demand. The API checks each protected request. No client permission cache grants access.
- Use the monochrome wordmark, white default, optional dark theme, high contrast labels and green active states. Mobile uses a compact menu. Desktop has a persistent rail and sign out at the bottom.
- Company overview contains business and plan totals, indicative revenue, pipeline and founder shortcuts.
- Businesses includes support. Sales groups overview, leads, launch demo, follow-ups, conversions and client onboarding. Testing and approvals live inside onboarding.
- Subscriptions & usage groups plan records and estimated costs. Payment collection and Google Calendar remain separate future work.
- Integration health reports the last stored WhatsApp connection and incoming webhook status. Historical job failures are separate from connectivity. It is not a real-time test of Meta. Counts use up to 1,000 loaded records per source.
- Employees & access includes pending requests. Staff without roster access can request roles. Security & audit is the seventh section only for the designated founder. Everyone else with founder access has six.

## Demonstration workflow

1. Open Sales → Launch demo, optionally from an existing lead. A new prospect needs no lead record.
2. Choose Retail, Clinic, Restaurant, Online store, Salon, Services, Education, Real estate or Other. Clinic is general. Each industry starts with editable example offers and specific conversation guidance.
3. Enter the business name and location. Replace the sample products, services and prices where needed. Choose English, Hindi or Telugu. Hours are illustrative.
4. Start the demo. Share the QR or copy the private link. A prospect opens a WhatsApp-style browser chat directly on their phone. Keep the signed-in HQ device with the representative.
5. Each browser has its own conversation. The assistant receives the business brief and up to ten previous messages. It uses GPT-6 Luna with platform safeguards. No WhatsApp API, customer login, real appointments, payments, or client catalogue access are needed.
6. End the demo to invalidate the link. Anyone with the link can use it while active. Links expire after 15 minutes and allow up to 15 questions across devices. Additional provider and rate limits apply. An unused expired setup is removed on the next launch. Do not enter private information.
7. The server stores a hash of the link token, the brief, staff reference, optional lead and expiry. Chat history stays in the current browser's memory and is submitted for replies. Separate staff usage rows keep demo costs out of customer billing. Lead-linked launches create sales activity.

## Sales ownership and demo enrichment

- Sales overview gives founders a shared list with filters for leads, follow-ups, conversions and onboarding. Personal screens default to Created by me. Assigned to me follows current lead ownership and includes assigned onboarding projects. Existing staff restrictions remain in force.
- Each lead shows creator, current assignee and closer. The person marking a win earns the closure credit. Editing a won record retains it. Existing attribution is preserved. Performance comparisons stay hidden and the underlying activity records remain available.
- Use gpt-6-luna throughout. Before starting a demo, optionally look up a public business by name, location and industry. Review the linked sources and explicitly approve notes. No private lead contact fields or price list go to the search tool.
- Generate an editable simulation from a few starting items. Target 22 additional offers and 22 FAQs with hours, policies, recommendations, process and callback guidance. Check generated details before sharing. Original items and prices take priority. The quick launch still works without generation.
- Store the reviewed profile with the temporary QR session, separate from client data. No permanent sales catalogue is created. Limit each staff member to six lookups and twelve generations per hour. Track staff preview token use separately. Search fees may apply in addition.

## Demo conversation policy

- HQ and QR chats, the public AI demo and explicitly tagged WhatsApp simulations use a reply-only Luna path. Clarify ambiguous messages, recommend suitable options and arrange a simulated visit or callback. A request for a person prompts a preferred time. High-value enquiries stay in the conversation.
- Keep greetings, wishes and religious or celebratory messages out of replies. No real payments, appointments, contacts or escalation. Live workspaces and owner tests retain their existing safeguards and action rules.

## Review checklist

- Sign in as a verified founder and switch sections, including back and forward. Confirm the correct audit visibility and readable light and dark forms on mobile and desktop.
- Test an unassigned sales user and a project-only user. Check expired staff access and MFA rejection on a fresh login.
- Scan a new demo on a second device, confirm its name and location, ask about a custom price and end the demo. The old link must reject new requests.
- Run npm test and npm run build. The optional live preview test uses fictional inputs and consumes provider tokens. Keep all keys server-side.

## Founder training and Meta handoff
- Sales can record a public Facebook Page link or ID, a separate WhatsApp number, account readiness and asset IDs. Leave unknowns blank. Never enter credentials. These fields document existing assets and grant no Meta access.
- Demo 1, Demo 2 and Demo 3 are fictional training records in live sales totals. Do not contact them or mark them won.
- /founders-manual is public and excluded from indexing by request to crawlers. Use reviewed training screenshots only. Keep staff identities, links to active demos, customer details and secrets out of the guide.
