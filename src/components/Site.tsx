'use client';
import { useState, useEffect, useRef, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  CheckCheck,
  Send,
  Menu,
  X,
  MessagesSquare,
  ShoppingBag,
  CalendarDays,
  Users,
  Globe2,
  Headphones,
  Play,
  Clock3,
  Stethoscope,
  Utensils,
  Scissors,
  GraduationCap,
  House,
  Shapes,
  Store,
  BriefcaseBusiness,
  MessageCircle,
  Moon,
  Sun,
} from 'lucide-react';
import { industries, scenario, sample, demoCatalogue } from '../lib/business';
import { api, issue } from '../lib/api';
export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="word" aria-label="Novera">
      <svg
        aria-hidden="true"
        viewBox="38 30 978 180"
        fill="none"
        stroke="currentColor"
        strokeWidth="25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M52 195V112a67 67 0 0 1 134 0v83" />
        <circle cx="303" cy="120" r="76" />
        <path d="M399 44l71 152 70-152M710 120H557a76.5 76.5 0 1 1 153 0M557 120a76.5 76.5 0 0 0 139 44M755 195v-75a76 76 0 0 1 78-76" />
        <circle cx="928" cy="120" r="73.5" />
        <path d="M1001.5 120v75" />
      </svg>
    </Link>
  );
}
export function Header() {
  const [open, set] = useState(false);
  return (
    <header className="bar wrap">
      <Logo />
      <nav className={open ? 'opened' : ''}>
        {['Features', 'Industries', 'Pricing', 'Live demo', 'Contact'].map((name, i) => (
          <Link key={name} href={i === 3 ? '/demo' : '/' + name.toLowerCase()}>
            {name}
          </Link>
        ))}
      </nav>
      <div className="actions">
        <Link href="/login">Log in</Link>
        <Link href="/signup" className="btn small">
          Get started <ArrowUpRight size={17} />
        </Link>
        <button className="hamb" aria-expanded={open} aria-label="Toggle menu" onClick={() => set(!open)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
const info: Record<string, [string, string][]> = {
  help: [
    [
      'How do I start?',
      'Create an account, choose an industry and add your hours, policies and services. You can try a fictional business in the demo first.',
    ],
    [
      'Already connected?',
      'Sign in and choose your workspace. Open Settings to review WhatsApp health, edit your business or pause assistance.',
    ],
    [
      'Can someone help?',
      'Choose Assisted Setup and request a call. Keep passwords and verification codes on your own device.',
    ],
  ],
  privacy: [
    [
      'When you contact us',
      'Novera uses your contact details and enquiry to arrange setup or a demo. Please keep sensitive information out of public forms.',
    ],
    [
      'Business conversations',
      'Workspace data is stored with Supabase. Connected messaging uses Meta. When AI is enabled, selected messages and business facts are processed through OpenAI. Never include passwords or clinical records.',
    ],
    [
      'Your choices',
      'Ask for access, correction or deletion through Contact. Your business controls its WhatsApp account and whether AI is enabled.',
    ],
  ],
  security: [
    [
      'Access',
      'Staff use individual accounts. Workspace membership controls access to business data. Novera staff privileges are separate.',
    ],
    [
      'Connections',
      'Meta tokens are encrypted on the server. Never share verification codes, passwords or access tokens through a sales form.',
    ],
    [
      'Report a problem',
      'Request a security follow-up via Contact. Leave private details out until the team arranges a secure channel.',
    ],
  ],
  terms: [
    [
      'Using Novera',
      'Connect only business assets you have permission to manage. Obtain appropriate customer permissions and respect opt-outs.',
    ],
    [
      'AI assistance',
      'Review your business information and suggested replies. Do not use the assistant for clinical advice or emergencies.',
    ],
    [
      'Plans',
      'Listed prices are indicative. Confirm scope, allowances, billing terms and external messaging fees before subscribing.',
    ],
  ],
  'data-deletion': [
    [
      'Request removal',
      'Use Contact with your account email and workspace name. Ask for deletion in the message. We will verify ownership before processing. Do not submit passwords or tokens.',
    ],
  ],
};
const services = [
  [
    'Customer replies',
    'Give customers clear answers about opening times, delivery and returns.',
    MessagesSquare,
  ],
  ['Product discovery', 'Use your connected Meta catalogue to check descriptions and prices.', ShoppingBag],
  [
    'Appointment requests',
    'Collect a preferred day and time. Your team controls the calendar.',
    CalendarDays,
  ],
  ['Team inbox', 'Step into any conversation, add a private note or handle it yourself.', Users],
  ['Languages', 'Set up English, Hindi and Telugu for conversations with your customers.', Globe2],
  ['Human handoff', 'Pass requests to a person when a customer asks or the answer is uncertain.', Headphones],
] as const;
export function ThemeSwitch() {
  const [light, set] = useState(true);
  useEffect(() => set(localStorage.getItem('appearance') !== 'dark'), []);
  return (
    <button
      className="themeSwitch"
      aria-label={light ? 'Use dark mode' : 'Use light mode'}
      title={light ? 'Dark mode' : 'Light mode'}
      aria-pressed={light}
      onClick={() => {
        localStorage.setItem('appearance', light ? 'dark' : 'light');
        set(!light);
      }}
    >
      {light ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  );
}
function Hero() {
  const [turn, choose] = useState(0);
  const [sector, business, , , , q, a] = industries[turn];
  const [intent, detail, next] = [
    ['Delivery enquiry', 'Today', 'Check delivery area'],
    ['Consultation fee', '₹500', 'Offer an appointment'],
    ['Table request', '4 guests', 'Ask for date and time'],
  ][turn];
  return (
    <section
      className="intro"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty('--x', ((e.clientX - r.left) / r.width) * 100 + '%');
      }}
    >
      <div className="introCopy">
        <div className="signal">
          <i /> WhatsApp AI agent
        </div>
        <h1>
          Every conversation.
          <br />
          <span>An opportunity.</span>
        </h1>
        <p>Answer questions, qualify leads and take booking requests on WhatsApp, even after you close.</p>
        <div className="actions">
          <Link className="btn" href="/demo">
            Try the demo <ArrowRight size={17} />
          </Link>
          <Link className="btn secondary" href="/assisted-setup">
            Talk to our team
          </Link>
        </div>
      </div>
      <div className="lightfield" aria-hidden="true">
        {Array.from({ length: 38 }, (_, i) => (
          <i
            key={i}
            style={{ transform: 'rotate(' + (-12 + i * 0.64) + 'deg) translateY(' + i * 3 + 'px)' }}
          />
        ))}
      </div>
      <div className="machine">
        <header>
          <strong>
            novera <small>/ Preview</small>
          </strong>
          <div>
            {industries.slice(0, 3).map(([title], i) => (
              <button key={title} aria-pressed={turn === i} onClick={() => choose(i)}>
                {title}
              </button>
            ))}
          </div>
        </header>
        <div key={sector} className="machineBody" aria-live="polite">
          <div>
            <strong>{business}</strong>
            <p>
              <small>Customer</small>
              {q}
            </p>
            <p>
              <small>
                Novera AI <CheckCheck size={14} />
              </small>
              {a}
            </p>
          </div>
          <aside>
            <b>
              <i /> Conversation insights
            </b>
            <dl>
              {[
                ['Intent', intent],
                ['Details', detail],
                ['Next step', next],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>
      </div>
    </section>
  );
}
function Solutions() {
  const [n, pick] = useState(0);
  return (
    <section className="solutions" id="industries">
      <div className="wrap">
        <div className="sectors">
          {[
            Store,
            Stethoscope,
            Utensils,
            ShoppingBag,
            Scissors,
            BriefcaseBusiness,
            GraduationCap,
            House,
            Shapes,
          ].map((Icon, i) => (
            <button key={i} aria-pressed={n === i} onClick={() => pick(i)}>
              <Icon size={20} />
              {industries[i][0]}
            </button>
          ))}
        </div>
        <div className="duo">
          <div>
            <div className="kicker">Inside a conversation</div>
            <h2>
              Meet the assistant at <em>{industries[n][1]}.</em>
            </h2>
            <p>Try a sample question, then take the conversation in your own direction.</p>
            <Link className="textlink" href={'/demo?industry=' + encodeURIComponent(industries[n][0])}>
              Open full demo <ArrowRight size={17} />
            </Link>
          </div>
          <Chat key={n} industry={industries[n][0]} />
        </div>
      </div>
    </section>
  );
}
function Features() {
  return (
    <section className="section wrap">
      <div className="kicker">What Novera does</div>
      <h2>
        One inbox. <em>A little more time.</em>
      </h2>
      <div className="features">
        {services.map(([title, body, Icon]) => (
          <article key={title}>
            <Icon />
            <h3>{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
function Pricing() {
  return (
    <section className="section wrap" id="pricing">
      <div className="kicker">Pricing</div>
      <h2>
        Choose how you <em>get started.</em>
      </h2>
      <div className="plans">
        {['Self-Service', 'Assisted Setup'].map((label, i) => (
          <article key={label}>
            <h3>{label}</h3>
            <h2>
              ₹{i ? '999' : '699'} <small>/ month</small>
            </h2>
            {[
              'AI assistant and team inbox',
              'Catalogue, requests and analytics',
              i ? 'A specialist to guide Meta setup' : 'Guided business setup',
              i ? 'Guided reply testing and activation' : 'Test and refine your own replies',
            ].map((x) => (
              <div key={x}>
                <Check size={16} />
                {x}
              </div>
            ))}
            <Link className="btn" href={i ? '/assisted-setup' : '/signup'}>
              {i ? 'Request setup' : 'Get started'}
              <ArrowRight size={16} />
            </Link>
          </article>
        ))}
      </div>
      <p className="muted">
        Indicative launch pricing in INR. Usage limits and any Meta messaging charges are confirmed before
        purchase.
      </p>
    </section>
  );
}
export function Chat({
  industry,
  onAsk,
  demo = false,
  name,
}: {
  industry: string;
  onAsk?: (q: string, previous: string[], turns: {from:string;text:string}[]) => Promise<string>;
  demo?: boolean;
  name?: string;
}) {
  const item = scenario(industry);
  const [log, set] = useState<string[]>(onAsk ? [] : item.slice(5));
  const [browse, toggleBrowse] = useState(false);
  const [busy, wait] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState('');
  function sendDraft() {
    if (!draft.trim() || busy) return;
    void ask(draft.trim());
    setDraft('');
  }
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [log]);
  async function ask(q: string) {
    if (!q || busy) return;
    wait(true);
    set((l) => [...l, q]);
    try {
      const answer = onAsk
        ? await onAsk(q, log.filter((_, i) => i % 2 === 0).slice(-3),
            log.slice(-10).map((text, i) => ({ from: i % 2 ? 'ai' : 'customer', text })))
        : sample(industry, q, log.at(-1));
      set((l) => [...l, answer]);
    } catch (e) {
      set((l) => [...l, issue(e)]);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="chat">
      <header>
        <MessagesSquare size={20} />
        <strong>{name || item[1]}</strong>
        <small>{onAsk ? (demo ? 'Live AI' : 'Private preview') : 'Sample chat'}</small>
      </header>
      <div ref={list} aria-live="polite">
        {!log.length && (
          <p>
            {demo
              ? 'Ask about this sample business. Use fictional details only.'
              : 'Ask a question about your business. No message will be sent.'}
          </p>
        )}
        {log.map((m, i) => (
          <span key={i}>{m}</span>
        ))}
        {busy && <span>Thinking…</span>}
      </div>
      <footer>
        {demo && industry === 'Retail' && (
          <button type="button" aria-expanded={browse} onClick={() => toggleBrowse(!browse)}>
            {browse ? 'Close catalogue' : 'View catalogue'}
          </button>
        )}
        {['Hours', 'Prices', demo ? 'Schedule a call' : 'Speak to staff'].map((s) => (
          <button type="button" key={s} disabled={busy} onClick={() => ask(s)}>
            {s}
          </button>
        ))}
      </footer>
      {browse && demo && industry === 'Retail' && (
        <section className="demoShelf" aria-label="Sample flower catalogue">
          {demoCatalogue.map((product) => (
            <button
              key={product.name}
              type="button"
              disabled={busy}
              onClick={() => {
                toggleBrowse(false);
                void ask('Tell me about the ' + product.name);
              }}
            >
              <span>
                {product.name}
                <small>{product.detail}</small>
              </span>
              <strong>₹{product.price}</strong>
            </button>
          ))}
        </section>
      )}
      <section className="composer" role="group" aria-label="Send a question">
        <input
          maxLength={500}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              sendDraft();
            }
          }}
          aria-label="Message"
          placeholder="Type a message…"
        />
        <button type="button" onClick={sendDraft} disabled={busy || !draft.trim()} aria-label="Send">
          <Send size={19} />
        </button>
      </section>
    </section>
  );
}
export function Demo({
  lead,
  initial,
  initialName,
}: {
  lead?: string;
  initial?: string;
  initialName?: string;
}) {
  const [options, configure] = useState({ ai: false, whatsapp: false });
  const [live, enable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/demo', { signal: controller.signal })
      .then((r) => r.json())
      .then(configure)
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const [industry, set] = useState(initial || industries[0][0]),
    [url, link] = useState(''),
    [error, notice] = useState(''),
    [busy, wait] = useState(false),
    [name, rename] = useState(initialName || ''),
    [language, lang] = useState('English');
  useEffect(() => {
    if (!lead) set(scenario(new URLSearchParams(location.search).get('industry') || '')[0]);
  }, [lead]);
  async function launch() {
    wait(true);
    notice('');
    try {
      const result = await api('demo', { lead, industry, name, language }, !lead);
      link(result.url);
    } catch (e) {
      notice(issue(e));
    } finally {
      wait(false);
    }
  }
  return (
    <section className="duo">
      <div>
        <div className="kicker">Interactive demo</div>
        <h2>
          Talk to <em>Novera.</em>
        </h2>
        <p>
          Choose a sample business. Try a price check, a booking request or a callback. Orders and
          appointments are simulated.
        </p>
        <fieldset className="fields" disabled={busy}>
          <label>
            Industry
            <select
              value={industry}
              onChange={(e) => {
                set(e.target.value);
                notice('');
                link('');
              }}
            >
              {industries.map(([x]) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {lead && (
            <label>
              Business name
              <input
                value={name}
                maxLength={80}
                onChange={(e) => {
                  rename(e.target.value);
                  notice('');
                  link('');
                }}
              />
            </label>
          )}
          {(live || options.whatsapp) && (
            <label>
              Demo language
              <select
                value={language}
                onChange={(e) => {
                  lang(e.target.value);
                  notice('');
                  link('');
                }}
              >
                {['English', 'Telugu', 'Hindi'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
        {options.ai && (
          <div className="stack">
            <button type="button" className="btn" aria-pressed={live} onClick={() => enable(!live)}>
              {live ? 'Return to sample chat' : 'Try live AI'}
            </button>
            <small>Live chat sends your questions to OpenAI. Use fictional details only.</small>
          </div>
        )}
        {options.whatsapp &&
          (url ? (
            <div className="stack">
              <input
                readOnly
                aria-label="Shareable WhatsApp link"
                onFocus={(e) => e.target.select()}
                value={url}
              />
              <a className="btn" target="_blank" rel="noreferrer" href={url}>
                Open WhatsApp <ArrowUpRight size={16} />
              </a>
              <small>Send the prefilled message. This link expires in 15 minutes.</small>
              <button className="link" onClick={() => link('')}>
                Start over
              </button>
            </div>
          ) : (
            <button className="btn" disabled={busy} onClick={launch}>
              <MessageCircle size={19} />
              {busy ? 'Preparing…' : 'Try on WhatsApp'}
            </button>
          ))}{' '}
        {error && <p role="alert">{error}</p>}{' '}
        {!lead && (
          <Link className="textlink" href="/book-demo">
            Book a guided demo <ArrowRight size={17} />
          </Link>
        )}
      </div>
      <Chat
        key={JSON.stringify([industry, language, name, lead, live])}
        demo
        name={name}
        industry={industry}
        onAsk={
          live
            ? async (question, _questions, previous) =>
                (
                  await api(
                    'demo',
                    { action: 'chat', industry, language, name, lead, question, previous },
                    !lead,
                  )
                ).reply
            : undefined
        }
      />
    </section>
  );
}
function Contact({ page }: { page: string }) {
  const [state, set] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    set('Sending…');
    try {
      await api(
        'enquiry',
        {
          ...Object.fromEntries(new FormData(e.currentTarget)),
          source: page,
          ref: sessionStorage.getItem('ref'),
        },
        true,
      );
      set('done');
    } catch (e) {
      set(issue(e));
    }
  }
  return (
    <section className="duo">
      <div>
        <div className="kicker">Talk to our team</div>
        <h2>
          {page === 'assisted-setup'
            ? 'Let us help you '
            : page === 'book-demo'
              ? 'Book a personal '
              : 'Get in '}
          <em>{page === 'assisted-setup' ? 'set up.' : page === 'book-demo' ? 'demo.' : 'touch.'}</em>
        </h2>
        <p>
          Tell us about your business. We’ll use these details to follow up on your request. Keep passwords,
          codes and customer records private.
        </p>
        {page === 'assisted-setup' && (
          <p>
            We’ll help you connect your own Meta account, prepare replies and test privately on WhatsApp
            before launch.
          </p>
        )}
      </div>
      {state === 'done' ? (
        <div role="status">Thanks, your request is with the team.</div>
      ) : (
        <form className="sheet stack" onSubmit={submit}>
          {[
            ['person', 'Your name'],
            ['company', 'Business name'],
            ['email', 'Email'],
            ['phone', 'Phone with country code'],
          ].map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                name={key}
                required
                type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
                maxLength={120}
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
            How can we help?
            <textarea
              name="note"
              maxLength={600}
              placeholder="City, preferred language, best time to call…"
            />
          </label>
          <label>
            <input type="checkbox" required name="consent" /> I agree to a call or email about this enquiry.
          </label>
          <button disabled={state === 'Sending…'} className="btn">
            Send request <ArrowRight size={16} />
          </button>
          {state && <p role="alert">{state}</p>}
        </form>
      )}
    </section>
  );
}
export function Site({ page }: { page: string }) {
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get('ref');
    if (ref) sessionStorage.setItem('ref', ref.slice(0, 60));
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('arrived');
            io.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -4%' },
    );
    document
      .querySelectorAll('.site .duo,.site .features article,.site .plans article,.site .sectors')
      .forEach((el) => {
        el.classList.add('arriving');
        io.observe(el);
      });
    return () => io.disconnect();
  }, []);
  const home = page === 'home';
  return (
    <div className="site">
      <Header />
      <main>
        {home && <Hero />}
        {(home || page === 'industries') && <Solutions />}
        {(home || page === 'features') && (
          <>
            <Tour />
            <Features />
          </>
        )}
        {(home || page === 'pricing') && <Pricing />}
        <div className="wrap">
          {page === 'demo' && (
            <>
              <Demo />
              <Link className="textlink" href="/features">
                Explore the workspace tour →
              </Link>
            </>
          )}
          {['contact', 'assisted-setup', 'book-demo'].includes(page) && <Contact page={page} />}
          {info[page] && (
            <section className="section narrow">
              <h2 className="capitalize">{page.replaceAll('-', ' ')}</h2>
              {info[page].map(([title, body]) => (
                <article key={title}>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
              <Link className="textlink" href="/contact">
                Contact the team →
              </Link>
            </section>
          )}
        </div>
      </main>
      <footer className="wrap end">
        <Logo />
        {['Demo', 'Help', 'Contact', 'Security', 'Privacy', 'Terms', 'Data deletion'].map((x) => (
          <Link key={x} href={'/' + x.toLowerCase().replace(' ', '-')}>
            {x}
          </Link>
        ))}
        <Link href="/hq/login">Staff login</Link>
      </footer>
    </div>
  );
}
const tour = [
  [
    'Inbox',
    'Take over a conversation',
    'Pause automatic replies for one chat and answer the customer yourself.',
  ],
  ['Customers', 'Keep the next step in view', 'Update the enquiry as you learn more about the customer.'],
  [
    'Appointments',
    'Make room for a visit',
    'Review the request and choose a time to confirm with the customer.',
  ],
];
function Tour() {
  const [index, pick] = useState(0),
    [draft, edit] = useState(
      'Yes, we can have a seasonal bouquet ready by 4 pm. Which colours would you like?',
    ),
    [stage, change] = useState('Interested'),
    [time, choose] = useState('4:00 pm'),
    [sent, send] = useState(false);
  return (
    <section className="tour">
      <div className="wrap duo">
        <div>
          <div className="kicker">Workspace tour</div>
          <h2>
            When it’s <em>your turn.</em>
          </h2>
          <div className="tourTabs">
            {tour.map(([s, headline, text], i) => (
              <button key={s} aria-pressed={i === index} onClick={() => pick(i)}>
                <small>0{i + 1}</small>
                <div>
                  {headline}
                  {index === i && <p>{text}</p>}
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="board">
          <div className="flexline">
            <strong>Petal House</strong>
            <span className="tag">Interactive example</span>
          </div>
          <div className="tabs">
            {tour.map(([s], i) => (
              <button key={s} aria-pressed={index === i} onClick={() => pick(i)}>
                {s}
              </button>
            ))}
          </div>
          <div key={index} className="stack">
            <div className="flexline">
              <b>Mira Rao</b>
              <small>{stage}</small>
            </div>
            {index === 0 ? (
              <>
                <p>Can I pick up a birthday bouquet at 4?</p>
                {sent ? (
                  <>
                    <p className="tag">{draft}</p>
                    <button className="link" onClick={() => send(false)}>
                      Edit sample again
                    </button>
                  </>
                ) : (
                  <>
                    <label>
                      Your reply
                      <textarea value={draft} maxLength={220} onChange={(e) => edit(e.target.value)} />
                    </label>
                    <button className="btn small" disabled={!draft.trim()} onClick={() => send(true)}>
                      Preview reply <Send size={15} />
                    </button>
                  </>
                )}
              </>
            ) : index === 1 ? (
              <>
                <label>
                  Enquiry stage
                  <select value={stage} onChange={(e) => change(e.target.value)}>
                    {['New', 'Interested', 'Booked', 'Won'].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <p>Seasonal bouquet · Pickup at {time}</p>
                <button className="link" onClick={() => pick(2)}>
                  View request →
                </button>
              </>
            ) : (
              <>
                <p>Tomorrow · Bouquet pickup</p>
                <div className="tabs">
                  {['3:30 pm', '4:00 pm', '4:30 pm'].map((x) => (
                    <button
                      key={x}
                      aria-pressed={x === time}
                      onClick={() => {
                        choose(x);
                        change('Interested');
                      }}
                    >
                      {x}
                    </button>
                  ))}
                </div>
                <button className="btn small" onClick={() => change('Booked')}>
                  {stage === 'Booked' ? 'Reserved in demo · ' + time : 'Reserve ' + time}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
