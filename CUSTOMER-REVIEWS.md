# Customers, human review and team access

## Who responds next

- **Autopilot** uses the approved assistant and business rules. The owner can choose automatic catalogue quotations, an approval threshold or review for every quote. Price negotiations open a separate discount review.
- **Staff review** pauses automated replies. The owner sets the inactivity period in the Inbox, initially 15 minutes. After a successful staff reply, the idle clock runs independently of the requests in the drawer. A simple acknowledgement can restart the clock. Unanswered questions, unhandled human requests, verification and delivery holds, queued sends, opt-outs and ineligible assistants prevent automatic resumption. The worker checks each minute. An authorised explicit handback can mark an ordinary message handled. It sends nothing and starts AI replies with the next eligible inbound message.
- **Staff takeover** has no timeout. Managers can take over within their assignment. The owner must enable agent takeovers first. Reassigning a request leaves the takeover holder unchanged. If the handler goes off duty or is removed, check the new owner in History.
- **Approve & send revised quote** records the owner's discount decision and sends a message referencing the original approved quote. It leaves the original quotation and ledger intact. If delivery is uncertain, check the conversation and provider status before retrying.

## How to handle an enquiry

1. Open **Customers → Needs attention** for actionable requests. **Under review** groups ongoing work, **Waiting** tracks a dependency and **Follow-ups** holds scheduled reminders. Select a request to open the Inbox review drawer. Use its Customer and History tabs to check details and activity without losing your draft.
2. Check the original message, chat history, available summary, assigned handler and any pending proposal. A conversation can have multiple requests. You can reply normally while viewing any request, including a resolved one. A general reply does not claim or complete a business request. To send a decision, choose the correct request and prepare its reply. Check the linked request before sending.
3. Send a reply while the service window is open. Outside that window, use an approved utility template with recorded permission. If a message or assignment changed, refresh and read the thread before retrying. Check uncertain sends against WhatsApp first.
4. Choose **Wait** to record who needs to respond, a reason and a local check-in time. A new customer message brings customer waits back immediately. The worker brings other waits back at their deadline. A scheduled follow-up is an internal reminder and sends nothing by itself.
5. Escalate to the owner for a decision, or ask a supervisor to reassign a request. Only the owner can approve or decline a pending business proposal. Waiting for approval on an ordinary request records a reminder. It does not create a financial approval or authorize a transaction.
6. **Resolve** records an outcome. Pending proposals and queued replies on the request block resolution. In Staff review the inactivity timer can return the conversation to Autopilot. An explicit Staff takeover persists until released. Reopen a resolved request with a reason to restore the hold and restart its clock.

A request can originate from an assistant handoff, manual chat, attachment, failed send, pending business proposal, staff entry or a high-confidence text match. A message can raise several issues. Repeated automatic matches of the same open kind share a request. The text rules cover common English phrases and can miss other wording. Use **+ Request** for anything missed. A return, discount or delivery review records work for a person. It does not change a bill, price, stock level or delivery.

## Access and routing

Solo owners need no staff setup. The owner receives work by default. The Team navigation item appears when a non-owner joins. Owners can use **Settings → Team access** to create or revoke invitations. Invitations expire after seven days. Tell the recipient to sign in with the matching verified address and accept in Workspaces. Creating an invitation does not send email.

| Role | Scope |
| --- | --- |
| Owner | All customers, settings, team access, routing policy, proposal decisions and automation resumption |
| Supervisor | All customers, workload and activity, reassignment, reports and calendar viewing. Cannot grant access or change the business routing policy |
| Agent | Assigned customers and conversations with an open request assigned to them. Can handle their own requests, add notes, escalate and set their availability |
| Existing admin | Broad operational and integration management, including bookings and reassignment. Owner decisions remain restricted. New invitations offer agent or supervisor |

Temporary cover grants access to the conversation and its context while the assignment is active. It ends when the last assigned request closes or moves away, unless the person is also the customer representative. An active takeover grants the holder continuing access to the conversation until release. Only the holder can reply during takeover. The assigned handler manages each linked request. A manager can reassign it with a reason.

