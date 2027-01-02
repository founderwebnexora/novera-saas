'use client';
import '../app/try/chat.css';
import { useEffect, useState, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Send,
  RotateCcw,
  MessageCircle,
  MapPin,
  Copy,
  ArrowRight,
  Check,
  MonitorSmartphone,
  WandSparkles,
  Globe2,
  LoaderCircle,
} from 'lucide-react';
import { api, issue } from '../lib/api';
import { industries, scenario } from '../lib/business';
import { examples, distinctOffers, lines, limits, type Expansion } from '../lib/sales-preview';

const labels: Record<keyof Expansion, string> = {
  identity: 'Business introduction',
  hours: 'Opening hours',
  offers: 'Extra products & services',
  policies: 'Business policies',
  process: 'How requests work',
  recommendations: 'Recommendations',
  handoff: 'Callback guidance',
  faq: 'Customer questions',
};
type Session = { offers: string[]; name: string; location: string; expires: string; token: string };
type Turn = { from: 'ai' | 'customer'; text: string };
function SampleSale({ session }: { session: Session }) {
  const [index, pick] = useState(0),
    [step, advance] = useState(0),
    [quantity, qty] = useState(1);
  const options = session.offers.filter((item) => /₹\s*[0-9]/.test(item));
  if (!options.length) return null;
  const item = options[index],
    price = Number(item.match(/₹\s*([\d,]+(?:\.\d{1,2})?)/)?.[1].replaceAll(',', ''));
  if (!Number.isFinite(price)) return null;
  const title = [
    'Build a sample quote',
    'Sample quotation',
    'Simulated checkout',
    'Sample receipt',
    'Simulated fulfilment',
  ][step];
  return (
    <details className="trialSale">
      <summary>{title}</summary>
      <div>
        <b>{session.name}</b>
        <small>Simulation only · No money or orders</small>
        {step === 0 ? (
          <>
            <select aria-label="Sample item" value={index} onChange={(e) => pick(+e.target.value)}>
              {options.map((offer, i) => (
                <option key={i} value={i}>
                  {offer}
                </option>
              ))}
            </select>
            <label>
              Quantity{' '}
              <select value={quantity} onChange={(e) => qty(+e.target.value)}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <span>
            {item} × {quantity}
          </span>
        )}
        <strong>
          {step >= 3 ? 'Simulated payment' : 'Total'} · ₹
          {(price * quantity).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </strong>
        {step === 4 && <span>Prepared → Handover complete · Demo only</span>}
        <button type="button" onClick={() => advance((step + 1) % 5)}>
          {
            [
              'Create quotation',
              'Accept sample quote',
              'Simulate payment',
              'Simulate fulfilment',
              'Start another example',
            ][step]
          }
        </button>
        {(step === 1 || step === 3) && (
          <button type="button" onClick={() => window.print()}>
            Print or save sample PDF
          </button>
        )}
      </div>
    </details>
  );
}
function Chat({ session }: { session: Session }) {
  const [messages, set] = useState<Turn[]>([]),
    [q, write] = useState(''),
    [busy, wait] = useState(false),
    [err, warn] = useState(''),
    [expired, expire] = useState(false);
  const [example, reset] = useState(0);
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => expire(true), Math.max(0, Date.parse(session.expires) - Date.now()));
    return () => clearTimeout(timer);
  }, [session.expires]);
  useEffect(() => {
    const el = pane.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [busy, messages, err]);
  async function ask(text: string) {
    if (busy || expired || !text.trim()) return;
    wait(true);
    warn('');
    write('');
    const next: Turn[] = [...messages, { from: 'customer', text }];
    set(next);
    try {
      const result = await api(
        'preview',
        { token: session.token, question: text, previous: messages.slice(-10) },
        true,
      );
      set([...next, { from: 'ai', text: result.reply }]);
    } catch (e) {
      set(messages);
      write(text);
      warn(issue(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="tryChat">
      <div className="tryBar">
        <span>{session.name.slice(0, 1).toUpperCase()}</span>
        <div>
          <strong>{session.name}</strong>
          <small>{busy ? 'Typing…' : session.location}</small>
        </div>
        <button
          type="button"
          aria-label="Clear chat"
          disabled={busy}
          onClick={() => {
            reset((n) => n + 1);
            set([]);
            write('');
            warn('');
          }}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div className="tryThread" ref={pane} role="log" aria-live="polite">
        <small>AI demo · Sample details and prices · No real orders</small>
        {!expired && <SampleSale key={example} session={session} />}
        {!messages.length && (
          <div className="tryEmpty">
            <MessageCircle size={25} />
            <strong>Try asking as a customer</strong>
            <p>Use sample details. Keep personal information private.</p>
            {['What do you offer?', 'Where are you located?', 'When are you open?'].map((x) => (
              <button type="button" key={x} disabled={expired} onClick={() => void ask(x)}>
                {x}
              </button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={'tryBubble ' + m.from}>
            {m.text}
          </div>
        ))}
        {busy && (
          <div className="tryBubble ai" aria-label="Typing">
            •••
          </div>
        )}
        {err && <p role="alert">{err}</p>}
      </div>
      {expired ? (
        <p className="tryEnd">This demo has ended.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <input
            aria-label="Customer message"
            placeholder="Type a message"
            autoComplete="off"
            value={q}
            onChange={(e) => write(e.target.value)}
            maxLength={500}
          />
          <button aria-label="Send" disabled={busy || !q.trim()}>
            <Send size={18} />
          </button>
        </form>
      )}
    </div>
  );
}
export function GuestPreview() {
  const [session, show] = useState<Session>(),
    [err, warn] = useState('');
  useEffect(() => {
    const token = location.hash.slice(1);
    let active = true;
    api('preview', { action: 'open', token }, true)
      .then((r) => {
        if (active) show({ ...r, token });
      })
      .catch((e) => {
        if (active) warn(issue(e));
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="guestTry">
      {session ? <Chat session={session} /> : <p role="status">{err || 'Opening your demo…'}</p>}
    </main>
  );
}
export function SalesDemo({
  lead,
  leads,
  choose,
  onLaunch,
}: {
  onLaunch: () => void;
  lead?: any;
  leads: any[];
  choose: (v: string) => void;
}) {
  const [industry, select] = useState(scenario(lead?.industry)[0]),
    [name, rename] = useState(lead?.company || ''),
    [place, locate] = useState(lead?.location || ''),
    [items, edit] = useState(examples[industry]),
    [language, speak] = useState('English');
  const [profile, review] = useState<Expansion>(),
    [research, showResearch] = useState(false),
    [publicNotes, notes] = useState(''),
    [sources, cite] = useState<{ url: string; title: string }[]>([]),
    [approved, approve] = useState(false),
    [task, setTask] = useState('');
  const extras = distinctOffers(items, profile?.offers);
  const ready = !!(name.trim() && place.trim() && items.trim());
  const inputs = {
    lead: lead?.id,
    industry,
    name,
    location: place,
    items,
    language,
    publicNotes: research && approved ? publicNotes : '',
  };
  function resetDraft() {
    review(undefined);
    notes('');
    cite([]);
    approve(false);
    warn('');
  }
  async function generate(action: 'researchPreview' | 'generatePreview') {
    if (busy || !ready) return;
    if (profile && !confirm('Replace the edited draft with a new profile?')) return;
    wait(true);
    setTask(action);
    warn('');
    try {
      const result = await api('hq', { action, ...inputs });
      if (action === 'researchPreview') {
        review(undefined);
        approve(false);
        notes(result.notes);
        cite(result.sources);
        if (!result.notes)
          warn('No reliable match found. Check the name and location or generate from your own details.');
      } else review(result.profile);
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
      setTask('');
    }
  }
  const [session, launch] = useState<Session>(),
    [busy, wait] = useState(false),
    [err, warn] = useState(''),
    [copied, copy] = useState(false);
  const [active, list] = useState<any[]>([]),
    [editing, modify] = useState('');
  const refresh = () =>
    api('hq', { action: 'listPreviews' })
      .then((r) => list(r.rows))
      .catch((e) => warn(issue(e)));
  useEffect(() => {
    if (!session) void refresh();
  }, [session]);
  function fill(r: any) {
    const s = r.settings;
    select(s.industry);
    rename(s.name);
    locate(s.location);
    speak(s.language);
    edit(s.items);
    review(s.profile);
    notes(s.publicNotes || '');
    showResearch(!!s.publicNotes);
    approve(!!s.publicNotes);
    cite([]);
  }
  async function control(r: any, action: string) {
    if (busy) return;
    if (action === 'editPreview') {
      fill(r);
      modify(r.preview_id);
      return;
    }
    if (
      action !== 'extendPreview' &&
      !confirm(
        action === 'revokePreview'
          ? 'End access for everyone with this link?'
          : 'Replace this link? The old QR and link will stop working.',
      )
    )
      return;
    wait(true);
    warn('');
    try {
      const result = await api('hq', { action, id: r.preview_id });
      if (action === 'replacePreviewLink') {
        const s = result.settings;
        fill(result);
        launch({
          token: result.token,
          expires: result.expires,
          name: s.name,
          location: s.location,
          offers: [...lines(s.items), ...distinctOffers(s.items, s.profile?.offers)],
        });
      } else await refresh();
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(
      () => {
        launch(undefined);
        warn('Demo expired. Start a new demo to issue a fresh link.');
      },
      Math.max(0, Date.parse(session.expires) - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session]);
  async function change() {
    if (busy) return;
    wait(true);
    warn('');
    copy(false);
    try {
      if (editing) {
        await api('hq', { ...inputs, lead: undefined, action: 'editPreview', id: editing, profile });
        modify('');
        await refresh();
      } else if (session) {
        await api('hq', { action: 'endPreview', token: session.token });
        launch(undefined);
      } else {
        const result = await api('hq', {
          action: 'startPreview',
          ...inputs,
          profile,
        });
        launch({ ...result, name, location: place, offers: [...lines(items), ...extras] });
        if (lead) onLaunch();
      }
    } catch (e) {
      warn(issue(e));
    } finally {
      wait(false);
    }
  }
  const url = session ? location.origin + '/try#' + session.token : '';
  return (
    <div className={'launchGrid' + (session ? ' running' : '')}>
      {session ? (
        <div className="sheet shareDemo">
          <MonitorSmartphone size={24} />
          <h2>Scan to chat with {session.name}</h2>
          <p>
            Scan to open just the customer chat. Anyone with the link can try this business until{' '}
            {new Date(session.expires).toLocaleString()}.
          </p>
          <QRCodeSVG
            value={url}
            marginSize={5}
            size={192}
            style={{ background: 'white', maxWidth: '100%', height: 'auto' }}
          />
          <button
            type="button"
            className="hqSoft"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                copy(true);
              } catch {
                warn('Copy the link from the field below.');
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? 'Copied' : 'Copy private link'}
          </button>
          {err && (
            <input aria-label="Private demo link" value={url} readOnly onFocus={(e) => e.target.select()} />
          )}
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              launch(undefined);
              copy(false);
            }}
          >
            Keep link active & return
          </button>
          <button type="button" className="link" disabled={busy} onClick={change}>
            End demo & edit
          </button>
          {err && <p role="alert">{err}</p>}
        </div>
      ) : (
        <form
          className="sheet stack"
          onSubmit={(e) => {
            e.preventDefault();
            void change();
          }}
        >
          {!editing && active.length > 0 && (
            <details>
              <summary>Active demos ({active.length})</summary>
              {active.map((r) => (
                <div className="trialEntry" key={r.preview_id}>
                  <strong>{r.settings.name}</strong>
                  <small>Expires {new Date(r.expires_at).toLocaleString()}</small>
                  <div className="flexline">
                    {Object.entries({
                      editPreview: 'Edit',
                      extendPreview: 'Renew 7 days',
                      replacePreviewLink: 'Replace QR',
                      revokePreview: 'End',
                    }).map(([action, title]) => (
                      <button
                        className="link"
                        key={action}
                        disabled={busy}
                        type="button"
                        onClick={() => void control(r, action)}
                      >
                        {title}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </details>
          )}
          {editing && (
            <p>
              Editing an active link. Visitors see changes on reload.{' '}
              <button className="link" type="button" onClick={() => modify('')}>
                Cancel edit
              </button>
            </p>
          )}
          <fieldset disabled={busy} className="briefInputs">
            <div className="flexline">
              <h2>Business details</h2>
              <small>7-day private link</small>
            </div>
            {profile && <small>Remove the draft below to change the business or starting items.</small>}
            {!editing && leads.length > 0 && (
              <label>
                Use a saved lead · Optional
                <select disabled={!!profile} value={lead?.id || ''} onChange={(e) => choose(e.target.value)}>
                  <option value="">Start without a lead</option>
                  {leads.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.company}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="tryFields">
              <label>
                Industry
                <select
                  disabled={!!profile}
                  value={industry}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (
                      items !== examples[industry] &&
                      !confirm('Replace edited items with examples for this industry?')
                    )
                      return;
                    resetDraft();
                    select(value);
                    edit(examples[value]);
                  }}
                >
                  {industries.map(([k]) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Business name
                <input
                  required
                  maxLength={80}
                  placeholder={scenario(industry)[1]}
                  disabled={!!profile}
                  value={name}
                  onChange={(e) => {
                    resetDraft();
                    rename(e.target.value);
                  }}
                />
              </label>
              <label>
                Location
                <input
                  required
                  maxLength={120}
                  placeholder="Banjara Hills, Hyderabad"
                  disabled={!!profile}
                  value={place}
                  onChange={(e) => {
                    resetDraft();
                    locate(e.target.value);
                  }}
                />
              </label>
              <label>
                Reply language
                <select value={language} onChange={(e) => speak(e.target.value)}>
                  {['English', 'Hindi', 'Telugu'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Products or services
              <textarea
                rows={4}
                required
                maxLength={1200}
                disabled={!!profile}
                value={items}
                onChange={(e) => edit(e.target.value)}
              />
            </label>
            <small>Start with a few bestsellers and prices. Your entries take priority.</small>
            <div className="demoAssist">
              <label className="researchChoice">
                <input
                  type="checkbox"
                  checked={research}
                  onChange={(e) => {
                    if (profile && !confirm('Clear this draft to change the research settings?')) return;
                    resetDraft();
                    showResearch(e.target.checked);
                  }}
                />
                <Globe2 size={16} /> Look up this business online
              </label>
              {research && (
                <>
                  <small>
                    Only the name, industry and location go to web search. This optional step may add search
                    fees.
                  </small>
                  <button
                    type="button"
                    className="hqSoft"
                    disabled={!ready}
                    onClick={() => generate('researchPreview')}
                  >
                    {task === 'researchPreview' ? 'Searching…' : 'Find public details'}
                  </button>
                  {sources.length > 0 && (
                    <>
                      <div className="demoSources">
                        {sources.map((s, i) => (
                          <a key={i} target="_blank" rel="noopener noreferrer" href={s.url}>
                            {s.title} ↗
                          </a>
                        ))}
                      </div>
                      <label>
                        Public details to check
                        <textarea
                          rows={4}
                          disabled={!!profile}
                          value={publicNotes}
                          maxLength={1500}
                          onChange={(e) => {
                            approve(false);
                            notes(e.target.value);
                          }}
                        />
                      </label>
                      <label className="researchChoice">
                        <input
                          type="checkbox"
                          disabled={!!profile || !publicNotes.trim()}
                          checked={approved}
                          onChange={(e) => approve(e.target.checked)}
                        />
                        I checked these details. Include them in this demo.
                      </label>
                    </>
                  )}
                </>
              )}
              <button
                type="button"
                disabled={!ready}
                aria-busy={task === 'generatePreview'}
                className="hqSoft generateAction"
                onClick={() => generate('generatePreview')}
              >
                {task === 'generatePreview' ? (
                  <>
                    <LoaderCircle className="animate-spin" size={17} />
                    Building your profile…
                  </>
                ) : (
                  <>
                    <WandSparkles size={17} />
                    {profile ? 'Regenerate draft' : 'Generate business profile'}
                  </>
                )}
              </button>
              <small>
                {research && !approved
                  ? 'Only your entries will be used until you confirm public details. '
                  : ''}
                Adds sample offers, policies, hours and FAQs for review.
              </small>
            </div>
            {profile && (
              <div className="draftPanel">
                <div className="flexline">
                  <h3>Review AI draft</h3>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      if (confirm('Remove generated details?')) review(undefined);
                    }}
                  >
                    Remove draft
                  </button>
                </div>
                <small>
                  These are illustrative details. Check them before sharing. Expand any row to edit.
                </small>
                {(Object.keys(labels) as (keyof Expansion)[]).map((k) => (
                  <details key={k}>
                    <summary>
                      {labels[k]}
                      {['offers', 'policies', 'faq'].includes(k) && (
                        <span>{k === 'offers' ? extras.length : lines(profile[k]).length}</span>
                      )}
                    </summary>
                    {k === 'offers' && extras.length < lines(profile.offers).length && (
                      <small>Repeated offers are skipped. Your starting prices take priority.</small>
                    )}
                    {k === 'faq' && (
                      <small>One question and answer per line, separated by a question mark.</small>
                    )}
                    <textarea
                      aria-label={labels[k]}
                      rows={['offers', 'faq'].includes(k) ? 10 : 4}
                      maxLength={limits[k]}
                      value={profile[k]}
                      onChange={(e) => review({ ...profile, [k]: e.target.value })}
                    />
                  </details>
                ))}
              </div>
            )}
          </fieldset>
          {err && <p role="alert">{err}</p>}
          <button disabled={busy || !name.trim() || !place.trim() || !items.trim()} className="btn">
            {busy && !task
              ? 'Saving…'
              : editing
                ? 'Save demo changes'
                : profile
                  ? 'Launch reviewed demo'
                  : 'Start with my items'}{' '}
            <ArrowRight size={17} />
          </button>
        </form>
      )}
      {session ? (
        <Chat session={session} />
      ) : (
        <div className="tryCover">
          <small>Customer preview</small>
          <MessageCircle size={30} />
          <h2>{name || scenario(industry)[1]}</h2>
          <p>
            <MapPin size={15} /> {place || 'Your location'}
          </p>
          <div>
            {[...lines(items), ...extras]
              .filter(Boolean)
              .slice(0, 4)
              .map((x, i) => (
                <p key={i}>{x}</p>
              ))}
          </div>
          {profile && (
            <strong>
              {lines(items).length + extras.length} offers · {lines(profile.faq).length} FAQs
            </strong>
          )}
          <small>Start the chat here or share a QR code for the customer’s phone.</small>
        </div>
      )}
    </div>
  );
}
