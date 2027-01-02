'use client';
import { useEffect, useState } from 'react';
import { Plus, Trash2, Search, ChevronRight, History, ShieldCheck } from 'lucide-react';
import { rulesOf, type Rules } from '../../lib/rules';
import { capabilities, scenario, type Profile } from '../../lib/business';
import { api, issue } from '../../lib/api';

function display(value: unknown): string {
  if (Array.isArray(value)) return value.map(display).join('\n') || 'None';
  if (value && typeof value === 'object') return Object.values(value).map(display).join(' · ');
  if (typeof value === 'boolean') return value ? 'Enabled' : 'Disabled';
  return value === undefined || value === '' ? 'Not set' : String(value);
}

export function RuleStudio({
  a,
  tenantId,
  section,
  save,
}: {
  a: any;
  tenantId: string;
  section: string;
  save: (p: Profile) => Promise<void>;
}) {
  const base: Profile = a.draft;
  const [v, set] = useState<Profile>(base),
    [q, find] = useState(''),
    [part, select] = useState('Overview'),
    [confirming, review] = useState(false),
    [busy, wait] = useState(false),
    [error, notice] = useState(''),
    [history, list] = useState<any[]>([]);
  const r = { ...rulesOf(), ...v.rules };
  const edit = (patch: Partial<Rules>) => set({ ...v, rules: { ...r, ...patch } });
  const changed = [
    ...Object.keys(base).filter(
      (k) =>
        k !== 'rules' && JSON.stringify(base[k as keyof Profile]) !== JSON.stringify(v[k as keyof Profile]),
    ),
    ...Object.keys(r).filter(
      (k) => JSON.stringify(r[k as keyof Rules]) !== JSON.stringify(rulesOf(base.rules)[k as keyof Rules]),
    ),
  ];
  const dirty = changed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const retail = ['Retail', 'Online store'].includes(v.industry);
  const text = (k: keyof Rules, label: string, hint: string) => (
    <label>
      {label}
      <small>{hint}</small>
      <textarea
        rows={3}
        maxLength={1200}
        value={String(r[k])}
        onChange={(e) => edit({ [k]: e.target.value })}
      />
    </label>
  );
  const choice = (k: 'style' | 'approach', label: string, options: string[]) => (
    <label>
      {label}
      <select value={r[k]} onChange={(e) => edit({ [k]: e.target.value })}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
  const check = (label: string, hint: string, checked: boolean, change?: (v: boolean) => void) => (
    <label key={label} className="nrCheck">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={!change}
        onChange={(e) => change?.(e.target.checked)}
      />
    </label>
  );
  const toggle = (key: 'goals' | 'languages', x: string, on: boolean) =>
    set({ ...v, [key]: on ? [...v[key], x] : v[key].filter((y) => x !== y) });
  const limit = (k: 'quoteLimit' | 'orderLimit', label: string) => (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={1000000000}
        step={1}
        value={r[k] || ''}
        placeholder="0 · Always ask"
        onChange={(e) => edit({ [k]: Number(e.target.value) })}
      />
    </label>
  );
  const blocks: [string, string, React.ReactNode][] =
    section === 'Business rules'
      ? [
          [
            'Overview',
            v.knowledge,
            <>
              <label>
                What should customers know?{' '}
                <small>{scenario(v.industry)[3]} Existing business notes stay intact here.</small>
                <textarea
                  maxLength={9000}
                  rows={8}
                  value={v.knowledge}
                  onChange={(e) => set({ ...v, knowledge: e.target.value })}
                />
                <small>{v.knowledge.length.toLocaleString()} / 9,000</small>
              </label>
              {text(
                'restrictions',
                'Boundaries',
                'List exclusions, confidential topics and promises staff must verify.',
              )}
            </>,
          ],
          [
            retail ? 'Shopping journey' : 'Customer journey',
            r.journey + r.pricing + v.staff,
            <>
              {text(
                'journey',
                retail ? 'From enquiry to collection' : 'How does your service work?',
                retail
                  ? 'Describe selection, pickup, delivery and exchanges.'
                  : 'List each step, how long it takes and what your team handles.',
              )}
              {text(
                'pricing',
                'Pricing and inclusions',
                'Describe fees, limits and extras. Keep item prices in your catalogue.',
              )}
              <label>
                Public staff schedules
                <textarea
                  value={v.staff}
                  maxLength={800}
                  onChange={(e) => set({ ...v, staff: e.target.value })}
                />
              </label>
            </>,
          ],
          [
            'Customer details',
            r.requirements + v.questions + r.fields.join(' '),
            <>
              {text(
                'requirements',
                'What do customers need to provide?',
                'Only ask for details relevant to the request. Avoid sensitive information.',
              )}
              <label>
                Details to collect <small>Separate up to 12 short field names with commas.</small>
                <input
                  value={r.fields.join(',')}
                  placeholder={retail ? 'Size, colour, delivery area' : 'Name, business type, preferred time'}
                  onChange={(e) =>
                    edit({
                      fields: e.target.value.split(',').slice(0, 12),
                    })
                  }
                />
              </label>
              <label>
                Questions for new customers
                <textarea
                  rows={4}
                  value={v.questions}
                  maxLength={800}
                  onChange={(e) => set({ ...v, questions: e.target.value })}
                />
              </label>
            </>,
          ],
          [
            'Policies',
            r.delivery + r.returns + r.cancellations,
            <>
              {text('delivery', 'Delivery and service area', 'Locations, charges and timing.')}
              {text('cancellations', 'Changes and cancellations', 'Cutoffs, exceptions and rescheduling.')}
              {text(
                'returns',
                'Returns, refunds and warranty',
                'Describe eligibility. Money movements always require staff.',
              )}
            </>,
          ],
          [
            'FAQs',
            JSON.stringify(r.faq),
            <>
              {r.faq.map((f, i) => (
                <fieldset key={i}>
                  <legend>Question {i + 1}</legend>
                  <label>
                    Question
                    <input
                      required
                      maxLength={160}
                      value={f.question}
                      onChange={(e) =>
                        edit({ faq: r.faq.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })
                      }
                    />
                  </label>
                  <label>
                    Approved answer
                    <textarea
                      required
                      maxLength={500}
                      value={f.answer}
                      onChange={(e) =>
                        edit({ faq: r.faq.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="link"
                    onClick={() => edit({ faq: r.faq.filter((_, j) => j !== i) })}
                  >
                    <Trash2 size={15} /> Remove
                  </button>
                </fieldset>
              ))}
              <button
                type="button"
                className="btn secondary"
                disabled={r.faq.length >= 24}
                onClick={() => edit({ faq: [...r.faq, { question: '', answer: '' }] })}
              >
                <Plus size={16} /> Add FAQ
              </button>
            </>,
          ],
          [
            'Escalation',
            v.handoff + r.reviewWords,
            <>
              <label>
                When should a person take over?
                <small>For unclear requests the assistant asks once before handing over.</small>
                <textarea
                  rows={5}
                  maxLength={800}
                  value={v.handoff}
                  onChange={(e) => set({ ...v, handoff: e.target.value })}
                />
              </label>
              {text(
                'reviewWords',
                'Require approval for these phrases',
                'Comma-separated phrases, such as wholesale price, custom installation. The chat stays active.',
              )}
            </>,
          ],
          [
            'History',
            'restore versions',
            <>
              <button
                type="button"
                className="btn secondary"
                onClick={async () => {
                  try {
                    const h = await api('workspace', { action: 'history', tenantId });
                    list(h.rows);
                    notice(h.rows.length ? '' : 'No previous settings yet.');
                  } catch (e) {
                    notice(issue(e));
                  }
                }}
              >
                <History size={16} /> Previous settings
              </button>
              {history.map((x) => (
                <button
                  type="button"
                  key={x.revision}
                  className="prefRow"
                  onClick={() => {
                    if (!dirty || confirm('Discard these edits and load the saved profile?')) {
                      set({ ...x.profile, plan: base.plan });
                      review(true);
                    }
                  }}
                >
                  Restore profile · {new Date(x.saved_at).toLocaleString()}
                  <ChevronRight size={16} />
                </button>
              ))}
            </>,
          ],
        ]
      : section === 'Personality'
        ? [
            [
              'Voice',
              '',
              <>
                <label>
                  Assistant name
                  <input
                    value={r.agentName}
                    maxLength={60}
                    onChange={(e) => edit({ agentName: e.target.value })}
                  />
                </label>
                <label>
                  Tone
                  <select value={v.tone} onChange={(e) => set({ ...v, tone: e.target.value })}>
                    {[
                      ...new Set([v.tone, 'Warm and concise', 'Professional', 'Casual', 'Relaxed', 'Formal']),
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                {choice('style', 'Response length', ['Short', 'Balanced', 'Detailed'])}
                {choice('approach', 'Sales approach', ['Consultative', 'Informative', 'Proactive'])}
                {check('Numbered steps', 'Explain multi-step processes on separate lines.', r.steps, (x) =>
                  edit({ steps: x }),
                )}
              </>,
            ],
            [
              'Languages',
              '',
              <>
                {['English', 'Hindi', 'Telugu'].map((x) =>
                  check(x, 'Match the customer’s language when possible.', v.languages.includes(x), (on) =>
                    toggle('languages', x, on),
                  ),
                )}
              </>,
            ],
            [
              'Templates',
              '',
              <>
                {text(
                  'recommendationExample',
                  'Product recommendation',
                  'Example wording only. Prices always come from the catalogue.',
                )}
                {text(
                  'serviceExample',
                  'Service explanation',
                  'Show how to introduce the steps and time estimate.',
                )}
                {text(
                  'clarificationExample',
                  'Clarification',
                  'A short question to help the customer explain their needs.',
                )}
                {text(
                  'followUp',
                  'Team handover template',
                  'Optional customer-facing message. Avoid response deadlines or private details.',
                )}
              </>,
            ],
          ]
        : [
            [
              'Responsibilities',
              '',
              <>
                {capabilities
                  .slice(0, 5)
                  .map((x, i) =>
                    check(
                      x,
                      [
                        'Answer using approved facts.',
                        'Mark new conversations as engaged on purchase interest.',
                        'Use current catalogue prices and stock.',
                        'Gather preferences for staff confirmation.',
                        'Collect order details for staff.',
                      ][i],
                      v.goals.includes(x),
                      (on) => toggle('goals', x, on),
                    ),
                  )}
                {check(
                  'Remember preferences',
                  'Keep a brief customer summary for future replies.',
                  r.memory,
                  (x) => edit({ memory: x }),
                )}
              </>,
            ],
            [
              'Approvals',
              '',
              <>
                {check(
                  'Generate quotations',
                  'Use a single catalogue item and a verified quantity.',
                  r.quotes,
                  (x) => edit({ quotes: x }),
                )}
                {check(
                  'Prepare pro forma bills',
                  'Requires owner approval. Does not collect payment.',
                  r.bills,
                  (x) => edit({ bills: x }),
                )}
                <label>
                  Limits currency
                  <input
                    maxLength={3}
                    pattern="[A-Z]{3}"
                    value={r.currency}
                    onChange={(e) => edit({ currency: e.target.value.toUpperCase() })}
                  />
                </label>
                {r.quotes && (
                  <>
                    <label>
                      Quotation policy
                      <select
                        value={r.quoteLimit === 1000000000 ? 'auto' : r.quoteLimit ? 'limited' : 'review'}
                        onChange={(e) =>
                          edit({
                            quoteLimit:
                              e.target.value === 'review'
                                ? 0
                                : e.target.value === 'auto'
                                  ? 1000000000
                                  : 10000,
                          })
                        }
                      >
                        <option value="review">Always ask the owner</option>
                        <option value="limited">Automatic up to a limit</option>
                        <option value="auto">Automatic at verified catalogue prices</option>
                      </select>
                    </label>
                    {r.quoteLimit > 0 && r.quoteLimit < 1000000000
                      ? limit('quoteLimit', 'Automatic quote limit')
                      : null}
                    <small>
                      Discounts and exceptions require review. Automatic quotes are capped at 1 billion
                      currency units. Turn off Generate quotations to disable.
                    </small>
                  </>
                )}
                {v.goals.includes(capabilities[4]) && limit('orderLimit', 'Order intake limit')}
                <small>
                  Enter whole currency units. Zero, unknown totals and other currencies require review. Limits
                  do not authorise payment or fulfilment.
                </small>
                {check('Collect payments', 'Unavailable until a payment provider is connected.', false)}
                {check('Confirm appointments', 'Calendar integration is deferred.', false)}
              </>,
            ],
          ];
  const visible = blocks.filter(
    ([title, body]) => !q.trim() || [title, body].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <form
      className="prefEditor nrStudio"
      data-dirty={dirty}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!dirty || busy) return;
        if (
          !v.knowledge.trim() ||
          !v.handoff.trim() ||
          !v.languages.length ||
          !v.goals.length ||
          r.faq.some((f) => !f.answer.trim() || !f.question.trim())
        )
          return notice(
            'Complete your business description, handover rules, languages, responsibilities and FAQ entries.',
          );
        if (!confirming) {
          review(true);
          return;
        }
        wait(true);
        try {
          await save(v);
        } catch (e) {
          notice(issue(e));
        } finally {
          wait(false);
        }
      }}
    >
      {!confirming ? (
        <>
          {section === 'Business rules' && (
            <label className="ruleSearch">
              <Search size={16} />
              <input
                type="search"
                aria-label="Search business rules"
                placeholder="Search rules and answers"
                value={q}
                onChange={(e) => find(e.target.value)}
              />
            </label>
          )}
          <div className="nrGrid">
            <div className="nrRail">
              {visible.map(([title]) => (
                <button
                  type="button"
                  key={title}
                  aria-current={
                    (visible.find((x) => x[0] === part) || visible[0])?.[0] === title ? 'page' : undefined
                  }
                  onClick={() => select(title)}
                >
                  {title}
                </button>
              ))}
            </div>
            {!visible.length ? (
              <p>No matching sections.</p>
            ) : (
              visible
                .filter((x) => x === (visible.find((y) => y[0] === part) || visible[0]))
                .map(([title, , body]) => (
                  <section className="sheet stack" key={title}>
                    <h3>{title}</h3>
                    {body}
                  </section>
                ))
            )}
          </div>
        </>
      ) : (
        <section className="sheet stack">
          <h3>Review changes</h3>
          {changed.map((k) => (
            <details key={k}>
              <summary>{k.replace(/([A-Z])/g, ' $1')}</summary>
              {[base, v].map((p, i) => (
                <p key={i}>
                  <b>{i ? 'New' : 'Previous'}</b>{' '}
                  {display(k in rulesOf() ? rulesOf(p.rules)[k as keyof Rules] : p[k as keyof Profile])}
                </p>
              ))}
            </details>
          ))}
          <p>
            Saving applies all edits to future replies. Pending approvals expire so the new rules can be
            checked.
          </p>
          <button type="button" className="link" onClick={() => review(false)}>
            Back to editing
          </button>
        </section>
      )}
      <footer>
        {error && <p role="alert">{error}</p>}
        <small>{dirty ? changed.length + ' changes to review' : 'Saved settings'}</small>
        <button className="btn" disabled={!dirty || busy}>
          <ShieldCheck size={16} />
          {busy ? 'Saving…' : confirming ? 'Confirm changes' : 'Review changes'}
        </button>
      </footer>
    </form>
  );
}
