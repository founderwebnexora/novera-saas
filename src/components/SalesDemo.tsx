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
} from 'lucide-react';
import { api, issue } from '../lib/api';
import { industries, scenario } from '../lib/business';
import { examples } from '../lib/sales-preview';

type Session = { name: string; location: string; expires: string; token: string };
type Turn = { from: 'ai' | 'customer'; text: string };
function Chat({ session }: { session: Session }) {
  const [messages, set] = useState<Turn[]>([]),
    [q, write] = useState(''),
    [busy, wait] = useState(false),
    [err, warn] = useState(''),
    [expired, expire] = useState(false);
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
        { token: session.token, question: text, previous: messages.slice(-6) },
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
            set([]);
            write('');
            warn('');
          }}
        >
          <RotateCcw size={17} />
        </button>
      </div>
      <div className="tryThread" ref={pane} role="log" aria-live="polite">
        <small>AI demo · No real orders or bookings</small>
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
}: {
  lead?: any;
  leads: any[];
  choose: (v: string) => void;
}) {
  const [industry, select] = useState(scenario(lead?.industry)[0]),
    [name, rename] = useState(lead?.company || ''),
    [place, locate] = useState(lead?.location || ''),
    [items, edit] = useState(examples[industry]),
    [language, speak] = useState('English');
  const [session, launch] = useState<Session>(),
    [busy, wait] = useState(false),
    [err, warn] = useState(''),
    [copied, copy] = useState(false);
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
      if (session) {
        await api('hq', { action: 'endPreview', token: session.token });
        launch(undefined);
      } else {
        const result = await api('hq', {
          action: 'startPreview',
          lead: lead?.id,
          industry,
          name,
          location: place,
          items,
          language,
        });
        launch({ ...result, name, location: place });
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
            {new Date(session.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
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
          <div className="flexline">
            <h2>Business details</h2>
            <small>15 minutes · 15 replies</small>
          </div>
          {leads.length > 0 && (
            <label>
              Use a saved lead · Optional
              <select value={lead?.id || ''} onChange={(e) => choose(e.target.value)}>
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
                value={industry}
                onChange={(e) => {
                  const value = e.target.value;
                  if (
                    items !== examples[industry] &&
                    !confirm('Replace edited items with examples for this industry?')
                  )
                    return;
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
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              Location
              <input
                required
                maxLength={120}
                placeholder="Banjara Hills, Hyderabad"
                value={place}
                onChange={(e) => locate(e.target.value)}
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
              value={items}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <small>Edit the sample items and prices. Demo hours are Monday to Saturday, 10 am–6 pm.</small>
          {err && <p role="alert">{err}</p>}
          <button disabled={busy || !name.trim() || !place.trim() || !items.trim()} className="btn">
            {busy ? 'Starting…' : 'Start live demo'} <ArrowRight size={17} />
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
            {items
              .split('\n')
              .filter(Boolean)
              .slice(0, 4)
              .map((x, i) => (
                <p key={i}>{x}</p>
              ))}
          </div>
          <small>Start the chat here or share a QR code for the customer’s phone.</small>
        </div>
      )}
    </div>
  );
}