**Team → Routing and escalation** sets how new customers are distributed. Owner, one dedicated employee, round robin and fewest active requests are available. Ties use the least recent allocation. Returning customers keep their representative. An available representative gets the next request first. If unavailable, the policy finds cover with the owner as fallback. A pending proposal goes to the owner.

- Changing a customer's representative leaves open requests with their current handlers. Changing a request affects that request alone.
- Busy staff keep their work. Away, leave and offline transfer open requests to the owner. Removing access also transfers customer ownership and resets a removed dedicated handler to owner routing. Availability is set manually and does not revoke access.
- Reminders default to 5 working minutes for the handler, 10 for a supervisor and 15 for the owner. The owner covers missing supervisor availability. Claims stop interim reminders. The final deadline remains. Weekly hours use the workspace time zone. Unspecified days are open. Urgent requests run continuously.
- The Customers badge and in-app notices refresh while the dashboard is open. No background push, email or staff WhatsApp alert is configured. Monitor the queue during staffed hours.
- The profile and Team activity views show membership IDs, time, changes and recorded reasons. System events can have no actor. A reply status references the initiating sender. Phone-originated messages may lack a dashboard identity. The activity history covers workflow changes, not individual page views.

## Deployment

1. Follow [README](README.md) for environment setup. Rehearse on a backed-up staging database with application migrations through `20261230184500_lead_meta_assets.sql`. Confirm each operational workspace has an active owner. Review existing admin accounts and outstanding invitations before granting access.
2. Drain old workers and coordinate the app and API cutover. Apply [20270101090000_customer_reviews.sql](supabase/migrations/20270101090000_customer_reviews.sql) once through a privileged migration connection. It changes browser grants, adds routing and review tables, and replaces team acceptance. Do not run the original schema again. Existing pending proposals and outstanding human-only chats with a customer message are backfilled. Review other historical cases manually.
3. Apply [conversation controls](supabase/migrations/20270102022952_conversation_controls.sql) after customer reviews. Then apply [independent replies and control](supabase/migrations/20270102164712_independent_chat.sql). Confirm the service role can run the control function and that the review clock runs each minute. Deploy the matching app and worker. Keep service credentials server-side. Set the same `CRON_SECRET` on both processes, set `WORKER_ORIGIN` to the trusted HTTPS app origin, and supervise `npm run worker`. The worker advances reminders, flags manual sends still queued after three minutes for reconciliation and removes expired trials. Monitor worker availability, review escalation errors, overdue counts and delivery failures.
4. Run `npm test`, `npm run typecheck`, `npm run build` and the README HTTP checks. Automated SQL tests use isolated PostgreSQL with fictional data. Use separate staging accounts for the checks below before enabling live traffic.
5. For rollback, pause sends and worker processing, preserve events and messages since cutover, then restore compatible app and database versions together or deploy a forward fix. Reconcile provider message IDs and intervening inbound events before restarting. Never blindly replay uncertain sends.

### Staging acceptance

- Try a solo workspace with a handoff, two simultaneous enquiry types, a wait, a customer reply, resolution and owner resumption. Verify the queue and conversation agree.
- Invite two agents and a supervisor. Test each policy, a busy employee, cover, removal and access from an old browser tab. Verify an unrelated agent and a second workspace cannot read a thread, notes or media by ID. Try concurrent replies and stale reassignment from two sessions.
- Verify a real controlled webhook and outbound test number, a closed service window, template consent, a failed delivery and a worker restart. Confirm a pending proposal cannot be resolved early and compare the event history with the acting membership IDs.
- Exercise working hours across a closing time. Keep the dashboard open through all three thresholds and confirm the intended staff see the alert. Check representative queue sizes and worker latency before expanding the pilot.

## HQ browser trials

New QR links last seven days. Active links can be edited, renewed for seven days from now or ended. The original rep can replace a lost link, invalidating the previous token. Only its hash is stored. Access is checked again on guest API requests. Ending a link cannot withdraw content already displayed or printed.

Use fictional details. Each visitor has a separate in-memory chat and sample checkout. The priced example, receipt, browser print and fulfilment steps are simulations. They do not create live orders, collect money or write customer conversations. The browser trial is separate from the WhatsApp test number. Chat requests have rate limits and may use the configured AI provider.
