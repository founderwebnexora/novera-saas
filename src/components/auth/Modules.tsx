'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, issue } from '../../lib/api';
import { Availability } from './Availability';
import { RuleStudio } from './RuleStudio';
import { ProfileEditor } from './ProfileEditor';
import {
  ShieldCheck,
  Building2,
  FileText,
  Users,
  Power,
  Clock3,
  Phone,
  CalendarDays,
  LifeBuoy,
  ChevronRight,
} from 'lucide-react';
import { milestones, type Profile } from '../../lib/business';
import { Chat } from '../Site';
export function Settings({
  setup,
  connect,
  onAssistant,
}: {
  setup: any;
  connect: () => void;
  onAssistant?: (a: any) => void;
}) {
  const { tenantId, wa, manage, owner, business } = setup;
  const [hasReview, showReview] = useState(setup.hasReview);
  const [clarification, remember] = useState<{
    tenantId: string;
    revision: number;
    question: string;
    reply: string;
  } | null>(null);
  const [a, set] = useState(setup.assistant),
    [msg, notice] = useState(''),
    [busy, wait] = useState(false),
    [previewing, preview] = useState(false);
  async function run(action: string, extra: object) {
    notice('');
    wait(true);
    try {
      const r = await api('workspace', { action, tenantId, revision: a?.revision, ...extra });
      if (action === 'enableAllChats') showReview(false);
      if (r.assistant) {
        set(r.assistant);
        onAssistant?.(r.assistant);
      }
      notice(
        action === 'enableAllChats'
          ? r.changed
            ? 'Autopilot resumed in ' + r.changed + ' chats.'
            : 'No eligible manual chats remain.'
          : action === 'support'
            ? 'Your request is with support.'
            : 'Changes saved.',
      );
    } catch (e) {
      notice(issue(e));
    } finally {
      wait(false);
    }
  }

  const ready = !!a?.finished && manage && !setup.legacy;
  const [view, select] = useState(() =>
    typeof window !== 'undefined' && location.search.includes('calendar=') ? 'Calendar' : 'Activation',
  );
  useEffect(() => {
    if (sessionStorage.getItem('prefProfile')) {
      sessionStorage.removeItem('prefProfile');
      select('Business profile');
      notice('Business profile updated.');
    }
  }, []);

  const groups = [
    {
      label: 'Business',
      items: [
        ['Business profile', Building2, ready && owner],
        ['Business rules', FileText, ready && owner],
        ['Team access', Users, owner && !setup.legacy],
      ],
    },
    {
      label: 'AI agent',
      items: [
        ['Activation', Power, ready],
        ['Personality', Users, ready && owner],

        ['Availability', Clock3, ready],
      ],
    },
    {
      label: 'Automations',
      items: [['Permissions', ShieldCheck, ready && owner]],
    },
    {
      label: 'Integrations',
      items: [
        ['WhatsApp', Phone, true],
        ['Calendar', CalendarDays, manage && !setup.legacy],
      ],
    },
    { label: 'Help', items: [['Support', LifeBuoy, true]] },
  ].map((g) => ({ ...g, items: g.items.filter((i) => i[2]) as [string, typeof Power, boolean][] }));
  const page = groups.some((g) => g.items.some((i) => i[0] === view)) ? view : 'WhatsApp';
  const go = (name: string) => {
    if (
      name !== page &&
      document.querySelector('.prefEditor[data-dirty=true]') &&
      !confirm('Discard unsaved profile changes?')
    )
      return;
    select(name);
    notice('');

    document.querySelector('.deskBody')?.scrollTo(0, 0);
  };

  const connected = wa?.health_status === 'healthy' && wa.webhook_subscribed;
  const blocked = setup.demoOnly
    ? 'This number is reserved for sales demos.'
    : !owner
      ? 'Only the workspace owner can activate Autopilot.'
      : !connected
        ? 'Connect and verify WhatsApp first.'
        : a?.draft?.industry === 'Clinic'
          ? 'Automatic replies are unavailable for clinics.'
          : !setup.allowAutopilot
            ? 'Autopilot is disabled on this server. Ask Novera support to enable it.'
            : '';
  const descriptions: Record<string, string> = {
    'Business profile': 'Keep your public details and opening hours up to date.',
    'Business rules': 'Manage what your agent knows, asks and hands over to staff.',
    Personality: 'Choose how replies sound and how much detail to include.',
    Permissions: 'Choose what your assistant may do and when to ask for approval.',
    Activation: 'Control automatic replies. Previewing a conversation is optional.',

    Availability: 'Set temporary pauses or limit when your agent replies.',
    WhatsApp: 'Manage the number used for customer conversations.',
    Calendar: 'Connect your team’s calendar for appointment scheduling.',
    'Team access': 'Invite teammates and manage workspace permissions.',
    Support: 'Send a request to the Novera team.',
  };

  const active = groups.find((g) => g.items.some((i) => i[0] === page))!;
  const Icon = active.items.find((i) => i[0] === page)![1];
  return (
    <div className="preferences">
      <div className="prefCrumb">
        <Link href="/app/inbox" aria-label="Back to inbox">
          ←
        </Link>
        Settings <ChevronRight size={14} /> <strong>{page}</strong>
      </div>
      <nav aria-label="Settings groups">
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <button
                key={g.label}
                aria-current={active === g ? 'page' : undefined}
                onClick={() => go(g.items[0][0])}
              >
                {g.label}
              </button>
            ),
        )}
      </nav>
      {active.items.length > 1 && (
        <div className="prefTabs">
          {active.items.map(([label]) => (
            <button key={label} aria-current={page === label ? 'page' : undefined} onClick={() => go(label)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="prefContent stack">
        <header>
          <div>
            <Icon size={22} />
          </div>
          <section>
            <h2>{page}</h2>
            <p>{descriptions[page]}</p>
          </section>
        </header>
        {page === 'Business profile' && <ProfileEditor key={a.revision} a={a} save={save} />}
        {['Personality', 'Permissions', 'Business rules'].includes(page) && (
          <RuleStudio section={page} key={page + a.revision} a={a} tenantId={tenantId} save={save} />
        )}
        {page === 'Team access' && <Team tenantId={tenantId} />}
        {page === 'Calendar' && <Google tenantId={tenantId} />}
        {page === 'WhatsApp' && (
          <>
            {' '}
            <section className="sheet flexline">
              <div>
                <h3>WhatsApp Business</h3>
                <p className="muted">
                  {wa
                    ? [wa.display_phone_number, wa.health_status].join(' · ')
                    : 'Connect your number to receive messages.'}
                </p>
              </div>
              {manage && (
                <button className="btn small" onClick={connect}>
                  {wa ? 'Manage connection' : 'Connect WhatsApp'}
                </button>
              )}
            </section>
            {manage && wa && <MobileSync key={tenantId} tenantId={tenantId} />}
            {!a && !setup.legacy && manage && <Link href="/onboarding">Set up your assistant →</Link>}
          </>
        )}
        {page === 'Availability' && <Availability setup={setup} expanded />}
        {page === 'Support' && (
          <>
            <form
              className="sheet stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run('support', { topic: new FormData(e.currentTarget).get('topic') });
              }}
            >
              <label>
                Contact support
                <textarea
                  name="topic"
                  maxLength={1000}
                  required
                  placeholder="Keep private information out of support requests."
                />
              </label>
              <button className="btn small" disabled={busy}>
                Request help
              </button>
            </form>
            <Link className="link" href="/workspaces?new">
              Create another workspace →
            </Link>
          </>
        )}

        {page === 'Activation' && (
          <>
            <section className="sheet stack activationPanel">
              <div className="flexline">
                <h3>Autopilot</h3>
                <span className="prefTag">{a.deployment === 'autopilot' ? 'Enabled' : 'Off'}</span>
              </div>
              {a.deployment === 'autopilot' && (
                <>
                  <p>
                    Autopilot handles all eligible chats by default. Select Human review in a chat to pause it
                    until you resume.
                  </p>
                  {blocked && <p role="status">{blocked}</p>}
                  {owner && hasReview && (
                    <button
                      className="btn"
                      disabled={busy || previewing || !!blocked}
                      onClick={() => {
                        if (
                          confirm(
                            'End all human takeovers and resume Autopilot for future messages in this workspace? Chats with recorded opt-outs stay manual.',
                          )
                        )
                          void run('enableAllChats', { confirm: true });
                      }}
                    >
                      Resume Autopilot for all chats
                    </button>
                  )}
                  {msg && <p role="status">{msg}</p>}
                  <button
                    className="btn secondary"
                    disabled={busy || previewing}
                    onClick={() => run('deploy', { mode: 'off' })}
                  >
                    Turn off Autopilot
                  </button>
                </>
              )}
              {a.deployment === 'test' && Date.parse(a.test_until) > Date.now() && (
                <p>
                  Activating Autopilot will end the current test and allow automatic replies to new customers.
                </p>
              )}
              {a.deployment !== 'autopilot' && (
                <>
                  {blocked ? (
                    <p role="status">{blocked}</p>
                  ) : (
                    <p>
                      Ready to go live on {wa.display_phone_number || 'your connected number'}. New chats will
                      receive automatic replies during agent availability. Chats under human review stay
                      paused.
                    </p>
                  )}
                  {owner && (
                    <button
                      className="btn"
                      disabled={busy || previewing || !!blocked}
                      onClick={() => {
                        if (
                          confirm(
                            'Enable automatic replies on this WhatsApp number? Chats under human review will stay paused.',
                          )
                        )
                          void run('deploy', { mode: 'autopilot', approve: true });
                      }}
                    >
                      {busy ? 'Activating…' : 'Activate Autopilot'}
                    </button>
                  )}
                  {a.deployment === 'test' && Date.parse(a.test_until) > Date.now() && (
                    <button
                      className="link"
                      disabled={busy || previewing}
                      onClick={() => run('deploy', { mode: 'off' })}
                    >
                      Stop test replies
                    </button>
                  )}
                </>
              )}
              {a.deployment !== 'autopilot' && msg && <p role="status">{msg}</p>}
            </section>
            <details className="sheet nrPreview">
              <summary>Preview replies</summary>
              <p>Try a conversation here without sending a WhatsApp message.</p>
              <Chat
                key={a.revision}
                industry={a.draft.industry}
                name={a.draft.name}
                onAsk={async (question) => {
                  preview(true);
                  notice('');
                  try {
                    const result = await api('workspace', {
                      action: 'preview',
                      tenantId,
                      revision: a.revision,
                      question,
                      clarification:
                        clarification?.tenantId === tenantId && clarification?.revision === a.revision
                          ? clarification
                          : undefined,
                    });
                    remember(
                      result.clarification
                        ? { tenantId, revision: a.revision, question, reply: result.reply }
                        : null,
                    );
                    if (result.handoff) notice('Preview only. Staff would take over this conversation.');
                    if (result.request)
                      notice(
                        result.request.automatic
                          ? 'Preview quotation only.'
                          : 'Preview only. This would need owner approval.',
                      );
                    return result.reply;
                  } finally {
                    preview(false);
                  }
                }}
              />
            </details>
            <section className="sheet stack">
              {[
                [connected ? 'Connected' : 'Connect number', 'WhatsApp'],
                ...(owner ? [['Edit', 'Business rules']] : []),
                [
                  a.availability === 'normal'
                    ? Object.keys(a.weekly || {}).length
                      ? 'Custom'
                      : '24/7'
                    : 'Check schedule',
                  'Availability',
                ],
              ].map(([value, label]) => (
                <button key={label} className="prefRow" onClick={() => go(label)}>
                  {label}
                  <span>{value}</span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </section>
            {setup.setup && (
              <section className="sheet stack">
                <h3>Assisted setup · {milestones[setup.setup.step]}</h3>
                <progress value={setup.setup.step} max={6} />
              </section>
            )}
          </>
        )}
        {page !== 'Activation' && msg && <p role="status">{msg}</p>}
      </div>
    </div>
  );
  async function save(v: Profile) {
    const result = await api('workspace', {
      action: 'save',
      tenantId,
      revision: a.revision,
      profile: v,
      step: 5,
      settings: true,
      confirmed: true,
    });
    if (page === 'Business profile' && result.assistant.revision !== a.revision) {
      sessionStorage.setItem('prefProfile', 'yes');
      location.reload();
      return;
    }
    set(result.assistant);
    onAssistant?.(result.assistant);

    notice(
      result.assistant.revision === a.revision
        ? 'No changes.'
        : 'Saved. Your Autopilot setting is unchanged.',
    );
  }
}
export function Pipeline({ rows, tenantId }: { rows: any[]; tenantId: string }) {
  const [list, set] = useState(rows),
    [q, find] = useState(''),
    [msg, notice] = useState('');
  return (
    <div className="stack">
      <input
        className="field"
        placeholder="Find by name, number or stage"
        value={q}
        onChange={(e) => find(e.target.value)}
      />
      <section className="sheet">
        {!rows.length && 'Your first enquiry will appear here.'}
        {list
          .filter((r) =>
            [r.contacts?.full_name, r.contacts?.wa_id, r.lead_stage]
              .join(' ')
              .toLowerCase()
              .includes(q.toLowerCase()),
          )
          .map((r) => (
            <div className="row flexline" key={r.id}>
              <div>
                <b>{r.contacts?.full_name}</b>
                <p>{r.contacts?.ai_summary || r.last_message_preview}</p>
                <small>
                  {r.lead_priority} priority · Score {r.lead_score}/100 · {r.contacts?.tags?.join(', ')}
                </small>
              </div>
              <select
                className="tag"
                aria-label="Lead stage"
                value={r.lead_stage}
                onChange={async (e) => {
                  const value = e.target.value;
                  try {
                    await api('workspace', { action: 'stage', tenantId, id: r.id, value });
                    set((l) => l.map((x) => (x === r ? { ...r, lead_stage: value } : x)));
                    notice('Stage updated');
                  } catch (e) {
                    notice(issue(e));
                  }
                }}
              >
                {['new', 'engaged', 'qualified', 'proposal', 'booked', 'won', 'lost'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
          ))}
      </section>
      <p role="status">{msg}</p>
    </div>
  );
}
export function Calendar({ tenantId, manage }: { tenantId: string; manage: boolean }) {
  const [d, set] = useState<any>(),
    [edit, select] = useState<any>(),
    [msg, notice] = useState(''),
    [busy, wait] = useState(false);
  async function run(action = 'calendar', data: object = {}) {
    wait(true);
    notice('');
    try {
      if (action !== 'calendar') {
        const result = await api('workspace', { action, tenantId, ...data });
        select(null);
        notice(result.sync === false ? 'Saved in Novera. Calendar sync failed.' : 'Calendar updated.');
      }
      set(await api('workspace', { action: 'calendar', tenantId }));
    } catch (e) {
      notice(issue(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void run();
  }, [tenantId]);
  if (!d) return <p>{msg || 'Loading calendar…'}</p>;
  const native = d.calendars.filter((c: any) => !c.google_calendar_id);
  const options = (items: any[], field: string, title: string) => (
    <label>
      {title}
      <select name={field} required defaultValue={edit?.[field + '_id']} disabled={!!edit}>
        {items.map((x) => (
          <option value={x.id} key={x.id}>
            {x.name || x.label || x.full_name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="stack">
      <h2>Novera Calendar</h2>
      {manage && (
        <div className="fields">
          {['calendar', 'service'].map((k) => (
            <form
              key={k}
              className="sheet stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run('add-' + k, Object.fromEntries(new FormData(e.currentTarget)));
                e.currentTarget.reset();
              }}
            >
              <label>
                {k === 'calendar' ? 'Staff or location calendar' : 'Service name'}
                <input name="name" required maxLength={100} />
              </label>
              {k === 'service' && (
                <label>
                  Duration in minutes
                  <input name="minutes" type="number" min="5" max="600" defaultValue="30" />
                </label>
              )}
              <button className="link" disabled={busy}>
                + Add {k}
              </button>
            </form>
          ))}
        </div>
      )}
      {native.length && d.services.length && d.contacts.length ? (
        <form
          key={edit?.id || 'new'}
          className="sheet stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            void run('book', {
              id: edit?.id,
              calendar: edit?.calendar_id || f.calendar,
              contact: edit?.contact_id || f.contact,
              service: edit?.service_id || f.service,
              start: new Date(String(f.start)).toISOString(),
            });
          }}
        >
          <h3>{edit ? 'Reschedule' : 'New appointment'}</h3>
          <div className="fields">
            {options(d.contacts, 'contact', 'Customer')}
            {options(native, 'calendar', 'Calendar')}
            {options(d.services, 'service', 'Service')}
            <label>
              Time in {Intl.DateTimeFormat().resolvedOptions().timeZone}
              <input name="start" type="datetime-local" required />
            </label>
          </div>
          <button className="btn small" disabled={busy}>
            Confirm time
          </button>
          {edit && (
            <button type="button" onClick={() => select(null)}>
              Discard
            </button>
          )}
        </form>
      ) : (
        <p className="muted">Add a calendar, a service and receive a customer enquiry to start scheduling.</p>
      )}
      <p role="status">{msg}</p>
      <section className="sheet">
        <h3>Agenda</h3>
        {!d.bookings.length && <p>No appointments yet.</p>}
        {d.bookings
          .sort((a: any, b: any) => a.starts_at.localeCompare(b.starts_at))
          .map((r: any) => (
            <div key={r.id} className="row flexline">
              <span>
                {new Date(r.starts_at).toLocaleString()} ·{' '}
                {d.contacts.find((x: any) => x.id === r.contact_id)?.full_name} ·{' '}
                {d.services.find((x: any) => x.id === r.service_id)?.name} · {r.status}
              </span>
              {r.sync_state === 'failed' && (
                <button onClick={() => run('retry-sync', { id: r.id })}>Retry Google sync</button>
              )}
              {native.some((x: any) => x.id === r.calendar_id) &&
                !['cancelled', 'completed'].includes(r.status) && (
                  <div className="actions">
                    <button className="link" onClick={() => select(r)}>
                      Reschedule
                    </button>
                    <button
                      onClick={() => {
                        if (confirm('Cancel this appointment?')) void run('cancel', { id: r.id });
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
            </div>
          ))}
      </section>
    </div>
  );
}
function Team({ tenantId }: { tenantId: string }) {
  const [data, set] = useState<any>(),
    [message, notice] = useState('');
  async function manage(action: string, props: object = {}) {
    try {
      if (action !== 'team') await api('workspace', { tenantId, action, ...props });
      set(await api('workspace', { action: 'team', tenantId }));
      notice(
        action === 'invite'
          ? 'Invitation saved for seven days. Ask your colleague to sign in or register with that email.'
          : '',
      );
    } catch (e) {
      notice(issue(e));
    }
  }
  useEffect(() => {
    void manage('team');
  }, [tenantId]);
  return (
    <details className="sheet" open>
      <summary>Team and permissions</summary>
      {data &&
        [...data.members, ...data.invites].map((r) => (
          <div className="flexline row" key={r.id}>
            <span>
              {r.email} · {r.role}
              {r.expires_at ? ' · Invitation' : ''}
            </span>
            {r.role !== 'owner' && (
              <button
                className="link"
                onClick={() => {
                  if (confirm('Remove access for ' + r.email + '?'))
                    void manage(r.expires_at ? 'revoke' : 'remove', { id: r.id });
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void manage('invite', Object.fromEntries(new FormData(e.currentTarget)));
        }}
      >
        <div className="fields">
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Permissions
            <select name="role">
              <option value="agent">Agent · shared inbox</option>
              <option value="admin">Admin · includes connections</option>
            </select>
          </label>
        </div>
        <button className="btn small">Create invitation</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
function Google({ tenantId }: { tenantId: string }) {
  const [state, set] = useState<any>(),
    [err, msg] = useState(''),
    [busy, wait] = useState(false);
  async function run(action: string, calendar?: string) {
    wait(true);
    msg('');
    try {
      const r = await api('integrations/google', { action, tenantId, calendar });
      if (r.url) location.assign(r.url);
      else set(r);
    } catch (e) {
      msg(issue(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (new URLSearchParams(location.search).get('calendar') === 'failed')
      msg('Calendar connection failed. Try again.');
    else void run('status');
  }, []);
  return (
    <details className="sheet" open>
      <summary>Google Calendar · {state?.connected ? 'Connected' : 'Optional'}</summary>
      <div className="stack">
        <p className="muted">
          Choose one calendar for conflict checks and updates from Novera. Events use a private title without
          customer details. Edits made in Google do not update Novera.
        </p>
        {state?.connected && (
          <label>
            Calendar
            <select
              value={state.selected || ''}
              onChange={(e) => run('select', e.target.value)}
              disabled={busy}
            >
              <option value="" disabled>
                Select a calendar
              </option>
              {state.calendars.map((x: any) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          className="link"
          disabled={busy}
          onClick={() => run(state?.connected ? 'disconnect' : 'connect')}
        >
          {state?.connected ? 'Disconnect' : 'Connect Google Calendar'}
        </button>
        <p role="status">{err}</p>
      </div>
    </details>
  );
}
export function Templates({ id, tenantId }: { id: string; tenantId: string }) {
  const [data, set] = useState<any>(),
    [busy, wait] = useState(false),
    [msg, say] = useState(''),
    [selected, choose] = useState(0);
  async function run(action: string, details: object = {}) {
    wait(true);
    say('');
    try {
      const r = await api('templates', { action, tenantId, id, ...details });
      if (action === 'send') {
        say('Sent');
        set(null);
      } else set(action === 'list' ? r : await api('templates', { action: 'list', tenantId, id }));
    } catch (e) {
      say(issue(e));
    } finally {
      wait(false);
    }
  }
  const item = data?.templates[selected];
  return (
    <div className="stack">
      <p>Free-form replies are closed. Use an approved utility template with customer permission.</p>
      {!data ? (
        <button disabled={busy} className="link" onClick={() => run('list')}>
          View templates
        </button>
      ) : (
        <>
          {data.consent ? (
            <button className="link" disabled={busy} onClick={() => run('consent', { revoke: true })}>
              Revoke permission
            </button>
          ) : (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                void run('consent', { note: new FormData(e.currentTarget).get('note') });
              }}
            >
              <label>
                Evidence of permission for service updates
                <input name="note" required minLength={8} placeholder="Source and date" />
              </label>
              <button disabled={busy} className="link">
                Record consent
              </button>
            </form>
          )}
          {item ? (
            <form
              key={selected}
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (confirm('Send this service update on WhatsApp?'))
                  void run('send', {
                    ...item,
                    values: new FormData(e.currentTarget).getAll('value'),
                    confirm: true,
                  });
              }}
            >
              <select value={selected} onChange={(e) => choose(Number(e.target.value))}>
                {data.templates.map((x: any, i: number) => (
                  <option value={i} key={i}>
                    {x.name} · {x.language}
                  </option>
                ))}
              </select>
              <p>{item.text}</p>
              {(item.text.match(/{{\d+}}/g) || []).map((x: string, i: number) => (
                <label key={i}>
                  {x}
                  <input required name="value" maxLength={100} />
                </label>
              ))}
              <button className="btn small" disabled={!data.consent || busy}>
                Send update
              </button>
            </form>
          ) : (
            <p>No supported text-only utility template found.</p>
          )}
        </>
      )}
      <p role="status">{msg}</p>
    </div>
  );
}
export function Analytics({ tenantId }: { tenantId: string }) {
  const [days, show] = useState(7),
    [data, set] = useState<any>(),
    [focus, pick] = useState<any>(),
    [error, say] = useState('');
  useEffect(() => {
    let active = true;
    set(null);
    pick(null);
    say('');
    api('workspace', { tenantId, action: 'report', days })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => {
        if (active) say(issue(e));
      });
    return () => {
      active = false;
    };
  }, [tenantId, days]);
  const maximum = Math.max(1, ...(data?.series || []).map((s: any) => s.volume));
  return (
    <div className="stack">
      <div className="flexline">
        <h2>Conversation activity</h2>
        <div className="tabs">
          {[7, 14, 30].map((n) => (
            <button key={n} aria-pressed={days === n} onClick={() => show(n)}>
              {n} days
            </button>
          ))}
        </div>
      </div>
      {data ? (
        <>
          <section className="metrics">
            {Object.keys(data)
              .filter((k) => k !== 'series')
              .map((k) => (
                <article key={k}>
                  <small>{k}</small>
                  <h2>{data[k]}</h2>
                </article>
              ))}
          </section>
          <section className="sheet stack">
            <h3>Daily messages</h3>
            <p aria-live="polite">
              {focus
                ? focus.day + ' · ' + focus.volume + ' total · ' + focus.incoming + ' incoming'
                : 'Select a day for details'}
            </p>
            <div className="bars">
              {data.series.map((s: any) => (
                <button
                  key={s.day}
                  aria-label={s.day + ' ' + s.volume + ' messages'}
                  aria-pressed={focus?.day === s.day}
                  onMouseEnter={() => pick(s)}
                  onFocus={() => pick(s)}
                  onClick={() => pick(s)}
                >
                  <i style={{ height: Math.max(2, (s.volume / maximum) * 100) + '%' }} />
                </button>
              ))}
            </div>
            <div className="flexline">
              <small>{data.series[0].day}</small>
              <small>Today · UTC</small>
            </div>
          </section>
          <p className="muted">
            Private test messages are excluded. Handoffs count recorded transfers from the assistant to staff.
          </p>
        </>
      ) : (
        <p>{error || 'Preparing report…'}</p>
      )}
    </div>
  );
}
export function ServiceList({
  tenantId,
  title,
  manage,
}: {
  tenantId: string;
  title: string;
  manage: boolean;
}) {
  const [rows, set] = useState<{ id: string; name: string; duration_minutes: number }[]>(),
    [message, msg] = useState(''),
    [busy, wait] = useState(false);
  const item = title === 'Courses' ? 'course' : 'service';
  async function refresh() {
    set((await api('workspace', { action: 'services', tenantId })).services);
  }
  useEffect(() => {
    refresh().catch((e) => msg(issue(e)));
  }, [tenantId]);
  return (
    <section className="stack">
      <div className="flexline">
        <h2>{title}</h2>
        <Link className="link" href="/app/bookings">
          View calendar →
        </Link>
      </div>
      <p className="muted">
        These durations set the length of new appointments. Add your fees and policies in the assistant’s
        business profile.
      </p>
      {manage && (
        <form
          className="sheet stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            wait(true);
            msg('');
            try {
              await api('workspace', {
                action: 'add-service',
                tenantId,
                ...Object.fromEntries(new FormData(form)),
              });
              form.reset();
              await refresh();
            } catch (e) {
              msg(issue(e));
            } finally {
              wait(false);
            }
          }}
        >
          <div className="fields">
            <label>
              Name
              <input
                required
                name="name"
                maxLength={100}
                placeholder={item === 'course' ? 'Trial class' : 'Initial consultation'}
              />
            </label>
            <label>
              Duration in minutes
              <input required name="minutes" defaultValue="30" type="number" min={5} max={600} />
            </label>
          </div>
          <button className="btn small" disabled={busy}>
            Add {item}
          </button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
      <div className="sheet">
        {rows?.length ? (
          rows.map((r) => (
            <div key={r.id} className="row flexline">
              <b>{r.name}</b>
              <span className="tag">{r.duration_minutes} min</span>
            </div>
          ))
        ) : (
          <p>
            {rows
              ? 'No ' + title.toLowerCase() + ' yet.'
              : message
                ? 'Could not load ' + title.toLowerCase()
                : 'Loading…'}
          </p>
        )}
      </div>
    </section>
  );
}

function MobileSync({ tenantId }: { tenantId: string }) {
  const [status, set] = useState('Checking mobile sync…'),
    [checking, wait] = useState(false);
  async function check() {
    wait(true);
    try {
      const { linked, subscribed } = await api('workspace', { action: 'mobileSync', tenantId });
      set(
        linked === false
          ? 'This number is not connected to the WhatsApp Business app.'
          : subscribed === false
            ? 'In the Meta App Dashboard, subscribe to smb_message_echoes under WhatsApp webhook fields. Then send a new reply from your phone.'
            : linked && subscribed
              ? 'Mobile sync is configured. Send a new reply from your phone to verify delivery.'
              : 'Could not verify mobile sync with Meta.',
      );
    } catch {
      set('Mobile sync check failed. Try again.');
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void check();
  }, [tenantId]);
  return (
    <section className="sheet stack">
      <h3>Replies from your phone</h3>
      <p role="status">{status}</p>
      <p>Phone replies appear in the inbox. Use Human review to pause the agent.</p>
      <button className="link" disabled={checking} onClick={check}>
        {checking ? 'Checking…' : 'Check again'}
      </button>
    </section>
  );
}
