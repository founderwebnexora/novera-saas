'use client';
import { useState } from 'react';
import { profile, industries, scenario, type Profile } from '../../lib/business';
import { issue } from '../../lib/api';

export function ProfileEditor({ a, save }: { a: any; save: (v: Profile) => Promise<void> }) {
  const [v, set] = useState<Profile>(() => ({ ...profile(), ...a.draft })),
    [error, msg] = useState(''),
    [busy, wait] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify({ ...profile(), ...a.draft });
  function field(k: keyof Profile, label: string, options?: string[], multi = false, required = false) {
    const value = String(v[k] || '');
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
  const row = scenario(v.industry);
  return (
    <form
      className="prefEditor"
      data-dirty={dirty}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !dirty) return;
        if (
          !confirm(
            'Apply your changes to ' +
              Object.keys(v)
                .filter((k) => v[k as keyof Profile] !== a.draft[k])
                .join(', ') +
              '? Pending approvals expire.',
          )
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
      <div className="prefFields stack">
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
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        <small>{dirty ? 'Changes will apply without restarting Autopilot.' : '* Required fields'}</small>
        <div className="actions">
          <button className="btn" disabled={busy || !dirty}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </footer>
    </form>
  );
}
