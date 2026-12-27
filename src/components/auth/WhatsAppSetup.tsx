'use client';

import { FormEvent, useEffect, useState } from 'react';
import { api, issue } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import type { DashboardPage } from './AuthGate';

const fields = [
  ['metaAppId', 'Meta App ID'],
  ['appSecret', 'Meta App Secret'],
  ['verifyToken', 'Webhook Verify Token'],
  ['wabaId', 'Messaging Account ID (formerly WABA ID)'],
  ['phoneNumberId', 'Phone Number ID'],
  ['metaCatalogId', 'Meta Catalog ID (optional for first connection)'],
  ['accessToken', 'System User Access Token'],
] as const;

export function WhatsAppSetup({
  tenantId,
  email,
  page,
  onClose,
}: {
  onClose: () => void;
  tenantId: string;
  email: string;
  page: DashboardPage;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    webhookCallbackUrl: string;
    verifyTokenOnce: string;
    phone?: { displayPhone?: string; verifiedName?: string };
  } | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<'pending' | 'confirmed' | 'attention' | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [setupComplete, setSetupComplete] = useState<boolean | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [retryStatus, setRetryStatus] = useState(0);

  useEffect(() => {
    if (setupComplete === true) return;
    let stopped = false;
    let timer: number | undefined;
    async function checkStatus() {
      const { data } = await supabase!.auth.getSession();
      if (!data.session) {
        if (!stopped) {
          setStatusError('Your session expired. Please sign in again.');
          setStatusLoading(false);
        }
        return;
      }
      try {
        const response = await fetch(
          `/api/integrations/whatsapp/status?tenantId=${encodeURIComponent(tenantId)}`,
          {
            headers: { Authorization: `Bearer ${data.session.access_token}` },
            cache: 'no-store',
          },
        );
        const status = (await response.json()) as {
          configured?: boolean;
          onboardingComplete?: boolean;
          webhookVerified?: boolean;
          healthStatus?: string;
          canManage?: boolean;
          error?: string;
        };
        if (!response.ok) throw new Error(status.error ?? 'Could not check WhatsApp setup.');
        if (!stopped) {
          const complete = status.onboardingComplete === true || status.webhookVerified === true;
          setSetupComplete(complete);
          setCanManage(status.canManage === true);
          setWebhookStatus(
            complete
              ? status.webhookVerified
                ? 'confirmed'
                : 'attention'
              : status.healthStatus === 'degraded'
                ? 'attention'
                : status.configured
                  ? 'pending'
                  : null,
          );
          setStatusError('');
          if (complete && result) {
            setShowForm(false);
            setResult(null);
            onClose();
          } else if (status.configured && timer === undefined)
            timer = window.setInterval(() => void checkStatus(), 4000);
        }
      } catch (error) {
        if (!stopped)
          setStatusError(error instanceof Error ? error.message : 'Could not check WhatsApp setup.');
      } finally {
        if (!stopped) setStatusLoading(false);
      }
    }
    void checkStatus();
    return () => {
      stopped = true;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [tenantId, setupComplete, retryStatus, result]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const { data } = await supabase!.auth.getSession();
    if (!data.session) {
      setBusy(false);
      setError('Your session expired. Please sign in again.');
      return;
    }
    const response = await fetch('/api/integrations/whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ ...values, tenantId }),
    });
    const body = await response.json();
    setBusy(false);
    if (!response.ok) {
      setError(body.error ?? 'WhatsApp setup failed.');
      return;
    }
    setValues({});
    setWebhookStatus('pending');
    setSetupComplete(false);
    setShowForm(true);
    setStatusError('');
    setResult(body);
  }

  if (statusLoading)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
        <section
          role="status"
          className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm text-slate-600 shadow-sm"
        >
          Checking your workspace setup…
        </section>
      </main>
    );
  if (setupComplete === null && statusError)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold">Could not check WhatsApp setup</h1>
          <p role="alert" className="mt-2 text-sm text-rose-700">
            {statusError}
          </p>
          <button
            onClick={() => {
              setStatusLoading(true);
              setRetryStatus((value) => value + 1);
            }}
            className="mt-4 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
          >
            Try again
          </button>
          <button onClick={() => void supabase?.auth.signOut()} className="ml-3 text-sm text-slate-500">
            Sign out
          </button>
        </section>
      </main>
    );
  if (!canManage)
    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-4">
        <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-bold">Workspace setup needs an owner</h1>
          <p className="mt-2 text-sm text-slate-600">
            Ask a workspace owner or admin to finish the WhatsApp connection.
          </p>
          <button
            onClick={() => void supabase?.auth.signOut()}
            className="mt-4 text-sm font-semibold text-indigo-700"
          >
            Sign out
          </button>
        </section>
      </main>
    );
  return (
    <main className="min-h-screen bg-slate-50 p-4 py-10">
      <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-8">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold tracking-wide text-indigo-700">NOVERA · CLIENT SETUP</div>
          <div className="flex items-center gap-4">
            {
              <button onClick={onClose} className="text-xs font-semibold text-indigo-700">
                Back to dashboard
              </button>
            }
            <button onClick={() => void supabase?.auth.signOut()} className="text-xs text-slate-500">
              Sign out {email}
            </button>
          </div>
        </div>
        <h1 className="mt-5 text-2xl font-bold text-slate-900">Connect WhatsApp Business</h1>
        {process.env.NEXT_PUBLIC_META_APP_ID && process.env.NEXT_PUBLIC_META_CONFIG_ID && (
          <Embedded tenantId={tenantId} onClose={onClose} />
        )}
        <details className="mt-5" open={!process.env.NEXT_PUBLIC_META_CONFIG_ID}>
          <summary>Advanced · Connect your own Meta app</summary>
          <p className="mt-2 text-sm text-slate-600">
            Enter values from your Meta App and WhatsApp Cloud API. Novera checks the token against Meta
            before encrypting and saving these credentials to this workspace.
          </p>
          <form onSubmit={submit} className="mt-6 grid gap-4 sm:grid-cols-2">
            {fields.map(([name, label]) => (
              <label key={name} className="text-xs font-semibold text-slate-700">
                {label}
                <input
                  required={name !== 'metaCatalogId'}
                  type={['appSecret', 'verifyToken', 'accessToken'].includes(name) ? 'password' : 'text'}
                  autoComplete="off"
                  value={values[name] ?? ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [name]: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal focus:border-indigo-500 focus:outline-none"
                />
              </label>
            ))}
            <button
              disabled={busy}
              className="sm:col-span-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? 'Verifying with Meta and saving securely…' : 'Verify and save credentials'}
            </button>
          </form>
        </details>
        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        {result && (
          <div
            className={`mt-5 rounded-xl border p-4 text-sm ${webhookStatus === 'confirmed' ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}
          >
            <h2 className="font-bold">
              {webhookStatus === 'confirmed'
                ? 'Meta webhook callback verified'
                : webhookStatus === 'attention'
                  ? 'Meta callback reached us, but account subscription needs attention'
                  : 'Meta credentials saved — finish webhook verification'}
            </h2>
            <p className="mt-2">
              Phone: {result.phone?.displayPhone ?? 'verified'}{' '}
              {result.phone?.verifiedName ? `· ${result.phone.verifiedName}` : ''}
            </p>
            <p className="mt-3 text-xs font-semibold">Callback URL</p>
            <code className="mt-1 block break-all rounded bg-white p-2 text-xs">
              {result.webhookCallbackUrl}
            </code>
            <p className="mt-3 text-xs font-semibold">Webhook verify token</p>
            <code className="mt-1 block break-all rounded bg-white p-2 text-xs">
              {result.verifyTokenOnce}
            </code>
            {webhookStatus === 'confirmed' ? (
              <p className="mt-3">
                Novera confirmed the webhook callback and Messaging Account subscription. Your dashboard is
                ready.
              </p>
            ) : (
              <p className="mt-3">
                In Meta Developer Console → WhatsApp → Configuration, enter both values and choose{' '}
                <strong>Verify and save</strong>. Keep this page open; Novera checks the saved callback status
                automatically.
              </p>
            )}
            <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 p-3 text-xs">
              If your Meta app is unpublished, delivery is restricted. While it remains in Development mode,
              only dashboard test webhooks and app-role users’ events are delivered; live customer events
              require the app to be published and the required permissions approved.
            </p>
          </div>
        )}
        <p className="mt-6 border-t pt-4 text-xs text-slate-500">
          Workspace ID: <code>{tenantId}</code>. Credentials are sent only to the Novera server over HTTPS and
          never returned in the response.
        </p>
      </section>
    </main>
  );
}
function Embedded({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const [msg, say] = useState(''),
    [pin, choose] = useState(''),
    [ready, enable] = useState(false),
    [busy, wait] = useState(false);
  useEffect(() => {
    const init = () => {
      const fb = (window as any).FB;
      if (!fb) return;
      fb.init({
        appId: process.env.NEXT_PUBLIC_META_APP_ID,
        version: process.env.NEXT_PUBLIC_META_GRAPH_VERSION || 'v25.0',
        cookie: false,
        xfbml: false,
      });
      enable(true);
    };
    if ((window as any).FB) {
      init();
      return;
    }
    const sdk = document.createElement('script');
    sdk.src = 'https://connect.facebook.net/en_US/sdk.js';
    sdk.async = true;
    sdk.onload = init;
    sdk.onerror = () => say('Could not load Meta. Check your connection.');
    document.head.appendChild(sdk);
    return () => sdk.remove();
  }, []);
  const [token, setToken] = useState(''),
    [result, finish] = useState<any>();
  useEffect(() => {
    if (!busy) return;
    const listen = (e: MessageEvent) => {
      if (
        !['https://www.facebook.com', 'https://web.facebook.com', 'https://business.facebook.com'].includes(
          e.origin,
        )
      )
        return;
      try {
        const x = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (x.type !== 'WA_EMBEDDED_SIGNUP') return;
        if (
          ['FINISH', 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(x.event) &&
          x.data?.waba_id &&
          x.data?.phone_number_id
        )
          finish({ phoneNumberId: x.data.phone_number_id, wabaId: x.data.waba_id, event: x.event });
        else if (['CANCEL', 'ERROR'].includes(x.event)) {
          say('Connection cancelled.');
          wait(false);
        }
      } catch {}
    };
    window.addEventListener('message', listen);
    const timer = setTimeout(() => {
      wait(false);
      say('Connection timed out. Try again.');
    }, 300000);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', listen);
    };
  }, [busy]);
  useEffect(() => {
    if (!busy || !result || !token) return;
    say('Checking the phone number and callback…');
    api('integrations/whatsapp', { ...result, tenantId, pin, code: token })
      .then(onClose)
      .catch((e) => {
        say(issue(e));
        wait(false);
      });
  }, [result, token, busy]);
  return (
    <section className="stack mt-5">
      <p>
        Use an account you control. Check number eligibility with Meta before switching an existing
        connection.
      </p>
      <label>
        Registration PIN for new Cloud API numbers only. Leave blank for Business app coexistence.
        <input
          type="password"
          inputMode="numeric"
          disabled={busy}
          maxLength={6}
          value={pin}
          onChange={(e) => choose(e.target.value)}
        />
      </label>
      <button
        className="btn"
        disabled={!ready || busy}
        onClick={() => {
          setToken('');
          finish(null);
          wait(true);
          say('Complete authorization in Meta, then choose Finish.');
          (window as any).FB.login(
            (response: any) => {
              if (response.authResponse?.code) setToken(response.authResponse.code);
              else {
                wait(false);
                say('Authorization not completed.');
              }
            },
            {
              config_id: process.env.NEXT_PUBLIC_META_CONFIG_ID,
              response_type: 'code',
              override_default_response_type: true,
              extras: { setup: {} },
            },
          );
        }}
      >
        Continue with Meta
      </button>
      <p role="status">{msg}</p>
    </section>
  );
}
