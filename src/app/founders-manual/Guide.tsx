'use client';
import { useState, useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  Menu,
  X,
  Expand,
  Check,
  ArrowUp,
  ChevronDown,
  ArrowRight,
} from 'lucide-react';
import { Logo } from '../../components/Site';
const chapters = [
  'Business eligibility',
  'Create a lead',
  'Run a demo',
  'Close & onboard',
  'Inside WhatsApp',
  'Navigate HQ',
  'People & access',
  'Keys & connections',
  'Launch checks',
];
const anchors = [
  'eligibility',
  'leads',
  'demo',
  'onboarding',
  'workspace',
  'hq',
  'roles',
  'connections',
  'checks',
];
const images = {
  lead: ['Add a lead with company, contact and source details', 741, 435],
  meta: ['Meta setup with separate Facebook Page and WhatsApp fields and optional account IDs', 698, 718],
  chat: ['Demo 1 recommends a seasonal bouquet within the customer’s budget', 502, 248],
  sales: ['Sales overview showing the three training leads and four filters', 930, 207],
  nav: ['HQ menu with Sales expanded and Launch demo selected', 209, 550],
  demo: ['Demo 1 loaded into the business details form with three bouquets', 514, 645],
} as const;
type Photo = keyof typeof images;
const num = (i: number) => String(i + 1).padStart(2, '0');
function Rows({ items }: { items: string[][] }) {
  return (
    <ol className="fmRows">
      {items.map(([title, body], i) => (
        <li key={title}>
          <span>{num(i)}</span>
          <div>
            <strong>{title}</strong>
            <p>{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details>
      <summary>
        {title}
        <ChevronDown size={18} />
      </summary>
      <div>{children}</div>
    </details>
  );
}
const cases = [
  [
    'Retail',
    'I have ₹1,000. What flowers would you recommend?',
    'Look for the ₹850 seasonal bouquet. Ask about pickup next. The assistant should remember the item.',
  ],
  [
    'Clinic',
    'Can I book a consultation?',
    'Answer the time question with “Friday at 11 am”. Check that the assistant confirms a simulated visit within opening hours and avoids medical advice.',
  ],
  [
    'Restaurant',
    'Can we get a table for four?',
    'Give a day and time. Check that it remembers the party size. Ask to speak to someone and look for a callback question.',
  ],
];
const checks = [
  'Confirm the owner, correct business and phone number.',
  'Verify Meta asset access, webhook delivery and a fresh inbound message.',
  'Check prices, opening hours, languages and escalation limits with the owner.',
  'Preview an ordinary question, an ambiguous request and a sensitive request.',
  'Get owner approval and check Activation and Availability.',
  'Send an agreed test message, verify one reply, then test Take over and resume.',
];
export default function Guide() {
  const [chapter, setChapter] = useState(-1),
    [scenario, choose] = useState(0),
    [done, mark] = useState<number[]>([]),
    [photo, show] = useState<Photo>('chat');
  const dialog = useRef<HTMLDialogElement>(null),
    menu = useRef<HTMLDialogElement>(null),
    bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const update = () => {
      const top = document.documentElement.scrollTop,
        max = document.documentElement.scrollHeight - innerHeight;
      if (bar.current) bar.current.style.transform = 'scaleX(' + top / Math.max(1, max) + ')';
      setChapter(
        top >= max - 3
          ? anchors.length - 1
          : anchors.filter(
              (a) => (document.getElementById(a)?.getBoundingClientRect().top ?? 999) < innerHeight * 0.42,
            ).length - 1,
      );
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const pic = (k: Photo) => (
    <button
      className={'fmPhoto fm-' + k}
      aria-label={'Enlarge screenshot. ' + images[k][0]}
      onClick={() => {
        show(k);
        dialog.current?.showModal();
      }}
    >
      <img src={'/founders/' + k + '.jpg'} alt={images[k][0]} width={images[k][1]} height={images[k][2]} />
      <span>
        <Expand size={15} />
      </span>
    </button>
  );
  const title = (i: number, h: string, body: string) => (
    <header>
      <small>
        {num(i)} / {chapters[i]}
      </small>
      <h2>{h}</h2>
      <p>{body}</p>
    </header>
  );
  return (
    <main className="fm" id="cover">
      <div className="fmBar">
        <div>
          <Logo />
          <span>Founders’ manual</span>
          <button aria-label="Open chapters" aria-haspopup="dialog" onClick={() => menu.current?.showModal()}>
            <b>{chapter < 0 ? 'Chapters' : num(chapter) + ' / ' + num(chapters.length)}</b>
            <Menu size={21} />
          </button>
        </div>
        <div ref={bar} className="fmProgress" />
      </div>
      <dialog ref={menu} aria-label="Chapter menu">
        <div className="fmClose">
          Contents
          <button aria-label="Close contents" onClick={() => menu.current?.close()}>
            <X />
          </button>
        </div>
        {chapters.map((s, i) => (
          <a
            href={'#' + anchors[i]}
            key={s}
            onClick={() => menu.current?.close()}
            aria-current={chapter === i ? 'location' : undefined}
          >
            <small>{num(i)}</small>
            {s}
            <ArrowDown size={17} />
          </a>
        ))}
      </dialog>
      <dialog ref={dialog} className="fmZoom" aria-label="Dashboard screenshot">
        <div className="fmClose">
          Novera HQ
          <button aria-label="Close screenshot" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <div>
          <img alt={images[photo][0]} src={'/founders/' + photo + '.jpg'} />
        </div>
      </dialog>
      <div className="fmHero">
        <div className="fmInner">
          <div>
            <small>
              <i /> Novera AI / Field guide
            </small>
            <h1>
              From first lead
              <br />
              to <em>first reply.</em>
            </h1>
            <p>
              How to sell, set up and support a WhatsApp assistant. Follow one florist through Novera, then
              try it with your own prospect.
            </p>
            <a className="fmGo" href="#eligibility">
              Check business eligibility <ArrowDown size={18} />
            </a>
          </div>
          <div className="fmOrbit">
            <div className="fmWave" aria-hidden="true">
              {Array.from({ length: 16 }, (_, i) => (
                <div key={i} style={{ transform: 'rotate(' + (i * 4 - 28) + 'deg)' }} />
              ))}
            </div>
            {pic('chat')}
            <small>01 &nbsp; / &nbsp; Real demo conversation</small>
          </div>
        </div>
      </div>
      <section id="eligibility" className="fmMint">
        <div className="fmInner">
          <div>
            {title(
              0,
              "Novera doesn't deal in Haram Businesses",
              'Before creating a lead or offering a demo, ask what the business sells and which services it provides. Under Novera’s policy, decline the entire business if any part of its offering falls into the categories listed here.',
            )}
          </div>
          <div>
            <Rows
              items={[
                [
                  'Salons',
                  'We decline salons, including those offering beard cuts or hairstyles Novera considers haram.',
                ],
                [
                  'Skin care and dental clinics',
                  'We decline both categories. This includes clinics offering braces or other cosmetic dental treatments for beautification.',
                ],
                [
                  'Restaurants and hotels serving alcohol',
                  'Decline any venue that serves alcoholic beverages, even if the request covers only food orders or room bookings.',
                ],
                [
                  'Gift shops, décor stores and other retailers',
                  'Decline sellers that carry religious items from other faiths, including idols, religious books, posters or framed images. This applies even if those items are a small part of the range.',
                ],
                [
                  'Insurance',
                  'Decline insurers, agents, brokers and other businesses that sell or arrange insurance.',
                ],
                [
                  'Real estate agencies',
                  'Decline agencies that deal in flats with a temple inside the home.',
                ],
                [
                  'Other prohibited goods and services',
                  'The same rule covers any other business known to offer haram goods or services, including gambling, betting, alcohol sales, pork products and interest-based lending.',
                ],
              ]}
            />
            <div className="fmPaper" style={{ marginTop: 28 }}>
              <small>What Novera does</small>
              <p>
                Novera helps eligible businesses answer enquiries, generate bills and book appointments. We
                don’t run promotional WhatsApp campaigns.
              </p>
              <p>
                The same eligibility rules apply even if a prospect only wants billing or bookings. If you’re
                unsure, pause and ask a founder before proceeding.
              </p>
            </div>
          </div>
        </div>
      </section>
      <section id="leads">
        <div className="fmInner">
          <div>
            {title(
              1,
              'Start with the business.',
              'A lead is a business considering Novera. A customer who messages that business belongs in its own workspace. Keep the two separate.',
            )}
            <Rows
              items={[
                [
                  'Search before adding',
                  'In Sales → Sales overview, search the company or contact number. Open an existing lead if you find one. Each lead needs a unique contact number.',
                ],
                [
                  'Open My leads → + Add a lead',
                  'Enter the company and sales contact number with country code. Add a contact person, owner email, location, industry and source. Use Note for their main problem and the next step.',
                ],
                [
                  'Ask about Meta',
                  'Record the public Facebook Page link or numeric ID and the business WhatsApp number. It can differ from the person you called. Expand Account, app & catalogue details for the rest.',
                ],
                [
                  'Save and check ownership',
                  'Select Save lead. The creator starts as the assigned rep. Open the record under Created by me, then use Meta setup to add missing information before closing.',
                ],
              ]}
            />
          </div>
          <aside>
            {pic('lead')}
            <div className="fmPaper">
              <small>Conversation starter</small>
              <blockquote>“Which question do you answer most often on WhatsApp?”</blockquote>
              <p>
                For Demo 1, it was finding flowers within a budget. That becomes the first question in the
                demo.
              </p>
            </div>
            <Fold title="What should I collect for Meta?">
              Ask who has Page admin access, how the number is used, and whether business verification has
              started. Record the portfolio, WhatsApp Business Account, phone number, Meta app and catalogue
              IDs if available. Mark the catalogue connection status. Leave unknown fields blank. A saved ID
              does not grant asset access.
              <p>Never collect passwords, tokens, QR codes or verification codes in a lead.</p>
              {pic('meta')}
            </Fold>
            <Fold title="Where do I find a lead later?">
              Created by me keeps your original leads after reassignment. Assigned to me follows current
              ownership. Founders see team records in Sales overview. Only contact people through agreed
              channels and respect Do not contact.
            </Fold>
          </aside>
        </div>
      </section>
      <section id="demo" className="fmMint">
        <div className="fmInner">
          <div>
            {title(
              2,
              'Give them the phone.',
              'Show a prospect how their own customers would ask a question. A QR demo runs in a browser without a WhatsApp connection.',
            )}
            <Rows
              items={[
                [
                  'Launch from the lead',
                  'Expand the record and press Launch demo. Check the prefilled name, industry and location. For a practice run choose Start without a lead.',
                ],
                [
                  'Give it a starting point',
                  'Choose the reply language. Replace the examples with a few real products or services and prices, one per line. Start with my items launches immediately.',
                ],
                [
                  'Or build a fuller profile',
                  'Choose Generate business profile. Optional online lookup uses public business details. Check the linked sources and approve the notes. Review generated offers, hours, policies and FAQs before selecting Launch reviewed demo.',
                ],
                [
                  'Share and listen',
                  'Let the prospect scan the QR or use the private link. Keep HQ on your device. The link lasts 15 minutes or 15 replies across devices. End demo & edit closes access.',
                ],
                [
                  'Record what happened',
                  'Return to the lead. Set the stage, plan and next contact time. Add a specific note and select Record outcome. Launching a demo logs activity but does not mark a sale.',
                ],
              ]}
            />
          </div>
          <aside>
            {pic('demo')}
            <p>
              Tap any screenshot to inspect it. Use fictional customer details. Demo bookings, calls, orders
              and payments are simulated.
            </p>
          </aside>
        </div>
        <div className="fmLab">
          <small>Practice with the three training leads</small>
          <div>
            {cases.map(([kind], i) => (
              <button key={kind} aria-pressed={scenario === i} onClick={() => choose(i)}>
                Demo {i + 1}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <b>{cases[scenario][0]}</b>
            <blockquote>“{cases[scenario][1]}”</blockquote>
            <p>{cases[scenario][2]}</p>
          </div>
        </div>
      </section>
      <section id="onboarding">
        <div className="fmInner">
          <div>
            {title(
              3,
              'Agree on the next step.',
              'A good follow-up has an owner, a time and a reason. Use Follow-ups to work from the next due conversation.',
            )}
            <Rows
              items={[
                [
                  'Choose the right setup',
                  'Self-Service is ₹699 per month for businesses managing their own setup. Assisted Setup is ₹999 per month with team guidance. Confirm current pricing, limits and Meta charges before quoting.',
                ],
                [
                  'Close accurately',
                  'Use Payment pending while payment is outstanding. Mark Won only for a confirmed deal. Conversions shows won leads and credits the person who recorded the win.',
                ],
                [
                  'Hand over assisted clients',
                  'Check the owner email and select Assisted Setup before marking Won. That creates the onboarding project. A founder assigns a project manager. Meta setup from sales carries over as a reference.',
                ],
              ]}
            />
            {pic('sales')}
          </div>
          <aside className="fmPaper">
            <small>Client onboarding / Seven milestones</small>
            {[
              'Business review',
              'Meta account',
              'Connect WhatsApp',
              'Configure assistant',
              'Private testing',
              'Owner approval',
              'Completed',
            ].map((s, i) => (
              <div className="fmStep" key={s}>
                <span>{num(i)}</span>
                {s}
              </div>
            ))}
            <p>
              Update notes as each step is completed. Testing and Approvals filter this queue. Plan for
              roughly three days when assets are ready. Verification delays can extend setup.
            </p>
          </aside>
        </div>
      </section>
      <section id="workspace" className="fmNight">
        <div className="fmInner">
          <div>
            {title(
              4,
              'What happens after Send?',
              'Meta delivers the message to Novera. The worker checks the workspace and chat controls, gathers the relevant rules and catalogue facts, and asks Luna for a response. Meta delivers it back to WhatsApp.',
            )}
            <div className="fmFlow">
              {['WhatsApp', 'Novera', 'Luna', 'Reply'].map((v, i) => (
                <span key={v}>
                  {i > 0 && <ArrowRight size={15} />}
                  {v}
                </span>
              ))}
            </div>
            <p>
              The demo keeps the conversation going. Live assistants follow the owner’s permissions and can
              route sensitive requests to a person.
            </p>
          </div>
          <aside>
            {[
              [
                'Inbox',
                'Open the thread, review the customer panel and keep staff notes private. Take over pauses automatic replies for that chat. Resume when the team is done.',
              ],
              [
                'Catalogue',
                'Connect the correct Meta catalogue, sync it and check prices and availability. A successful sync alone does not guarantee native product cards.',
              ],
              [
                'Leads',
                'Track enquiries from this business’s customers here. Novera’s own sales pipeline stays in HQ.',
              ],
              [
                'Bookings',
                'Review requested dates, times and services. Confirm availability directly before promising a slot.',
              ],
              [
                'Settings',
                'Check Business profile and Business rules. Set tone in Personality, permitted actions in Permissions and pauses in Availability. The owner controls Activation.',
              ],
              [
                'Analytics',
                'Review activity and recurring questions with the owner. Use missing answers to improve business rules.',
              ],
            ].map(([a, b]) => (
              <Fold key={a} title={a}>
                {b}
              </Fold>
            ))}
          </aside>
        </div>
      </section>
      <section id="hq">
        <div className="fmInner">
          <div>
            {title(
              5,
              'Read HQ in five minutes.',
              'Start with the company, then open the record that needs attention. Use the menu on mobile and the sidebar on desktop.',
            )}
            <Rows
              items={[
                [
                  'Company overview',
                  'Check business counts, active plans, indicative monthly recurring revenue and the pipeline. The three training leads count toward the sales total.',
                ],
                [
                  'Businesses & support',
                  'Find the right workspace before checking a support issue. Keep customer conversations in the client workspace.',
                ],
                [
                  'Sales',
                  'Review all leads, follow-ups, conversions and onboarding. Use the personal tabs to plan your day.',
                ],
                [
                  'Subscriptions & usage',
                  'Check plan status and estimated AI spend. Demo usage is tracked separately. Reconcile estimates with provider invoices.',
                ],
                [
                  'Integration health',
                  'Compare the last connection check and webhook subscription with recent job failures. A past failed reply can appear alongside a healthy connection.',
                ],
              ]}
            />
          </div>
          <aside className="fmNav">{pic('nav')}</aside>
        </div>
      </section>
      <section id="roles" className="fmMint">
        <div className="fmInner">
          <div>
            {title(
              6,
              'Who can do what?',
              'Staff sign in to HQ by invitation. Use your own staff email and password. Keep any existing authenticator entry for account recovery.',
            )}
            <p>
              In Employees & access, review requests and grant only the roles needed. Job titles describe
              responsibilities. The assigned roles determine access.
            </p>
          </div>
          <aside>
            {[
              [
                'Founder',
                'Company, sales, onboarding and staff administration. One designated founder can open Security & audit to inspect staff and workspace changes.',
              ],
              ['Management', 'Business oversight, support, subscriptions, usage and integration checks.'],
              ['Sales', 'Create and manage assigned leads, add Meta details, run demos and record outcomes.'],
              [
                'Projects',
                'Handle assigned onboarding work during the 14-day access window. Access ends at completion or expiry.',
              ],
              [
                'Business owner',
                'Controls their workspace, team, rules and activation. HQ access alone does not grant access to every client inbox.',
              ],
            ].map(([a, b]) => (
              <Fold key={a} title={a}>
                {b}
              </Fold>
            ))}
          </aside>
        </div>
      </section>
      <section id="connections">
        <div className="fmInner">
          <div>
            {title(
              7,
              'Know which keys go where.',
              'Sales records asset IDs. Owners connect their business. The platform team configures the infrastructure.',
            )}
            <div className="fmPaper">
              <strong>Keep credentials out of sales.</strong>
              <p>
                Never paste tokens, secrets, authenticator codes or passwords into leads, demo prompts or team
                chats. If a secret is exposed, alert the platform owner and rotate it at the provider.
              </p>
            </div>
          </div>
          <aside>
            <Fold title="Meta · WhatsApp connection">
              <p>
                In the client’s WhatsApp setup, use the authorized connection flow. Manual setup needs the
                Meta App ID, Messaging Account ID (WABA), Phone Number ID and optionally the Catalogue ID.
              </p>
              <p>
                The authorized owner enters the App Secret, Webhook Verify Token and System User Access Token
                only in secure setup. The token needs access to the correct assets. Check the callback URL,
                subscription and incoming messages.
              </p>
              <a href="https://developers.facebook.com/apps/">Meta for Developers ↗</a>
            </Fold>
            <Fold title="OpenAI · AI replies">
              <p>
                The platform uses an OpenAI API project key stored server-side as OPENAI_API_KEY. The current
                model is gpt-6-luna. Check project access, billing and usage limits if replies fail. Clients
                do not need to share a ChatGPT login.
              </p>
              <a href="https://platform.openai.com/api-keys">OpenAI API keys ↗</a>
            </Fold>
            <Fold title="Supabase · Login and data">
              <p>
                The browser needs the project URL and publishable key. The server uses SUPABASE_URL and
                SUPABASE_SECRET_KEY for authorized operations. Keep the secret key on the server. Check
                sign-in redirects, staff roles and row level security before launch.
              </p>
              <a href="https://supabase.com/docs/guides/api/api-keys">Supabase key guide ↗</a>
            </Fold>
            <Fold title="Vercel · Deployment and jobs">
              The platform team manages production environment variables, token encryption, worker enablement
              and the cron secret. Redeploy after configuration changes. Verify both inbound delivery and an
              outbound reply before handing over.
            </Fold>
          </aside>
        </div>
      </section>
      <section id="checks" className="fmNight">
        <div className="fmInner">
          <div>
            {title(
              8,
              'Before you go live.',
              'Walk through this checklist with the owner. These checks stay on this page and reset on reload.',
            )}
            <div className="fmCount" aria-live="polite">
              {done.length} / {checks.length} complete
            </div>
            <a href="/hq" className="fmGo">
              Open staff HQ <ArrowUpRight size={19} />
            </a>
          </div>
          <aside>
            {checks.map((s, i) => (
              <button
                key={s}
                className="fmCheck"
                aria-pressed={done.includes(i)}
                onClick={() => mark((old) => (old.includes(i) ? old.filter((v) => v !== i) : [...old, i]))}
              >
                <span>{done.includes(i) && <Check size={16} />}</span>
                {s}
              </button>
            ))}
          </aside>
        </div>
        <footer>
          Novera AI · Founders’ manual
          <a href="#cover">
            Back to top <ArrowUp size={16} />
          </a>
        </footer>
      </section>
    </main>
  );
}
