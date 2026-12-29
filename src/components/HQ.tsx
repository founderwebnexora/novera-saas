'use client';
import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { api, issue } from '../lib/api';
import { employeeRoles, industries, milestones, stages } from '../lib/business';
import { Logo, Demo, ThemeSwitch } from './Site';
import { supabase } from '../lib/supabase';
const sections: Record<string, string[]> = {
  management: ['overview', 'businesses', 'subscriptions', 'usage', 'integrations', 'support', 'security'],
  sales: ['sales', 'sales/leads', 'sales/follow-ups', 'sales/demo', 'sales/conversions', 'sales/performance'],
  projects: ['onboarding', 'onboarding/testing', 'onboarding/approvals'],
  founder: ['employees'],
};
const titles: Record<string, string> = {
  overview: 'Company overview',
  sales: 'Sales overview',
  'sales/leads': 'My leads',
  'sales/demo': 'Launch demo',
  onboarding: 'Client onboarding',
  usage: 'Usage & costs',
  integrations: 'Integration health',
  employees: 'Employees & access',
  access: 'Access requests',
  security: 'Security & audit',
};
const title = (path: string) =>
  titles[path] ||
  path
    .split('/')
    .at(-1)!
    .replace(/^./, (s) => s.toUpperCase());
const form = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};
function SignOut() {
  return (
    <button
      className="link"
      onClick={async () => {
        await supabase?.auth.signOut();
        location.assign('/hq/login');
      }}
    >
      Sign out
    </button>
  );
}
function setupQr(uri: string) {
  const svg = uri.slice(uri.indexOf(',') + 1).trim();
  return svg.startsWith('<') ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : uri;
}
function MFA() {
  const [factor, set] = useState<{ id: string; totp?: { qr_code: string; secret: string } }>(),
    [busy, wait] = useState(false),
    [code, typeCode] = useState(''),
    [error, msg] = useState('');
  async function start() {
    if (busy) return;
    wait(true);
    msg('');
    try {
      const mfa = supabase!.auth.mfa;
      const factors = await mfa.listFactors();
      if (factors.error) return msg(factors.error.message);
      if (factors.data.totp.length) return set({ id: factors.data.totp[0].id });
      const r = await mfa.enroll({
        factorType: 'totp',
        issuer: 'Novera HQ',
        friendlyName: 'Novera ' + Date.now(),
      });
      if (r.error) msg(r.error.message);
      else set(r.data);
    } catch {
      msg('Could not start verification. Check your connection and try again.');
    } finally {
      wait(false);
    }
  }
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!factor || busy || code.length !== 6) return;
    wait(true);
    msg('');
    try {
      const r = await supabase!.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (!r.error) return location.reload();
      typeCode('');
      if (r.error.status === 429) msg('Too many attempts. Wait a few minutes before trying again.');
      else if (r.error.code === 'mfa_verification_failed' || r.error.code === 'mfa_challenge_expired')
        msg(
          'Code rejected. Check that your phone uses automatic time and enter a fresh code from the matching Novera entry.',
        );
      else msg(r.error.message);
    } catch {
      msg('Could not confirm verification. Check your connection before trying again.');
    } finally {
      wait(false);
    }
  }
  return (
    <div className="centered">
      <div className="sheet stack">
        <Logo />
        <h1>Verify staff access</h1>
        {factor ? (
          <form className="stack min-w-0" onSubmit={verify}>
            {factor.totp ? (
              <>
                <p>
                  Scan this QR code in your authenticator app. Use the newly added entry and keep this page
                  open until verification succeeds.
                </p>
                {/* Render Supabase's private enrollment QR locally, never through an image service. */}
                <img
                  src={setupQr(factor.totp.qr_code)}
                  width={200}
                  height={200}
                  className="mx-auto max-w-full rounded-lg bg-white p-2"
                  alt="Private authenticator setup QR code"
                />
                <details>
                  <summary className="cursor-pointer">Can’t scan? Enter a setup key</summary>
                  <p>Choose a time-based key. Keep this key private.</p>
                  <code className="select-all break-all">{factor.totp.secret}</code>
                </details>
              </>
            ) : (
              <p>Use the current six-digit code from your existing authenticator entry.</p>
            )}
            <label>
              Authenticator code
              <input
                required
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                placeholder="000 000"
                value={code}
                disabled={busy}
                onChange={(e) => typeCode(e.target.value.replace(/\s/g, '').replace(/\D/g, '').slice(0, 6))}
              />
            </label>
            <button className="btn" disabled={busy || code.length !== 6}>
              {busy ? 'Verifying…' : 'Verify'}
            </button>
          </form>
        ) : (
          <button className="btn" onClick={start} disabled={busy}>
            Continue with authenticator
          </button>
        )}
        <p role="alert">{error}</p>
        <SignOut />
      </div>
    </div>
  );
}
export function HQ({ section, email }: { section: string; email: string }) {
  const [d, set] = useState<any>(),
    [err, msg] = useState(''),
    [busy, wait] = useState(false),
    [filter, search] = useState(''),
    [focus, pick] = useState(''),
    [draft, edit] = useState<any>();
  async function load() {
    set(await api('hq', { action: 'load' }));
  }
  useEffect(() => {
    load().catch((e) => msg(issue(e)));
    pick(new URLSearchParams(location.search).get('id') || '');
  }, []);
  async function run(action: string, details: object = {}) {
    if (busy) return;
    wait(true);
    msg('');
    try {
      const r = await api('hq', { ...details, action });
      if (r.draft) {
        edit({ ...r, id: (details as any).id });
        return;
      }
      await load();
      edit(null);
      msg('Saved');
      if (action === 'create') location.assign('/hq/sales/leads?id=' + r.id);
    } catch (e) {
      msg(issue(e));
    } finally {
      wait(false);
    }
  }
  if (!d)
    return err.includes('authenticator') ? (
      <MFA />
    ) : (
      <main className="centered">
        <section className="sheet stack">
          <Logo />
          <p>{err || 'Checking staff permissions…'}</p>
          <SignOut />
        </section>
      </main>
    );
  const founder = d.employee.roles.includes('founder');
  const nav = [
    ...Object.entries(sections)
      .filter(([role]) => founder || d.employee.roles.includes(role))
      .flatMap(([, items]) => items),
    'access',
  ];
  const page = nav.includes(section) ? section : nav[0];
  const leads: any[] = d.leads || [],
    projects: any[] = d.projects || [],
    active = leads.find((r) => r.id === focus);
  const records: any[] =
    page === 'security'
      ? [...d.audit, ...d.activity]
      : page === 'integrations'
        ? [...d.integrations, ...d.queue.filter((x: any) => x.status === 'failed')]
        : d[page] || [];
  const matches = (r: any) =>
    [r.company, r.person, r.phone, r.stage, r.owner_email, r.location]
      .join(' ')
      .toLowerCase()
      .includes(filter.toLowerCase());
  const pending = (r: any) => r.follow_up && !['Won', 'Lost', 'Do not contact'].includes(r.stage);
  const demoPath = '/hq/sales/demo';
  const company = (id: string) => d.businesses?.find((b: any) => b.id === id)?.name;
  const metrics = (entries: Record<string, any>) => (
    <section className="metrics">
      {Object.entries(entries).map(([k, v]) => (
        <article key={k}>
          <small>{k}</small>
          <h2>{v}</h2>
        </article>
      ))}
    </section>
  );
  const assign = (r: any, project = false) =>
    founder && (
      <label className="field">
        Assign {project ? 'project manager' : 'representative'}
        <select
          value={(project ? r.manager_id : r.owner_id) || ''}
          onChange={(e) => run('assign', { employee: e.target.value, id: r.id, project })}
        >
          <option value="" disabled>
            Unassigned
          </option>
          {d.staff
            .filter(
              (x: any) =>
                x.active && (x.roles.includes('founder') || x.roles.includes(project ? 'projects' : 'sales')),
            )
            .map((x: any) => (
              <option key={x.user_id} value={x.user_id}>
                {x.full_name || x.email}
              </option>
            ))}
        </select>
      </label>
    );
  const query = (
    <input
      className="field"
      placeholder="Search records"
      value={filter}
      onChange={(e) => search(e.target.value)}
    />
  );
  const add = (
    <details className="sheet">
      <summary>+ Add a lead</summary>
      <form className="stack" onSubmit={(e) => run('create', form(e))}>
        <div className="fields">
          {['company', 'person', 'phone', 'email', 'location', 'note'].map((k) => (
            <label key={k}>
              {k === 'phone' ? 'Phone with country code' : title(k)}
              <input
                required={k === 'company' || k === 'phone'}
                name={k}
                type={k === 'email' ? 'email' : 'text'}
              />
            </label>
          ))}
          <label>
            Industry
            <select name="industry">
              {industries.map(([x]) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Source
            <select name="source">
              {['Meeting', 'Prospecting', 'Referral', 'Inbound'].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <button className="btn small">Save lead</button>
      </form>
    </details>
  );
  const cards = leads
    .filter(matches)
    .filter((r) =>
      page === 'sales/follow-ups' ? pending(r) : page === 'sales/conversions' ? r.stage === 'Won' : true,
    )
    .sort((a, b) => (page === 'sales/follow-ups' ? Date.parse(a.follow_up) - Date.parse(b.follow_up) : 0));
  return (
    <main className="ops">
      <aside>
        <Logo />
        <ThemeSwitch />
        <small>HQ / {d.employee.job_title || d.employee.roles.join(' + ')}</small>
        <select
          className="hqPicker"
          aria-label="HQ section"
          value={page}
          onChange={(event) => {
            const destination = event.currentTarget.value;
            if (nav.includes(destination)) location.assign('/hq/' + destination);
          }}
        >
          {nav.map((p) => (
            <option key={p} value={p}>
              {title(p)}
            </option>
          ))}
        </select>
        <nav>
          {nav.map((p) => (
            <Link aria-current={page === p ? 'page' : undefined} key={p} href={'/hq/' + p}>
              {title(p)}
            </Link>
          ))}
        </nav>
        <SignOut />
      </aside>
      <section>
        <div className="flexline">
          <h1>{title(page)}</h1>
          <small title={email}>{d.employee.full_name || email}</small>
        </div>
        <fieldset className="stack" disabled={busy}>
          {page === 'overview' && (
            <>
              {metrics({
                Businesses: d.businesses.length,
                'Active plans': d.subscriptions.filter((r: any) => r.state === 'active').length,
                'Indicative MRR':
                  '₹' +
                  d.subscriptions.reduce(
                    (n: number, x: any) => (x.state === 'active' ? n + x.amount_inr : n),
                    0,
                  ),
                'Sales leads': d.stages.length,
                Won: d.stages.filter((x: any) => x.stage === 'Won').length,
                'In setup': d.milestones.filter((x: any) => x.step < 6).length,
              })}
              <div className="sheet">
                <h3>Acquisition pipeline</h3>
                {stages.map((s) => (
                  <div key={s} className="row flexline">
                    {s}
                    <b>{d.stages.filter((x: any) => x.stage === s).length}</b>
                  </div>
                ))}
              </div>
            </>
          )}
          {page.startsWith('sales') && page !== 'sales/demo' && (
            <>
              {metrics({
                Leads: leads.length,
                'Calls due': leads.filter((r) => pending(r) && Date.parse(r.follow_up) <= Date.now()).length,
                Won: leads.filter((r) => r.stage === 'Won').length,
              })}
              {page === 'sales/performance' && (
                <div className="sheet stack">
                  <label>
                    Personal referral link
                    <input
                      readOnly
                      onFocus={(e) => e.target.select()}
                      value={location.origin + '/demo?ref=' + d.employee.user_id}
                    />
                  </label>
                  <p>
                    Recorded demo links ·{' '}
                    {d.activities?.filter(
                      (x: any) => x.detail === 'Demo link created' && x.actor === d.employee.user_id,
                    ).length || 0}
                  </p>
                </div>
              )}
              {add}
              {query}
              {!cards.length && <p>No matching leads yet.</p>}
              {cards.map((r) => (
                <details className="sheet" key={r.id} open={r.id === focus || undefined}>
                  <summary>
                    {r.company} · {r.stage}{' '}
                    {r.follow_up ? ' · ' + new Date(r.follow_up).toLocaleString() : ''}
                  </summary>
                  <div className="stack">
                    <p>
                      {r.industry} · {r.source} · {r.location}
                    </p>
                    <p>
                      {r.person} · {r.email} · {r.phone}
                    </p>
                    <p>{r.note}</p>
                    {assign(r)}
                    {r.stage === 'Won' && (
                      <p>
                        {milestones[d.progress?.find((x: any) => x.lead_id === r.id)?.step] || 'Self-service'}
                      </p>
                    )}
                    {r.stage !== 'Do not contact' && (
                      <>
                        <div className="flexline">
                          {r.consent_at && (
                            <a className="link" href={'tel:+' + r.phone}>
                              Call {r.person}
                            </a>
                          )}
                          <Link className="link" href={demoPath + '?id=' + r.id}>
                            Launch demo →
                          </Link>
                        </div>
                        <form
                          className="stack"
                          onSubmit={(e) => {
                            const f = form(e);
                            void run('activity', {
                              ...f,
                              id: r.id,
                              followUp: f.followUp ? new Date(String(f.followUp)).toISOString() : null,
                            });
                          }}
                        >
                          <div className="fields">
                            <label>
                              Stage
                              <select name="stage" defaultValue={r.stage}>
                                {stages.map((x) => (
                                  <option key={x} disabled={!founder && r.stage === 'Won' && x !== 'Won'}>
                                    {x}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Plan
                              <select name="plan" defaultValue={r.plan}>
                                <option value="self">Self-Service</option>
                                <option value="assisted">Assisted Setup</option>
                              </select>
                            </label>
                            <label>
                              Next contact in local time
                              <input
                                type="datetime-local"
                                name="followUp"
                                defaultValue={
                                  r.follow_up
                                    ? new Date(
                                        Date.parse(r.follow_up) -
                                          new Date(r.follow_up).getTimezoneOffset() * 60000,
                                      )
                                        .toISOString()
                                        .slice(0, 16)
                                    : ''
                                }
                              />
                            </label>
                            <label>
                              Call or meeting notes
                              <input name="detail" />
                            </label>
                          </div>
                          <button className="btn small">Record outcome</button>
                        </form>
                      </>
                    )}
                    {d.activities
                      ?.filter((x: any) => x.lead_id === r.id)
                      .map((x: any) => (
                        <small key={x.id}>
                          {new Date(x.created_at).toLocaleString()} · {x.detail}
                        </small>
                      ))}
                  </div>
                </details>
              ))}
            </>
          )}
          {page === 'sales/demo' && (
            <>
              <label className="field">
                Select a prospect
                <select value={focus} onChange={(e) => pick(e.target.value)}>
                  <option value="">Choose lead</option>
                  {leads
                    .filter((x) => x.stage !== 'Do not contact')
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.company}
                      </option>
                    ))}
                </select>
              </label>
              {active ? (
                <Demo key={focus} lead={focus} initialName={active.company} initial={active.industry} />
              ) : (
                add
              )}
            </>
          )}
          {page.startsWith('onboarding') && (
            <>
              {query}
              {projects.length === 0 && <p>No projects assigned.</p>}
              {projects
                .filter(matches)
                .filter((x) => page === 'onboarding' || x.step === (page.endsWith('testing') ? 4 : 5))
                .map((r) => (
                  <section className="sheet stack" key={r.id}>
                    <div className="flexline">
                      <h3>{r.company}</h3>
                      <span className="tag">{milestones[r.step]}</span>
                    </div>
                    <progress max={6} value={r.step} />
                    <p>{r.owner_email}</p>
                    {r.step < 6 && (
                      <>
                        {assign(r, true)}
                        <form className="stack" onSubmit={(e) => run('project', { ...form(e), id: r.id })}>
                          <label>
                            Current step
                            <select name="step" defaultValue={r.step}>
                              {milestones.map((s, i) => (
                                <option key={s} value={i}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Implementation notes
                            <textarea name="notes" defaultValue={r.notes} />
                          </label>
                          <button className="btn small">Update project</button>
                        </form>
                        {r.tenant_id ? (
                          <button className="link" onClick={() => run('draft', { id: r.id })}>
                            Review business draft
                          </button>
                        ) : (
                          <p>Waiting for the owner to register with this email and business name.</p>
                        )}
                        {draft?.id === r.id && (
                          <form
                            className="stack"
                            onSubmit={(e) =>
                              run('draft', { id: r.id, changes: form(e), revision: draft.revision })
                            }
                          >
                            {['knowledge', 'hours', 'staff', 'questions', 'handoff'].map((k) => (
                              <label key={k}>
                                {title(k)}
                                <textarea name={k} defaultValue={draft.draft[k]} />
                              </label>
                            ))}
                            <button className="btn">Save draft for owner review</button>
                          </form>
                        )}
                      </>
                    )}
                  </section>
                ))}
            </>
          )}
          {['businesses', 'subscriptions', 'usage', 'integrations', 'support', 'security'].includes(page) && (
            <section className="sheet">
              <p className="muted">
                Showing up to 1,000 records per source.{' '}
                {page === 'subscriptions'
                  ? 'Record changes here after confirming payment. This does not charge customers or change access.'
                  : ''}
              </p>
              {page === 'usage' && (
                <>
                  {!d.ratesConfigured && (
                    <p className="row">Model rates are missing. Zero cost entries may be unpriced.</p>
                  )}
                  {metrics({
                    'Input tokens': records
                      .reduce((n, r) => n + Number(r.input_tokens || 0), 0)
                      .toLocaleString(),
                    'Output tokens': records
                      .reduce((n, r) => n + Number(r.output_tokens || 0), 0)
                      .toLocaleString(),
                    'Recorded cost (USD)':
                      '$' + records.reduce((n, r) => n + Number(r.estimated_cost_usd || 0), 0).toFixed(4),
                  })}
                </>
              )}
              {!records.length && <p className="row">No records here yet.</p>}
              {records.map((r: any, i: number) => (
                <div key={i} className="row">
                  <b>{r.name || company(r.tenant_id) || r.action}</b>
                  <dl className="hqFacts">
                    {Object.entries(r)
                      .filter(([k]) => !['tenant_id', 'id', 'name'].includes(k))
                      .map(([k, v]) => (
                        <div key={k}>
                          <dt>{k.replaceAll('_', ' ')}</dt>
                          <dd>
                            {v && k.endsWith('_at')
                              ? new Date(String(v)).toLocaleString()
                              : typeof v === 'boolean'
                                ? v
                                  ? 'Yes'
                                  : 'No'
                                : String(v ?? '—')}
                          </dd>
                        </div>
                      ))}
                  </dl>
                  {page === 'support' && (
                    <select
                      className="tag"
                      value={r.status}
                      onChange={(e) => run('support', { id: r.id, status: e.target.value })}
                    >
                      {['Open', 'In progress', 'Resolved'].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  )}
                  {page === 'subscriptions' && (
                    <form
                      className="flexline"
                      onSubmit={(e) => run('subscription', { ...form(e), id: r.tenant_id })}
                    >
                      <select name="plan" defaultValue={r.plan}>
                        <option value="self">Self-Service</option>
                        <option value="assisted">Assisted</option>
                      </select>
                      <select name="state" defaultValue={r.state}>
                        {['pending', 'trial', 'active', 'paused', 'cancelled'].map((s) => (
                          <option key={s} disabled={s === 'pending'}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <button className="link">Update record</button>
                    </form>
                  )}
                </div>
              ))}
            </section>
          )}
          {page === 'employees' && (
            <>
              {d.requests.map((x: any) => (
                <p key={x.id}>
                  {d.staff.find((y: any) => y.user_id === x.employee)?.email} requested {x.role} · {x.reason}
                </p>
              ))}
              {[{}, ...d.staff].map((s: any) => (
                <form
                  key={s.user_id || 'invite'}
                  className="sheet stack"
                  onSubmit={(e) => {
                    const f = form(e);
                    const roles = new FormData(e.currentTarget).getAll('roles');
                    void run(s.user_id ? 'roles' : 'invite', {
                      ...f,
                      id: s.user_id,
                      roles,
                      active: f.active === 'on',
                    });
                  }}
                >
                  {s.email ? (
                    <div>
                      <b>{s.full_name || s.email}</b>
                      {s.job_title && <p>{s.job_title}</p>}
                      {s.full_name && <small>{s.email}</small>}
                    </div>
                  ) : (
                    <label>
                      Invite an employee
                      <input name="email" type="email" required />
                    </label>
                  )}
                  {!s.roles?.includes('founder') ? (
                    <>
                      <div className="flexline">
                        {employeeRoles.map((role) => (
                          <label key={role}>
                            <input
                              type="checkbox"
                              name="roles"
                              value={role}
                              defaultChecked={s.roles?.includes(role)}
                            />{' '}
                            {role}
                          </label>
                        ))}
                      </div>
                      {s.user_id && (
                        <>
                          <label>
                            <input name="active" type="checkbox" defaultChecked={s.active} /> Active
                          </label>
                          <label>
                            Access expiry (UTC)
                            <input type="date" name="expires" defaultValue={s.expires_at?.slice(0, 10)} />
                          </label>
                        </>
                      )}
                      <button className="btn small">
                        {s.user_id ? 'Apply permissions' : 'Send invitation'}
                      </button>
                    </>
                  ) : (
                    <small>Protected founder account</small>
                  )}
                </form>
              ))}
            </>
          )}
          {page === 'access' && (
            <form className="sheet stack" onSubmit={(e) => run('request', form(e))}>
              <label>
                Additional role
                <select name="role">
                  {employeeRoles.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <label>
                Reason
                <textarea required name="reason" />
              </label>
              <button className="btn small">Send to founder</button>
            </form>
          )}
        </fieldset>
        {err && (
          <button className="toast" role="status" onClick={() => msg('')}>
            {err} ×
          </button>
        )}
      </section>
    </main>
  );
}
