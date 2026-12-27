'use client';
import { useState } from 'react';
import { api, issue } from '../../lib/api';
const modes: Record<string, string> = {
  normal: 'Regular hours',
  paused: 'AI paused',
  drafts: 'Drafts only',
  limited: 'Enquiries only',
  closed: 'Temporarily closed',
};
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function Availability({ setup }: { setup: any }) {
  const a = setup.assistant;
  const initial =
    a?.resume_at && Date.parse(a.resume_at) <= Date.now() ? 'normal' : a?.availability || 'normal';
  const [mode, set] = useState(initial),
    [busy, wait] = useState(false),
    [error, msg] = useState(''),
    [duration, pick] = useState(initial !== 'normal' ? (a.resume_at ? 'keep' : '') : '24');
  if (!a || setup.legacy) return null;
  const status =
    modes[initial] +
    (initial !== 'normal' && a.resume_at ? ' · until ' + new Date(a.resume_at).toLocaleString() : '');
  if (!setup.manage) return <p>{status}</p>;
  return (
    <details className="sheet availability">
      <summary>Agent availability · {status}</summary>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          wait(true);
          try {
            const weekly: Record<number, string> = {};
            days.forEach((day, i) => {
              if (f.has(day)) weekly[i + 1] = 'off';
              else if (f.get(day + 'start') || f.get(day + 'end'))
                weekly[i + 1] = f.get(day + 'start') + '-' + f.get(day + 'end');
            });
            const until =
              mode === 'normal' || !duration
                ? null
                : duration === 'custom'
                  ? new Date(String(f.get('until'))).toISOString()
                  : duration === 'keep'
                    ? a.resume_at
                    : new Date(Date.now() + Number(duration) * 3600000).toISOString();
            await api('workspace', {
              action: 'availability',
              tenantId: setup.tenantId,
              mode,
              until,
              note: f.get('note'),
              disabled: f.getAll('disabled'),
              weekly,
            });
            location.reload();
          } catch (e) {
            msg(issue(e));
            wait(false);
          }
        }}
      >
        <label>
          Business-wide mode
          <select value={mode} onChange={(e) => set(e.target.value)}>
            {Object.entries(modes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {mode !== 'normal' && (
          <>
            <label>
              Resume regular hours
              <select value={duration} onChange={(e) => pick(e.target.value)}>
                {initial !== 'normal' && a.resume_at && <option value="keep">Keep current time</option>}
                <option value="1">In an hour</option>
                <option value="24">In 24 hours</option>
                <option value="48">In 48 hours</option>
                <option value="custom">Choose time</option>
                <option value="">Only when I resume</option>
              </select>
            </label>
            {duration === 'custom' && (
              <label>
                Resume in {Intl.DateTimeFormat().resolvedOptions().timeZone}
                <input required type="datetime-local" name="until" />
              </label>
            )}
          </>
        )}
        {mode === 'closed' && (
          <label>
            Optional automatic reply · once per chat per closure in Autopilot. Leave blank for silence.
            <textarea name="note" maxLength={300} defaultValue={a.closure_note} />
          </label>
        )}
        <p className="muted">
          Temporary modes override weekly hours. They never enable a paused deployment. Enquiries only stops
          order and appointment requests.
        </p>
        <details>
          <summary>Weekly AI hours · {a.draft.timezone}</summary>
          <p>Leave times empty for all day. Outside these hours AI stays silent.</p>
          {days.map((day, i) => {
            const slot = a.weekly?.[i + 1] || '';
            const [start, end] = slot.split('-');
            return (
              <div key={day} className="row">
                <label>
                  {day} <input name={day} type="checkbox" defaultChecked={slot === 'off'} /> Off
                </label>
                <div className="flex gap-2">
                  <input type="time" name={day + 'start'} aria-label={day + ' start'} defaultValue={start} />
                  <input type="time" name={day + 'end'} aria-label={day + ' end'} defaultValue={end} />
                </div>
              </div>
            );
          })}
        </details>
        <details>
          <summary>Disable individual capabilities</summary>
          {a.draft.goals.map((g: string) => (
            <label key={g}>
              <input
                type="checkbox"
                name="disabled"
                value={g}
                defaultChecked={a.disabled_goals?.includes(g)}
              />{' '}
              Disable {g}
            </label>
          ))}
        </details>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="btn small">
          {busy ? 'Saving…' : 'Save availability'}
        </button>
      </form>
    </details>
  );
}
