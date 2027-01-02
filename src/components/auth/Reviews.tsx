'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  ArrowUpRight,
  ArrowLeft,
  Headphones,
  History as Past,
  UserPlus,
  Hourglass,
  CalendarClock,
  Inbox as Tray,
  ListFilter,
  UserCheck,
  BellRing,
  ChevronRight,
  Clock3,
  ContactRound,
  Plus,
  Search,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { api, issue } from '../../lib/api';
import { Slide } from './Inbox';
import './reviews.css';
import './workspace.css';

type Member = { code?: string; id: string; name: string; role: string; duty: string; load: number };
export type Review = {
  id: string;
  conversation_id: string;
  assigned_to: string;
  claimed_by?: string;
  priority: string;
  state: string;
  kind: string;
  reason: string;
  original?: string;
  source_id?: string;
  sent_at?: string;
  created_at: string;
  due_at: string;
  revision: number;
  handler: string;
  full_name: string;
  outcome: string;
  escalation: number;
  proposal_id?: string;
  decision_state?: 'pending' | 'approved' | 'declined' | 'expired';
  decision_time?: string;
  decision_maker?: string;
  decision_note?: string;
  decision?: 'approved' | 'declined';
  first_reply_at?: string;
};
type Setup = {
  local?: boolean;
  tenantId: string;
  memberId: string;
  owner: boolean;
  supervisor: boolean;
  hasTeam: boolean;
};
type Customer = {
  id: string;
  full_name: string;
  wa_id: string;
  last_message_at: string;
  last_message_preview: string;
  lead_stage: string;
  mode: string;
  takeover_by?: string;
  needs_response: boolean;
  representative: string;
  assigned_member_id: string;
  ai_summary: string;
  created_at: string;
  tags: string[];
};
type Entry = {
  id: number;
  actor_id: string;
  event: string;
  created_at: string;
  details: Record<string, any>;
};
type Page = {
  alert?: { request: string; thread: string; level: number; kind: string; revision: number; state: string };
  notes?: { id: string; content: string; author_member_id: string; created_at: string }[];
  bookings?: { id: string; starts_at: string; status: string }[];
  rows: (Review | Customer)[];
  staff: Member[];
  events: Entry[];
  customer: Customer;
  reviews: Review[];
  total: number;
  count: number;
  waiting: number;
  reviewing: number;
  attention: number;
  scheduled: number;
  queue: Review[];
  mine: number;
  policy: any;
  alerts: number;
};
const label = (s: string) =>
  s === 'waiting_follow_up' ? 'Scheduled' : s?.replaceAll('_', ' ').replace(/^./, (x) => x.toUpperCase());
const time = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const initials = (s: string) =>
  s
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
const staffName = (staff: Member[], id: string) =>
  staff?.find((s) => s.id === id)?.name || id?.slice(0, 8) || 'System';
const link = (w: string, t: string, r?: string) =>
  '/app/inbox?workspace=' + w + '&thread=' + t + (r ? '&review=' + r : '');
