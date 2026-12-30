'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { RefreshCw, Play } from 'lucide-react';
import { HQNavigation, descriptions } from './HQNavigation';
import { salesScope, type Scope } from '../lib/sales-scope';
import { SalesDemo } from './SalesDemo';
import { api, issue } from '../lib/api';
import { employeeRoles, industries, milestones, stages } from '../lib/business';
import { LeadMeta } from './LeadMeta';
import { Logo } from './Site';
import { supabase } from '../lib/supabase';
import { AuthenticatorQR } from './AuthenticatorQR';
const sections: Record<string, string[]> = {
  management: ['overview', 'businesses', 'subscriptions', 'usage', 'integrations', 'support', 'security'],
  sales: ['sales', 'sales/leads', 'sales/follow-ups', 'sales/demo', 'sales/conversions'],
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
function MFA() {
  const [factor, set] = useState<{ id: string; totp?: { uri: string; secret: string } }>(),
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
      else set({ id: r.data.id, totp: { uri: r.data.totp.uri, secret: r.data.totp.secret } });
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
                  Scan this personal QR code once in your authenticator app. Keep it private. Each new sign-in
                  will ask for a fresh six-digit code.
                </p>
                <AuthenticatorQR uri={factor.totp.uri} />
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
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  section = pathname.split('/').slice(2).join('/') || 'overview';
  const focus = params.get('id') || '';
  function go(path: string) {
    router.push('/hq/' + path);
  }
  useEffect(() => {
    search('');
    edit(null);
    msg('');
  }, [pathname]);
  const [d, set] = useState<any>(),
    [err, msg] = useState(''),
    [busy, wait] = useState(false),
    [filter, search] = useState(''),
    [draft, edit] = useState<any>();
  async function load() {
    set(await api('hq', { action: 'load' }));
  }
  useEffect(() => {
    load().catch((e) => msg(issue(e)));
    const refresh = () => {
      if (document.visibilityState === 'visible')
        load().catch((e) => {
          set(undefined);
          msg(issue(e));
        });
    };
    document.addEventListener('visibilitychange', refresh);
    const timer = setInterval(refresh, 180000);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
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
      if (action === 'create') go('sales/leads?id=' + r.id);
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
    ...(!founder ? ['access'] : []),
  ].filter((path) => path !== 'security' || Array.isArray(d.audit));
  const page = nav.includes(section) ? section : section === 'access' && founder ? 'employees' : nav[0];
  const team = page === 'sales';
  const scope: Scope = team
    ? 'team'
    : !founder || params.get('scope') === 'assigned'
      ? 'assigned'
      : 'created';
  const selected = team ? params.get('view') : null;
  const listing = team
    ? ['follow-ups', 'conversions', 'onboarding'].includes(selected || '')
      ? selected
      : 'leads'
    : page.split('/')[1];
  const projectView = page.startsWith('onboarding') || (team && listing === 'onboarding');
  const allLeads: any[] = d.leads || [];
  const scoped = salesScope(allLeads, d.projects || [], d.employee.user_id, scope);
  const leads: any[] = scoped.leads,
    projects: any[] = scoped.projects;
  const active = allLeads.find((r) => r.id === focus && r.stage !== 'Do not contact');
  const staffName = (id?: string, empty = '—') => {
    if (!id) return empty;
    const person = (d.staff || d.people || []).find((p: any) => p.user_id === id);
    return (
      person?.full_name ||
      person?.email ||
      (id === d.employee.user_id ? d.employee.full_name || email : 'Team member')
    );
  };
  const byline = (l: any) =>
    l && (
      <span className="leadByline">
        <span>
          Created by <b>{staffName(l.originator, 'Online enquiry')}</b>
        </span>
        <span>
          Assigned to <b>{staffName(l.owner_id, 'Unassigned')}</b>
        </span>
        <span>
          Closed by <b>{staffName(l.closed_by)}</b>
        </span>
      </span>
    );
  const scopeTabs = founder && !team && (
    <div className="hqTabs" aria-label="Personal lead scope">
      <button aria-pressed={scope === 'created'} onClick={() => go(page)}>
        Created by me
      </button>
      <button aria-pressed={scope === 'assigned'} onClick={() => go(page + '?scope=assigned')}>
        Assigned to me
      </button>
    </div>
  );
  const projectStep = team ? params.get('step') : page.split('/')[1];
  const records: any[] =
    page === 'security'
      ? [...d.audit, ...d.activity].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      : page === 'integrations'
        ? d.integrations
        : page === 'usage'
          ? [...d.usage, ...(d.previewUsage || []).map((x: any) => ({ ...x, name: 'Sales demos' }))].sort(
              (a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at),
            )
          : d[page] || [];
  const matches = (r: any) =>
    [
      r.company,
      r.person,
      r.phone,
      r.stage,
      r.owner_email,
      r.location,
      r.meta_assets?.page,
      r.meta_assets?.whatsapp,
    ]
      .join(' ')
      .toLowerCase()
      .includes(filter.toLowerCase());
  const pending = (r: any) => r.follow_up && !['Won', 'Lost', 'Do not contact'].includes(r.stage);
  const failures = d.queue?.filter((x: any) => x.status === 'failed') || [];
  const start = Math.min(
    Math.max(0, Number.parseInt(params.get('offset') || '0') || 0),
    Math.max(0, Math.floor((records.length - 1) / 10) * 10),
  );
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
  const emptySales = (view: string | null) => (
    <section className="sheet salesEmpty" role="status">
      <strong>
        {filter
          ? 'No matches'
          : view === 'follow-ups'
            ? 'No upcoming follow-ups'
            : view === 'conversions'
              ? 'No conversions yet'
              : view === 'onboarding'
                ? 'No clients in this view'
                : scope === 'assigned'
                  ? 'No leads assigned to you'
                  : 'No leads yet'}
      </strong>
      {filter ? (
        <button className="link" onClick={() => search('')}>
          Clear search
        </button>
      ) : (
        <small>
          {view === 'follow-ups'
            ? 'Set a follow-up date on a lead to see it here.'
            : view === 'conversions'
              ? 'Leads appear here when marked as won.'
              : view === 'onboarding'
                ? 'Client projects appear here as they enter this stage.'
                : team
                  ? 'Open My leads to add your first prospect.'
                  : scope === 'assigned'
                    ? 'This list follows the current lead owner.'
                    : 'Use Add a lead above to record your first prospect.'}
        </small>
      )}
    </section>
  );
  const query = (
    <input
      className="field"
      aria-label="Search records"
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
        <LeadMeta />
        <button disabled={busy} className="btn small">
          Save lead
        </button>
      </form>
    </details>
  );
  const cards = leads
    .filter(matches)
    .filter((r) =>
      listing === 'follow-ups' ? pending(r) : listing === 'conversions' ? r.stage === 'Won' : true,
    )
    .sort((a, b) => (listing === 'follow-ups' ? Date.parse(a.follow_up) - Date.parse(b.follow_up) : 0));
  return (
    <main className="ops hq">
      <HQNavigation
        page={page}
        nav={nav}
        title={title}
        go={go}
        signOut={async () => {
          await supabase?.auth.signOut();
          location.assign('/hq/login');
        }}
      />
      <section>
        <header className="hqHeading">
          <div>
            <h1>{title(page)}</h1>
            <p>{descriptions[page]}</p>
          </div>
          <div className="hqIdentity">
            <div>
              <strong title={email}>{d.employee.full_name || email}</strong>
              <small>{d.employee.job_title || d.employee.roles.join(' · ')}</small>
            </div>
            <button
              className="hqSoft"
              title="Refresh dashboard"
              aria-label="Refresh dashboard"
              disabled={busy}
              onClick={() =>
                load().catch((e) => {
                  set(undefined);
                  msg(issue(e));
                })
              }
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </header>
        <fieldset key={page} className="stack" disabled={busy}>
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
              {founder && (
                <div className="flexline">
                  <button className="btn small" onClick={() => go('sales/demo')}>
                    <Play size={15} /> Launch demo
                  </button>
                  <button className="link" onClick={() => go('sales/leads')}>
                    View leads →
                  </button>
                </div>
              )}
              <div className="sheet">
                <h3>Acquisition pipeline</h3>
                {stages.map((s) => (
                  <div key={s} className="hqStage">
                    <span>{s}</span>
                    <div>
                      <i
                        style={{
                          width:
                            (100 * d.stages.filter((x: any) => x.stage === s).length) /
                              Math.max(1, d.stages.length) +
                            '%',
                        }}
                      />
                    </div>
                    <b>{d.stages.filter((x: any) => x.stage === s).length}</b>
                  </div>
                ))}
              </div>
            </>
          )}
          {page.startsWith('sales') && page !== 'sales/demo' && (
            <>
              {team ? (
                <div className="salesViews" aria-label="Team sales">
                  {(
                    [
                      ['leads', founder ? 'All leads' : 'Leads', leads.length],
                      ['follow-ups', 'Follow-ups', leads.filter(pending).length],
                      ['conversions', 'Conversions', leads.filter((x) => x.stage === 'Won').length],
                      ...(d.projects ? [['onboarding', 'Onboarding', projects.length]] : []),
                    ] as const
                  ).map(([key, label, count]) => (
                    <button
                      key={key}
                      aria-pressed={listing === key}
                      onClick={() => {
                        search('');
                        go('sales?view=' + key);
                      }}
                    >
                      {label}
                      <strong>{count}</strong>
                    </button>
                  ))}
                </div>
              ) : (
                scopeTabs
              )}
              <div className="flexline">
                <button className="btn small" onClick={() => go('sales/demo')}>
                  <Play size={15} />
                  Launch demo
                </button>
                {team && (
                  <button className="link" onClick={() => go('sales/leads')}>
                    My leads →
                  </button>
                )}
              </div>
              {page === 'sales/leads' && add}
              {!projectView && (
                <>
                  {' '}
                  {query}
                  {!cards.length && emptySales(listing)}
                  {cards.map((r) => (
                    <details className="sheet" key={r.id} open={r.id === focus || undefined}>
                      <summary>
                        {r.company} · {r.stage}{' '}
                        {r.follow_up ? ' · ' + new Date(r.follow_up).toLocaleString() : ''}
                        {byline(r)}
                      </summary>
                      <div className="stack">
                        <p>
                          {r.industry} · {r.source} · {r.location}
                        </p>
                        <p>{[r.person, r.email, '+' + r.phone].filter(Boolean).join(' · ')}</p>
                        <p>{r.note}</p>
                        <details className="metaPanel">
                          <summary>
                            Meta setup ·{' '}
                            {Object.keys(r.meta_assets || {}).length ? 'Details saved' : 'Add details'}
                          </summary>
                          {['Won', 'Do not contact'].includes(r.stage) ? (
                            <LeadMeta data={r.meta_assets} readOnly />
                          ) : (
                            <form
                              key={r.meta_revision}
                              className="stack"
                              onSubmit={(e) =>
                                run('leadAssets', { ...form(e), id: r.id, revision: r.meta_revision })
                              }
                            >
                              <LeadMeta data={r.meta_assets} />
                              <label>
                                Owner email for assisted setup
                                <input
                                  type="email"
                                  name="email"
                                  defaultValue={r.email || ''}
                                  maxLength={150}
                                />
                              </label>
                              <button className="btn small" disabled={busy}>
                                Save setup details
                              </button>
                            </form>
                          )}
                        </details>
                        {assign(r)}
                        {r.stage === 'Won' && (
                          <p>
                            {milestones[d.progress?.find((x: any) => x.lead_id === r.id)?.step] ||
                              'Self-service'}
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
                              <button
                                type="button"
                                className="link"
                                onClick={() => go('sales/demo?id=' + r.id)}
                              >
                                Launch demo →
                              </button>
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
                              {new Date(x.created_at).toLocaleString()} ·{' '}
                              {x.detail?.startsWith('Assigned to ')
                                ? 'Assigned to ' + staffName(x.detail.slice(12))
                                : x.detail}
                            </small>
                          ))}
                      </div>
                    </details>
                  ))}
                </>
              )}
            </>
          )}
          {page === 'sales/demo' && (
            <SalesDemo
              onLaunch={() => void load().catch((e) => msg(issue(e)))}
              key={focus}
              lead={active}
              leads={allLeads.filter(
                (x) =>
                  x.stage !== 'Do not contact' &&
                  (!founder ||
                    x.originator === d.employee.user_id ||
                    x.owner_id === d.employee.user_id ||
                    x.id === focus),
              )}
              choose={(id) => go('sales/demo' + (id ? '?id=' + id : ''))}
            />
          )}
          {projectView && d.projects && (
            <>
              {scopeTabs}
              <div className="hqTabs">
                {['', 'testing', 'approvals'].map((key, i) => (
                  <button
                    key={key}
                    aria-pressed={(projectStep || '') === key}
                    onClick={() =>
                      go(
                        team
                          ? 'sales?view=onboarding&step=' + key
                          : 'onboarding' + (key ? '/' + key : '') + '?scope=' + scope,
                      )
                    }
                  >
                    {['All clients', 'Testing', 'Approvals'][i]}
                  </button>
                ))}
              </div>
              {query}
              {!projects.some(
                (r) => matches(r) && (!projectStep || r.step === (projectStep === 'testing' ? 4 : 5)),
              ) && emptySales('onboarding')}
              {projects
                .filter(matches)
                .filter((x) => !projectStep || x.step === (projectStep === 'testing' ? 4 : 5))
                .map((r) => (
                  <section className="sheet stack" key={r.id}>
                    <div className="flexline">
                      <h3>{r.company}</h3>
                      <span className="tag">{milestones[r.step]}</span>
                    </div>
                    {byline(allLeads.find((l) => l.id === r.lead_id))}
                    {r.manager_id && founder && <small>Onboarding manager · {staffName(r.manager_id)}</small>}
                    <progress max={6} value={r.step} />
                    <p>{r.owner_email}</p>
                    <details className="metaPanel">
                      <summary>Meta setup from sales</summary>
                      <LeadMeta readOnly data={r.sales_leads?.meta_assets} />
                    </details>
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
              {page === 'integrations' && (
                <>
                  {metrics({
                    'Connected numbers': records.filter(
                      (r) => r.health_status === 'healthy' && r.webhook_subscribed,
                    ).length,
                    'Needs attention': records.filter(
                      (r) => r.health_status !== 'healthy' || !r.webhook_subscribed,
                    ).length,
                    'Failed jobs (24h)': failures.filter(
                      (r: any) => Date.parse(r.updated_at) > Date.now() - 86400000,
                    ).length,
                  })}
                  <details className="row">
                    <summary>Recent failed jobs · {failures.length}</summary>
                    <p className="muted">
                      Check the affected business inbox for missed replies. No automatic retries are triggered
                      here.
                    </p>
                    {failures.slice(0, 20).map((r: any, i: number) => (
                      <div key={i} className="flexline row">
                        <b>
                          {company(r.tenant_id)} · {r.job_type}
                        </b>
                        <small>{new Date(r.updated_at).toLocaleString()}</small>
                      </div>
                    ))}
                  </details>
                  <h3>WhatsApp connections</h3>
                </>
              )}
              {records.length > 10 && (
                <div className="flexline">
                  <small>
                    {start + 1}–{Math.min(start + 10, records.length)} of {records.length} loaded
                  </small>
                  <div className="flexline">
                    <button
                      className="hqSoft"
                      disabled={!start}
                      onClick={() => go(page + '?offset=' + (start - 10))}
                    >
                      Previous
                    </button>
                    <button
                      className="hqSoft"
                      disabled={start + 10 >= records.length}
                      onClick={() => go(page + '?offset=' + (start + 10))}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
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
              {records.slice(start, start + 10).map((r: any, i: number) => (
                <div key={start + i} className="row">
                  <b>{r.name || company(r.tenant_id) || r.action}</b>
                  <dl className="hqFacts">
                    {Object.entries(r)
                      .filter(([k]) => !['tenant_id', 'id', 'name'].includes(k))
                      .map(([k, v]) => (
                        <div key={k}>
                          <dt>
                            {k === 'webhook_subscribed'
                              ? 'Incoming messages enabled'
                              : k === 'last_health_check_at'
                                ? 'Last checked'
                                : k.replaceAll('_', ' ')}
                          </dt>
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
              <details className="sheet">
                <summary>Pending access requests · {d.requests.length}</summary>
                {!d.requests.length && <p>No requests waiting.</p>}
                {d.requests.map((x: any) => (
                  <p key={x.id}>
                    {d.staff.find((y: any) => y.user_id === x.employee)?.email} requested {x.role} ·{' '}
                    {x.reason}
                  </p>
                ))}
              </details>
              {[...d.staff.filter((x: any) => x.active), ...d.staff.filter((x: any) => !x.active), {}].map(
                (s: any) => (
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
                ),
              )}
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
