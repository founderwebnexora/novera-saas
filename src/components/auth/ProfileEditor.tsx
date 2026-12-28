'use client';
import { useRef, useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { profile, industries, scenario, capabilities, type Profile } from '../../lib/business';
import { issue } from '../../lib/api';

export function ProfileEditor({
  a,
  rules = false,
  close,
  save,
}: {
  a: any;
  rules?: boolean;
  close?: () => void;
  save: (v: Profile) => Promise<void>;
}) {
  const [v, set] = useState<Profile>(() => ({ ...profile(), ...a.draft })),
    [q, search] = useState(''),
    [error, msg] = useState(''),
    [busy, wait] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  const dirty = JSON.stringify(v) !== JSON.stringify({ ...profile(), ...a.draft });
  function cancel() {
    if (!busy && (!dirty || confirm('Discard unsaved changes?'))) close?.();
  }
  const match = (...values: string[]) => values.join(' ').toLowerCase().includes(q.trim().toLowerCase());
  function field(k: keyof Profile, label: string, options?: string[], multi = false, required = false) {
    const value = String(v[k] || '');
    if (!match(label, value, ...(options || []))) return null;
    const props = {
      value,
      required,
      onChange: (e: { target: { value: string } }) =>
        set({ ...v, [k]: e.target.value, ...(k === 'industry' ? { structure: '' } : {}) }),
    };
    return (
      <label key={k}>
        {label}
        {required ? ' *' : ''}
        {options ? (
          <select {...props}>
            <option value="" disabled>
              Select…
            </option>
            {Array.from(new Set([...options, value]))
              .filter(Boolean)
              .map((x) => (
                <option key={x}>{x}</option>
              ))}
          </select>
        ) : multi ? (
          <textarea {...props} rows={k === 'knowledge' ? 8 : 3} maxLength={k === 'knowledge' ? 9000 : 800} />
        ) : (
          <input {...props} maxLength={800} />
        )}
      </label>
    );
  }
  function choices(k: 'goals' | 'languages', title: string, options: string[]) {
    if (!match(title, ...options)) return null;
    return (
      <div className="prefOptions" key={k}>
        <b>{title} *</b>
        {options.map((x) => (
          <label className="prefCheck" key={x}>
            <input
              type="checkbox"
              checked={v[k].includes(x)}
              onChange={(e) =>
                set({ ...v, [k]: e.target.checked ? [...v[k], x] : v[k].filter((item) => item !== x) })
              }
            />
            {x}
          </label>
        ))}
      </div>
    );
  }
  const row = scenario(v.industry);
  const items = rules
    ? [
        field('knowledge', 'Knowledge, pricing and policies', undefined, true, true),
        choices('goals', 'Agent responsibilities', capabilities),
        field('questions', 'Questions for new customers', undefined, true),
        field('staff', 'Staff and public schedules', undefined, true),
        choices('languages', 'Reply languages', ['English', 'Hindi', 'Telugu']),
        field('tone', 'Tone', ['Warm and concise', 'Professional', 'Casual']),
        field('handoff', 'When staff should take over', undefined, true, true),
      ]
    : [];
  const form = (
    <form
      className="prefEditor"
      data-dirty={dirty}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !dirty) return;
        if (rules && (!v.knowledge.trim() || !v.handoff.trim() || !v.languages.length || !v.goals.length)) {
          search('');
          msg('Add knowledge, a handoff rule, a language and a responsibility.');
          return;
        }
        if (
          a.deployment !== 'off' &&
          !confirm('Saving turns off AI until you test your changes and reactivate Autopilot. Continue?')
        )
          return;
        wait(true);
        msg('');
        try {
          await save(v);
        } catch (e) {
          msg(issue(e));
        } finally {
          wait(false);
        }
      }}
    >
      {rules && (
        <header>
          <div className="flexline">
            <h2>Business rules</h2>
            <button type="button" className="square" aria-label="Close rules" onClick={cancel}>
              <X />
            </button>
          </div>
          <label className="ruleSearch">
            <Search size={16} />
            <input
              type="search"
              aria-label="Search business rules"
              placeholder="Search titles and rule text"
              value={q}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
            />
          </label>
        </header>
      )}
      <div className="prefFields stack">
        {rules ? (
          <>
            <small>Use public information only. Saving applies all edits, including filtered sections.</small>
            {items.some(Boolean) ? (
              items
            ) : (
              <p>
                No matching rules.{' '}
                <button type="button" className="link" onClick={() => search('')}>
                  Clear search
                </button>
              </p>
            )}
          </>
        ) : (
          <>
            <section className="sheet stack">
              <h3>Business identity</h3>
              {field('name', 'Business name', undefined, false, true)}
              <div className="prefPair">
                {field(
                  'industry',
                  'Industry',
                  industries.map((i) => i[0]),
                  false,
                  true,
                )}
                {field('structure', 'Business type', row[2].split('|'), false, true)}
              </div>
              <div className="prefPair">
                {field('phone', 'Public phone')}
                {field('website', 'Website')}
              </div>
              {field('address', 'Address or service area')}
            </section>
            <section className="sheet stack">
              <h3>Opening hours</h3>
              <p>These hours tell customers when you’re open. Agent availability is separate.</p>
              {field('hours', 'Hours and breaks', undefined, true, true)}
              {field('timezone', 'Time zone', undefined, false, true)}
              {field('holidays', 'Holidays and closures')}
            </section>
          </>
        )}
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        <small>
          {dirty ? 'Saving turns off AI until you test your changes and reactivate Autopilot.' : '* Required fields'}
        </small>
        <div className="actions">
          {rules && (
            <button type="button" className="btn secondary" disabled={busy} onClick={cancel}>
              Cancel
            </button>
          )}
          <button className="btn" disabled={busy || !dirty}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </footer>
    </form>
  );
  return rules ? (
    <dialog
      ref={ref}
      className="rulesDialog"
      aria-label="Business rules"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      {form}
    </dialog>
  ) : (
    form
  );
}