const kinds = [
  'verification',
  'human',
  'discount',
  'return',
  'exchange',
  'complaint',
  'payment',
  'refund',
  'quotation',
  'billing',
  'booking',
  'delivery',
  'order',
  'follow_up',
];
const filters = {
  all: 'All customers',
  queue: 'Needs attention',
  reviewing: 'Under review',
  waiting: 'Waiting',
  follow_up: 'Follow-ups',
  new: 'New leads',
  mine: 'My customers',
  assigned: 'My requests',
  inactive: 'Inactive',
  resolved: 'Resolved',
};
const menuIcons = [
  UsersRound,
  BellRing,
  Headphones,
  Hourglass,
  CalendarClock,
  UserPlus,
  UserRound,
  Tray,
  UserCheck,
  Past,
];
function usePage(tenantId: string, section: string, offset = 0, search = '', thread = '', scope = '') {
  const [snapshot, set] = useState<{ key: string; page: Page; at: string }>(),
    [error, warn] = useState(''),
    [seq, reload] = useState(0);
  const key = JSON.stringify([tenantId, section, offset, search, thread, scope]);
  useEffect(() => {
    let active = true,
      timer: number;
    async function load() {
      try {
        const page = await api<Page>('reviews', {
          tenantId,
          action: 'list',
          section,
          offset,
          search,
          thread,
          scope,
        });
        if (active) {
          set({ key, page, at: new Date().toLocaleTimeString() });
          warn('');
        }
      } catch (e) {
        if (active) warn(issue(e));
      } finally {
        if (active) timer = window.setTimeout(load, section === 'team' ? 30000 : 12000);
      }
    }
    const refresh = () => reload((n) => n + 1);
    window.addEventListener('novera:review', refresh);
    timer = window.setTimeout(load, search ? 250 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('novera:review', refresh);
    };
  }, [key, seq]);
  const page = snapshot?.key === key ? snapshot.page : undefined;
  return { page, error, retry: () => reload((n) => n + 1), at: snapshot?.at };
}
export function useReviews(tenantId: string) {
  const { page, error } = usePage(tenantId, 'badge');
  const alert = page?.alert;
  const count = page?.attention ?? page?.count ?? 0;
  const text = alert
    ? (alert.level >= 2 ? 'Escalation' : alert.level === 1 ? 'Reminder' : 'Review') +
      ' · ' +
      label(alert.kind)
    : '';
  return {
    badge:
      !error && !count ? null : (
        <b className="rvBadge" title={error || count + ' requests to review'}>
          {error ? '!' : count > 99 ? '99+' : count}
        </b>
      ),
    notice: alert ? (
      <a
        className="rvNotice"
        href={link(tenantId, alert.thread, alert.request)}
        aria-label={text}
        title={text}
      >
        <BellRing size={16} />
        <span aria-live="polite">{text}</span>
      </a>
    ) : null,
  };
}
function State({ result }: { result: ReturnType<typeof usePage> }) {
  return result.error ? (
    <p role="alert" className="rvError">
      {result.error} {result.at && 'Last updated ' + result.at + '. '}
      <button className="link" onClick={result.retry}>
        Retry
      </button>
    </p>
  ) : !result.page ? (
    <p role="status">Loading…</p>
  ) : null;
}
function RequestRow({ r, w }: { r: Review; w: string }) {
  const late = r.state !== 'resolved' && Date.parse(r.due_at) < Date.now();
  return (
    <Link className="rvRow" href={link(w, r.conversation_id, r.id)}>
      <span className="rvFace">{initials(r.full_name)}</span>
      <span className="rvCopy">
        <strong>{r.full_name}</strong>
        <small>
          {label(r.kind)} · {r.outcome || (r.decision ? label(r.decision) + ' by owner' : r.reason)}
        </small>
      </span>
      <span className="rvStatus">
        <span className={late || r.priority === 'urgent' ? 'rvHot' : 'rvPill'}>
          {r.state === 'resolved'
            ? 'Resolved'
            : r.escalation >= 3
              ? 'Owner alerted'
              : r.escalation === 2
                ? 'Supervisor alerted'
                : r.priority === 'urgent'
                  ? 'Urgent'
                  : r.escalation === 1
                    ? 'Reminder'
                    : label(r.state)}
        </span>
        <small>
          Handler · {r.handler}{' '}
          {r.state !== 'resolved' && ' · ' + (late ? 'Overdue ' : 'Due ') + time(r.due_at)}
        </small>
      </span>
      <ArrowUpRight size={17} aria-label="Open chat" />
    </Link>
  );
}
function command(tenantId: string, body: object) {
  return api('reviews', { tenantId, ...body }).then((result) => {
    window.dispatchEvent(new Event('novera:review'));
    return result;
  });
}
function Reason({ action }: { action: string }) {
  return (
    <label>
      {action === 'discount_decision'
        ? 'Exact terms or reason for declining'
        : action === 'resolve'
          ? 'Outcome and customer follow-up'
          : action === 'create'
            ? 'What needs attention?'
            : 'Reason'}
      <textarea name="note" required maxLength={500} rows={2} />
    </label>
  );
}
function TeamSelect({ staff, initial }: { staff: Member[]; initial?: string }) {
  return (
    <label>
      Assign to
      <select name="target" required defaultValue={initial || ''}>
        <option value="">Choose someone</option>
        {staff.map((s) => (
          <option key={s.id} disabled={s.duty !== 'available' && s.role !== 'owner'} value={s.id}>
            {s.name} · {s.duty} · {s.id.slice(0, 6)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function ReviewForm({
  setup,
  thread,
  review,
  staff,
  done,
  action,
  previous,
}: {
  setup: Setup;
  thread: string;
  review?: Review;
  staff: Member[];
  done: (id?: string) => void;
  action: string;
  previous?: string;
}) {
  const [kind, choose] = useState('verification'),
    [busy, wait] = useState(false),
    [error, warn] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    wait(true);
    warn('');
    try {
      const result = await command(setup.tenantId, {
        ...fields,
        action,
        thread,
        request: review?.id,
        previous,
        revision: review?.revision,
        until: fields.until ? new Date(String(fields.until)).toISOString() : undefined,
      });
      done(result.request);
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
    }
  }
  return (
    <form className="rvForm" onSubmit={submit}>
      {action === 'discount_decision' && (
        <>
          <p>{review?.original || review?.reason}</p>
          <label>
            Owner decision
            <select name="decision" required defaultValue="">
              <option value="" disabled>
                Choose a decision
              </option>
              <option value="approved">Approve discount</option>
              <option value="declined">Decline discount</option>
            </select>
          </label>
          <small>
            Your decision and staff ID will be recorded. Prices stay unchanged. Reply separately to inform the
            customer.
          </small>
        </>
      )}
      {action === 'create' && (
        <>
          <label>
            Request type
            <select name="kind" value={kind} onChange={(e) => choose(e.target.value)}>
              {kinds.map((k) => (
                <option value={k} key={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
          {kind !== 'follow_up' && (
            <label>
              Priority
              <select name="priority">
                <option value="normal">Normal</option>
                <option value="urgent">Urgent · outside work hours too</option>
              </select>
            </label>
          )}
        </>
      )}
      {action === 'wait' && (
        <label>
          Waiting for
          <select name="state">
            <option value="waiting_customer">Customer</option>
            <option value="waiting_provider">Provider</option>
            <option value="waiting_approval">Approval</option>
          </select>
        </label>
      )}
      {(action === 'wait' || kind === 'follow_up') && (
        <label>
          Check again at · your local time
          <input type="datetime-local" name="until" required />
        </label>
      )}
      {['assign', 'reassign'].includes(action) && <TeamSelect staff={staff} />}
      <Reason action={action} />
      <small>
        {action === 'assign'
          ? 'Changes the permanent representative. Open requests keep their handlers.'
          : action === 'reassign'
            ? 'Changes this request only. The new handler can access this conversation.'
            : action === 'resolve'
              ? 'Closes this request. Temporary review can end after inactivity. Takeover stays active.'
              : action === 'create' && kind !== 'follow_up'
                ? 'Creating a review pauses automated replies.'
                : 'Internal only. No WhatsApp message will be sent.'}
      </small>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="btn small">
        {busy ? 'Saving…' : action === 'discount_decision' ? 'Record decision' : label(action)}
      </button>
    </form>
  );
}
const titles: Record<string, string> = {
  create: 'New request',
  wait: 'Set next check',
  resolve: 'Resolve request',
  assign: 'Change representative',
  reassign: 'Change handler',
  reopen: 'Reopen request',
  escalate: 'Send to owner',
  discount_decision: 'Review discount',
};
export function ReviewPanel({
  setup,
  thread,
  all,
  staff,
  selected,
  select,
  refresh,
  summary,
  sourceVisible,
}: {
  setup: Setup;
  thread: string;
  all: Review[];
  staff: Member[];
  selected?: Review;
  select: (id: string) => void;
  refresh: () => void;
  summary: string;
  sourceVisible: boolean;
}) {
  const [form, show] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const r = selected,
    mine = r?.assigned_to === setup.memberId,
    closed = r?.state === 'resolved';
  const [snapshot, lock] = useState<Review>();
  const [more, expand] = useState('');
  const pendingDiscount = r?.kind === 'discount' && !r.proposal_id && !r.decision_state && !closed;
  const handler = r && (mine ? 'you' : r.handler || staffName(staff, r.assigned_to));
  const decided = r?.decision_state === 'approved' || r?.decision_state === 'declined';
  const open = (key: string) => {
    lock(r);
    show(key);
  };
  const action = async (op: string) => {
    if (busy) return;
    wait(true);
    warn('');
    try {
      await command(setup.tenantId, { action: op, request: r?.id, thread, revision: r?.revision });
      refresh();
    } catch (e) {
      warn(issue(e));
      refresh();
    } finally {
      wait(false);
    }
  };
  return (
    <>
      {r ? (
        <section className="rvReview" key={r.id} aria-label="Request status">
          <div className="rvCaseHeading">
            <strong>{r.kind === 'discount' ? 'Discount request' : label(r.kind)}</strong>
            {decided ? (
              <span className={r.decision_state === 'approved' ? 'rvPill' : 'rvHot'}>
                {label(r.decision_state!)}
              </span>
            ) : (
              <span className="rvDecision">
                {r.decision_state === 'expired'
                  ? 'Decision expired'
                  : r.decision_state === 'pending'
                    ? 'Owner review pending'
                    : r.kind === 'discount'
                      ? 'No decision recorded'
                      : label(r.state)}
              </span>
            )}
          </div>
          <div className="rvReviewBody">
            {all.length > 1 && (
              <select
                value={r.id}
                aria-label="Request in this conversation"
                onChange={(e) => select(e.target.value)}
              >
                {all.map((x) => (
                  <option key={x.id} value={x.id}>
                    {label(x.kind)} · {label(x.state)} · {time(x.created_at)}
                  </option>
                ))}
              </select>
            )}
            <div className="rvCaseMeta">
              <span>
                {r.claimed_by ? 'Handled by ' : 'Assigned to '}
                <b>{handler}</b>
                {(r.kind === 'discount' || r.proposal_id) &&
                  !['new', 'claimed'].includes(r.state) &&
                  ' · ' + label(r.state)}
              </span>
              {!closed && (
                <span className={Date.parse(r.due_at) < Date.now() ? 'rvLate' : ''}>
                  {Date.parse(r.due_at) < Date.now() ? 'Overdue' : 'Due'} {time(r.due_at)}
                </span>
              )}
            </div>
            {decided && (
              <div className="rvVerdict">
                <b>{r.decision_maker ? 'Decision by ' + r.decision_maker : 'Owner decision'}</b>
                {r.decision_time && ' · ' + time(r.decision_time)}
                {r.decision_note && <p>{r.decision_note}</p>}
              </div>
            )}
            {closed && r.outcome && <p>Outcome · {r.outcome}</p>}
            {!sourceVisible && r.original && <blockquote>“{r.original}”</blockquote>}
            {(!r.original || r.kind === 'send_failure' || r.kind === 'follow_up') && !closed && (
              <p>{r.reason}</p>
            )}
            <div className="rvActions">
              {pendingDiscount && setup.owner && (
                <button className="rvPrimary" onClick={() => open('discount_decision')}>
                  Review discount
                </button>
              )}
              {!closed && mine && (
                <>
                  {r.state === 'new' && !setup.owner ? (
                    <button disabled={busy} onClick={() => void action('claim')}>
                      Claim
                    </button>
                  ) : (
                    r.state.startsWith('waiting_') && (
                      <button disabled={busy} onClick={() => void action('start')}>
                        Resume
                      </button>
                    )
                  )}
                  {pendingDiscount && !setup.owner && (
                    <button onClick={() => open('escalate')}>Ask owner</button>
                  )}
                  <button onClick={() => open('wait')}>Wait</button>
                  {r.decision_state !== 'pending' && !pendingDiscount && (
                    <button onClick={() => open('resolve')}>Resolve</button>
                  )}
                </>
              )}
              {closed && (mine || setup.supervisor) && <button onClick={() => open('reopen')}>Reopen</button>}
              <button aria-expanded={more === r.id} onClick={() => expand(more === r.id ? '' : r.id)}>
                {more === r.id ? 'Less' : 'More'}
              </button>
            </div>
            {more === r.id && (
              <div className="rvExtra">
                {summary && (
                  <p>
                    <b>Chat summary</b> · {summary}
                  </p>
                )}
                {r.original &&
                  !['follow_up', 'send_failure'].includes(r.kind) &&
                  r.reason.toLowerCase() !== r.original.toLowerCase() && <p>Review note · {r.reason}</p>}
                <small>
                  Opened {time(r.created_at)} {r.first_reply_at && ' · Replied ' + time(r.first_reply_at)}
                </small>
                <div className="rvActions">
                  {mine && r.state === 'new' && setup.owner && setup.hasTeam && (
                    <button disabled={busy} onClick={() => void action('claim')}>
                      Claim
                    </button>
                  )}
                  {mine && !closed && pendingDiscount && (
                    <button onClick={() => open('resolve')}>Close without decision</button>
                  )}
                  {mine && !closed && !setup.owner && !pendingDiscount && (
                    <button onClick={() => open('escalate')}>Escalate</button>
                  )}
                  {!closed && setup.supervisor && setup.hasTeam && (
                    <button onClick={() => open('reassign')}>Reassign</button>
                  )}
                  <button onClick={() => open('create')}>+ Request</button>
                  <Link href="/app/customers">Customers ↗</Link>
                </div>
              </div>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </section>
      ) : null}
      {form && (
        <Slide title={titles[form]} close={() => show('')}>
          <ReviewForm
            setup={setup}
            thread={thread}
            review={snapshot}
            action={form}
            staff={staff}
            done={(id) => {
              if (id) select(id);
              show('');
              refresh();
            }}
          />
        </Slide>
      )}
    </>
  );
}
function History({ records, staff }: { records: Entry[]; staff: Member[] }) {
  return (
    <div className="rvHistory">
      {records?.map((e) => (
        <div key={e.id}>
          <strong>
            {label(e.event)} {e.details.kind && ' · ' + label(e.details.kind)}
          </strong>
          <p>
            {staffName(staff, e.actor_id)} · {time(e.created_at)}
          </p>
          {e.details.to && (
            <small>
              {staffName(staff, e.details.from)} → {staffName(staff, e.details.to)}
            </small>
          )}
          {e.details.note && <p>{e.details.note}</p>}
          <details>
            <summary>Activity #{e.id}</summary>
            <small>Actor {e.actor_id || 'System'}</small>
            <small>
              {Object.entries(e.details)
                .map(([k, v]) => k + ' — ' + (typeof v === 'object' ? JSON.stringify(v) : v))
                .join(' · ')}
            </small>
          </details>
        </div>
      ))}
    </div>
  );
}
function Profile({ setup, id, close }: { setup: Setup; id: string; close: () => void }) {
  const [form, show] = useState(''),
    [offset, move] = useState(0),
    [error, warn] = useState('');
  const result = usePage(setup.tenantId, 'profile', offset, '', id),
    d = result.page,
    c = d?.customer;
  return (
    <Slide title={form ? titles[form] : 'Customer profile'} close={() => (form ? show('') : close())}>
      <State result={result} />
      {d &&
        c &&
        (form ? (
          <ReviewForm
            setup={setup}
            staff={d.staff}
            action={form}
            thread={id}
            previous={c.assigned_member_id}
            done={() => show('')}
          />
        ) : (
          <div className="rvForm">
            <h2>{c.full_name}</h2>
            <small>
              +{c.wa_id} · Since {time(c.created_at)}
            </small>
            <p>{c.ai_summary || c.last_message_preview || 'No conversation yet'}</p>
            <p>Representative · {staffName(d.staff, c.assigned_member_id)}</p>
            <div className="rvActions">
              <Link className="btn small" href={link(setup.tenantId, id)}>
                Open chat
              </Link>
              {setup.local && (
                <a className="btn small" href={'/app/operations?thread=' + id}>
                  Quotations
                </a>
              )}
              <button onClick={() => show('create')}>+ Request</button>
              {setup.hasTeam && setup.supervisor && <button onClick={() => show('assign')}>Assign</button>}
            </div>
            <label>
              Lead stage
              <select
                value={c.lead_stage}
                onChange={async (e) => {
                  try {
                    await api('workspace', {
                      tenantId: setup.tenantId,
                      action: 'stage',
                      id,
                      value: e.target.value,
                    });
                    result.retry();
                  } catch (e) {
                    warn(issue(e));
                  }
                }}
              >
                {['new', 'engaged', 'qualified', 'proposal', 'booked', 'won', 'lost'].map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </label>
            {error && <p role="alert">{error}</p>}
            <h3>Requests</h3>
            {d.reviews?.length ? (
              d.reviews.map((r) => (
                <Link key={r.id} className="rvHistoryLink" href={link(setup.tenantId, id, r.id)}>
                  {label(r.kind)} · {label(r.state)} <ChevronRight size={15} />
                </Link>
              ))
            ) : (
              <small>No requests yet</small>
            )}
            {!!d.bookings?.length && (
              <>
                <h3>Bookings</h3>
                {d.bookings.map((b) => (
                  <p key={b.id}>
                    {time(b.starts_at)} · {label(b.status)}
                  </p>
                ))}
              </>
            )}
            {!!d.notes?.length && (
              <>
                <h3>Internal notes</h3>
                {d.notes.map((n) => (
                  <div key={n.id}>
                    <small>
                      {staffName(d.staff, n.author_member_id)} · {time(n.created_at)}
                    </small>
                    <p>{n.content}</p>
                  </div>
                ))}
              </>
            )}
            <h3>Activity history</h3>
            <History records={d.events} staff={d.staff} />
            <div className="rvActions">
              {offset > 0 && <button onClick={() => move(offset - 50)}>Newer</button>}
              {d.events?.length === 50 && <button onClick={() => move(offset + 50)}>Older</button>}
            </div>
          </div>
        ))}
    </Slide>
  );
}

export function Customers({ setup }: { setup: Setup }) {
  const w = setup.tenantId;
  const memoryKey = 'rv:' + w + ':' + setup.memberId;
  const [section, pick] = useState(() => {
      const s = sessionStorage.getItem(memoryKey);
      return s && Object.hasOwn(filters, s) ? s : 'all';
    }),
    [search, find] = useState(() => sessionStorage.getItem(memoryKey + '-search') || ''),
    [offset, move] = useState(0),
    [panel, show] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false);
  const [rail, setRail] = useState<HTMLElement | null>(null),
    [sub, submenu] = useState(true);
  useEffect(() => {
    setRail(document.querySelector<HTMLElement>('.desk .sideRail'));
  }, []);
  useEffect(() => {
    sessionStorage.setItem(memoryKey + '-search', search);
  }, [search, memoryKey]);
  const directory = ['all', 'reviewing', 'new', 'mine', 'inactive'].includes(section);
  const views = Object.entries(filters).filter(([k]) => setup.hasTeam || !['mine', 'assigned'].includes(k));
  const title = (k: string) =>
    !setup.supervisor && k === 'new'
      ? 'My leads'
      : !setup.supervisor && k === 'all'
        ? 'My customers'
        : filters[k as keyof typeof filters];
  const [scope, setScope] = useState('');
  const result = usePage(w, section, offset, directory ? search : '', '', scope),
    d = result.page;
  const attention = usePage(w, 'queue', 0, '', '', scope);
  const a = attention.page;
  const counts: Record<string, number | undefined> = {
    queue: a?.attention,
    reviewing: a?.reviewing,
    waiting: a?.waiting,
    follow_up: a?.scheduled,
  };
  const cards = ['queue', 'reviewing', 'waiting', 'follow_up'];
  function change(s: string) {
    move(0);
    pick(s);
    find('');
    sessionStorage.setItem(memoryKey, s);
  }
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    wait(true);
    warn('');
    try {
      const r = await command(w, { action: 'add', ...Object.fromEntries(new FormData(e.currentTarget)) });
      show(r.thread);
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
    }
  };
  return (
    <div className="rvPage">
      <div className="rvHeading">
        {rail &&
          sub &&
          createPortal(
            <nav aria-label="Customer views" className="nvSub">
              <button className="nvBack" onClick={() => submenu(false)}>
                <ArrowLeft size={16} /> Main menu
              </button>
              {views.map(([key]) => {
                const Icon = menuIcons[Object.keys(filters).indexOf(key)];
                return (
                  <div key={key}>
                    {key === 'all' ? (
                      <h5>Customers</h5>
                    ) : key === 'queue' ? (
                      <h5>Work queues</h5>
                    ) : key === 'new' ? (
                      <h5>Relationships</h5>
                    ) : key === 'resolved' ? (
                      <h5>History</h5>
                    ) : null}
                    <button aria-current={section === key ? 'page' : undefined} onClick={() => change(key)}>
                      <Icon size={17} />
                      {title(key)}
                      {!!counts[key] && <b>{counts[key]}</b>}
                    </button>
                  </div>
                );
              })}
            </nav>,
            rail,
          )}
        <div className="nvTitle">
          <h1>Customers</h1>
          <small>Conversations, decisions and follow-ups</small>
        </div>
        {!sub && (
          <button className="link" onClick={() => submenu(true)}>
            Customer menu
          </button>
        )}
        {setup.supervisor && (
          <button
            className="btn small"
            onClick={() => {
              show('add');
              warn('');
            }}
          >
            <Plus size={16} /> Add customer
          </button>
        )}
      </div>
      <div className="nvStats">
        {cards.map((key, i) => {
          const Icon = menuIcons[i + 1];
          return (
            <button
              key={key}
              className={'metric' + i}
              aria-pressed={section === key}
              onClick={() => change(section === key ? 'all' : key)}
            >
              <i>
                <Icon size={19} />
              </i>
              <span>{title(key)}</span>
              <strong>{counts[key] ?? '–'}</strong>
              <ChevronRight size={15} />
            </button>
          );
        })}
      </div>
      {['all', 'queue'].includes(section) && (
        <section className="rvBox nvAttention">
          <header>
            <BellRing size={17} />
            <h2>Needs attention</h2>
            {a && <b className="rvCount">{a.count} requests</b>}
            <span className="rvSpacer" />
            {a && (
              <button className="link" onClick={() => change(section === 'queue' ? 'all' : 'queue')}>
                {section === 'queue' ? 'Directory' : 'View all'} <ChevronRight size={14} />
              </button>
            )}
          </header>
          <State result={attention} />
          {section !== 'queue' &&
            a &&
            (a.queue?.length ? (
              a.queue.slice(0, 3).map((r) => <RequestRow key={r.id} r={r} w={w} />)
            ) : (
              <div className="rvEmpty">
                No reviews due.{' '}
                {a.waiting > 0 && (
                  <button className="link" onClick={() => change('waiting')}>
                    {a.waiting} waiting for follow-up
                  </button>
                )}
              </div>
            ))}
        </section>
      )}
      <div className="rvToolbar nvFilters">
        {setup.supervisor && setup.hasTeam && (
          <select
            className="nvSelect nvScope"
            value={scope}
            aria-label="Show customers for"
            onChange={(e) => {
              move(0);
              setScope(e.target.value);
            }}
          >
            <option value="">Entire team</option>
            {a?.staff?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id === setup.memberId ? 'Assigned to me' : p.name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Customer view"
          className="nvSelect"
          value={section}
          onChange={(e) => change(e.target.value)}
        >
          {views.map(([key, title]) => (
            <option key={key} value={key}>
              {title}
            </option>
          ))}
        </select>
        {directory && (
          <label className="rvSearch">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search customers"
              value={search}
              onChange={(e) => {
                move(0);
                find(e.target.value);
              }}
              title="Search by name, number or stage"
              placeholder="Search"
            />
          </label>
        )}
      </div>
      <State result={result} />
      {d && (
        <section className="rvBox">
          <header>
            {directory ? <ContactRound size={17} /> : <Clock3 size={16} />}
            <h2>{title(section)}</h2>
            <b className="rvCount">{d.total}</b>
            <span className="rvSpacer" />
            <small>Updated {result.at}</small>
          </header>
          {d.rows?.length ? (
            d.rows.map((c) =>
              'kind' in c ? (
                <RequestRow r={c} key={c.id} w={w} />
              ) : (
                <div className="rvPerson" key={c.id}>
                  <button onClick={() => show(c.id)}>
                    <span className="rvFace">{initials(c.full_name)}</span>
                    <span className="rvCopy">
                      <strong>{c.full_name}</strong>
                      <small>{c.last_message_preview || c.ai_summary || '+' + c.wa_id}</small>
                    </span>
                  </button>
                  <div className="rvStatus">
                    {c.mode === 'human_only' ? (
                      <span className={'nvTag ' + (c.takeover_by ? 'blue' : '')}>
                        {c.takeover_by ? 'Takeover' : 'Staff review'}
                        {c.needs_response ? ' · Reply' : ''}
                      </span>
                    ) : (
                      <span className="rvPill">{label(c.lead_stage)}</span>
                    )}
                    <small>
                      {c.representative || 'Owner'} · {time(c.last_message_at)}
                    </small>
                  </div>
                  <Link href={link(w, c.id)} aria-label={'Open chat with ' + c.full_name}>
                    Chat <ArrowUpRight size={15} />
                  </Link>
                </div>
              ),
            )
          ) : (
            <div className="rvEmpty">
              {search && directory
                ? 'No matching customers.'
                : section === 'all'
                  ? 'Your first customer will appear here.'
                  : 'No records in this view.'}
            </div>
          )}
          {(offset > 0 || d.total > 20) && (
            <footer className="rvActions">
              <button disabled={!offset} onClick={() => move(offset - 20)}>
                Previous
              </button>
              {offset + 1}–{Math.min(offset + 20, d.total)} of {d.total}
              <button disabled={offset + 20 >= d.total} onClick={() => move(offset + 20)}>
                Next
              </button>
            </footer>
          )}
        </section>
      )}
      {panel === 'add' ? (
        <Slide title="Add customer" close={() => show('')}>
          <form className="rvForm" onSubmit={add}>
            <label>
              Full name
              <input required maxLength={100} name="note" />
            </label>
            <label>
              WhatsApp number with country code
              <input required type="tel" name="phone" />
            </label>
            <small>Adding a customer does not grant consent or send a message.</small>
            {error && <p role="alert">{error}</p>}
            <button className="btn" disabled={busy}>
              Save customer
            </button>
          </form>
        </Slide>
      ) : (
        panel && <Profile id={panel} setup={setup} close={() => show('')} />
      )}
    </div>
  );
}
function Policy({ setup, d }: { setup: Setup; d: Page }) {
  const p = d.policy;
  const [strategy, choose] = useState<string>(p?.strategy || 'owner'),
    [notice, say] = useState(''),
    [busy, wait] = useState(false);
  return (
    <form
      className="rvForm"
      onSubmit={async (e) => {
        e.preventDefault();
        wait(true);
        try {
          await command(setup.tenantId, {
            action: 'policy',
            ...Object.fromEntries(new FormData(e.currentTarget)),
          });
          say('Assignment settings saved.');
        } catch (e) {
          say(issue(e));
        } finally {
          wait(false);
        }
      }}
    >
      <label>
        New customer assignment
        <select name="strategy" value={strategy} onChange={(e) => choose(e.target.value)}>
          <option value="owner">Owner handles new customers</option>
          <option value="dedicated">Dedicated employee</option>
          <option value="round_robin">Round robin</option>
          <option value="least_busy">Least active work</option>
        </select>
      </label>
      {strategy === 'dedicated' && (
        <TeamSelect staff={d.staff.filter((x) => x.role !== 'owner')} initial={p?.dedicated} />
      )}
      <p>
        {
          {
            owner: 'All new customers go to the owner. Existing representatives stay assigned.',
            dedicated: 'New customers go to one employee. The owner covers unavailable staff.',
            round_robin: 'Rotate among available staff, starting with whoever was assigned least recently.',
            least_busy:
              'Assign the fewest active requests first. Break ties by longest time since assignment.',
          }[strategy as string]
        }
      </p>
      <small>
        Returning customers keep their representative. Only available staff receive new work. Busy staff keep
        existing tasks. Away, leave and offline transfer open requests to the owner. Removing access also
        transfers customer ownership.
      </small>
      <h3>Escalation in working minutes</h3>
      <div className="rvFields">
        {[
          ['reminder', 'Remind handler', 5],
          ['supervisor_after', 'Notify supervisor', 10],
          ['owner_after', 'Notify owner', 15],
        ].map(([key, title, n]) => (
          <label key={key}>
            {title}
            <input
              type="number"
              name={String(key)}
              min={1}
              max={1440}
              required
              defaultValue={p?.[key] ?? n}
            />
          </label>
        ))}
      </div>
      <small>
        Use increasing times. Alerts follow weekly workspace hours. Urgent requests run continuously. Claiming
        stops reminders, but the deadline remains.
      </small>
      <button disabled={busy} className="btn small">
        Save assignment policy
      </button>
      <span role="status">{notice}</span>
    </form>
  );
}
export function TeamPage({ setup }: { setup: Setup }) {
  const result = usePage(setup.tenantId, 'team'),
    d = result.page;
  const [error, warn] = useState('');
  return (
    <div className="rvPage">
      <div className="rvHeading">
        <h1>Team</h1>
        {setup.owner && !setup.local && (
          <Link href="/app/settings?view=team" className="link">
            Settings → Team access
          </Link>
        )}
      </div>
      <State result={result} />
      {d && (
        <>
          <section className="rvBox">
            <header>
              <UsersRound size={16} />
              <h2>People and workload</h2>
            </header>
            {d.staff.map((s) => (
              <div className="rvMember" key={s.id}>
                <UserRound size={17} />
                <div>
                  <strong>
                    {s.name} · {label(s.role)}
                  </strong>
                  <small>Staff ID {s.code || s.id}</small>
                </div>
                <span className="rvSpacer" />
                <span>{s.load} active</span>
                {setup.owner || s.id === setup.memberId ? (
                  <select
                    aria-label={'Availability for ' + s.name}
                    value={s.duty}
                    onChange={async (e) => {
                      try {
                        await command(setup.tenantId, { action: 'duty', target: s.id, duty: e.target.value });
                        warn('');
                      } catch (e) {
                        warn(issue(e));
                      }
                    }}
                  >
                    {['available', 'busy', 'away', 'leave', 'offline'].map((k) => (
                      <option key={k} value={k}>
                        {label(k)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>{label(s.duty)}</span>
                )}
              </div>
            ))}
            {error && <p role="alert">{error}</p>}
          </section>
          {setup.owner && (
            <section className="rvBox">
              <header>
                <h2>Routing and escalation</h2>
              </header>
              <Policy key={JSON.stringify(d.policy)} d={d} setup={setup} />
            </section>
          )}
          {setup.supervisor && (
            <section className="rvBox">
              <header>
                <h2>Recent activity</h2>
              </header>
              <History staff={d.staff} records={d.events} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
