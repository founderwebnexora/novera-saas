import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { encryptTenantToken } from '../../../../../server/crypto.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    return NextResponse.json({ error: 'Server Supabase credentials are not configured.' }, { status: 503 });
  if (!process.env.TOKEN_ENCRYPTION_KEY || process.env.TOKEN_ENCRYPTION_KEY.length !== 64)
    return NextResponse.json({ error: 'Server credential encryption is not configured.' }, { status: 503 });
  if (!accessToken) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  const user = userData.user;
  if (authError || !user)
    return NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 });

  try {
    const input = (await request.json()) as Record<string, string>;
    const tenantId = input.tenantId?.trim();
    const fields = ['metaAppId', 'appSecret', 'verifyToken', 'wabaId', 'phoneNumberId', 'accessToken'];
    if (!tenantId || (!input.code && fields.some((field) => !input[field]?.trim())))
      return NextResponse.json(
        { error: 'Complete all Meta App, webhook, WABA, phone, catalog, and access token fields.' },
        { status: 400 },
      );

    const { data: membership, error: membershipError } = await admin
      .from('tenant_memberships')
      .select('role,active,tenants!inner(status)')
      .in('tenants.status', ['active', 'onboarding'])
      .eq('tenant_id', tenantId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (membershipError || !membership?.active || !['owner', 'admin'].includes(membership.role))
      return NextResponse.json(
        { error: 'Only an active workspace owner or admin can configure WhatsApp.' },
        { status: 403 },
      );

    const graph = `https://graph.facebook.com/${process.env.META_GRAPH_API_VERSION || 'v25.0'}`;
    const embedded = !!input.code;
    if (embedded) {
      if (
        !process.env.META_PROVIDER_SECRET ||
        !process.env.NEXT_PUBLIC_META_APP_ID ||
        !input.phoneNumberId ||
        !input.wabaId
      )
        return NextResponse.json({ error: 'Meta authorization was incomplete.' }, { status: 400 });
      input.metaAppId = process.env.NEXT_PUBLIC_META_APP_ID;
      input.appSecret = process.env.META_PROVIDER_SECRET;
      input.verifyToken = crypto.randomUUID();
      const exchange = await fetch(graph + '/oauth/access_token', {
        method: 'POST',
        body: new URLSearchParams({
          client_id: input.metaAppId,
          client_secret: input.appSecret,
          code: input.code,
        }),
        cache: 'no-store',
      });
      input.accessToken = (await exchange.json()).access_token;
      if (!exchange.ok || !input.accessToken)
        return NextResponse.json({ error: 'Meta authorization expired. Start again.' }, { status: 409 });
    }
    const debugUrl = new URL(`${graph}/debug_token`);
    debugUrl.searchParams.set('input_token', input.accessToken);
    debugUrl.searchParams.set('access_token', `${input.metaAppId}|${input.appSecret}`);
    const debugResponse = await fetch(debugUrl, { cache: 'no-store' });
    const debug = (await debugResponse.json()) as {
      data?: { is_valid?: boolean; app_id?: string; scopes?: string[] };
      error?: { message?: string };
    };
    if (!debugResponse.ok || !debug.data?.is_valid || debug.data.app_id !== input.metaAppId)
      return NextResponse.json(
        { error: 'Meta token verification failed. Check the App ID, App Secret, and access token.' },
        { status: 422 },
      );
    const requiredScopes = ['whatsapp_business_messaging', 'whatsapp_business_management'];
    const missingScopes = requiredScopes.filter((scope) => !debug.data?.scopes?.includes(scope));
    if (missingScopes.length)
      return NextResponse.json(
        { error: `Meta token is missing permissions: ${missingScopes.join(', ')}.` },
        { status: 422 },
      );

    const phoneResponse = await fetch(
      `${graph}/${encodeURIComponent(input.phoneNumberId)}?fields=id,display_phone_number,verified_name`,
      { headers: { Authorization: `Bearer ${input.accessToken}` }, cache: 'no-store' },
    );
    const phone = (await phoneResponse.json()) as {
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string };
    };
    if (!phoneResponse.ok || phone.id !== input.phoneNumberId)
      return NextResponse.json(
        { error: 'Meta could not verify this phone number ID with the supplied token.' },
        { status: 422 },
      );
    const wabaResponse = await fetch(`${graph}/${encodeURIComponent(input.wabaId)}/phone_numbers?fields=id`, {
      headers: { Authorization: `Bearer ${input.accessToken}` },
      cache: 'no-store',
    });
    const waba = (await wabaResponse.json()) as { data?: Array<{ id?: string }> };
    if (!wabaResponse.ok || !waba.data?.some((item) => item.id === input.phoneNumberId))
      return NextResponse.json(
        { error: 'The verified phone number is not attached to this WhatsApp Business Account ID.' },
        { status: 422 },
      );
    if (input.metaCatalogId?.trim()) {
      const catalogResponse = await fetch(
        `${graph}/${encodeURIComponent(input.metaCatalogId.trim())}?fields=id,name`,
        { headers: { Authorization: `Bearer ${input.accessToken}` }, cache: 'no-store' },
      );
      const catalog = (await catalogResponse.json()) as { id?: string };
      if (!catalogResponse.ok || catalog.id !== input.metaCatalogId.trim())
        return NextResponse.json(
          { error: 'Meta could not verify access to this catalog ID with the supplied token.' },
          { status: 422 },
        );
    }

    const callbackBase = process.env.WEBHOOK_PUBLIC_BASE_URL;
    if (!callbackBase?.startsWith('https://'))
      return NextResponse.json(
        { error: 'Set WEBHOOK_PUBLIC_BASE_URL to the public HTTPS address of the webhook server.' },
        { status: 503 },
      );
    const slug = `tenant-${tenantId.replaceAll('-', '').slice(0, 24)}`;
    const coexist = embedded && input.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING';
    if (embedded && !coexist) {
      if (!/^\d{6}$/.test(input.pin || ''))
        return NextResponse.json({ error: 'Choose a six digit registration PIN.' }, { status: 400 });
      const registered = await fetch(graph + '/' + encodeURIComponent(input.phoneNumberId) + '/register', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + input.accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ messaging_product: 'whatsapp', pin: input.pin }),
      });
      if (!registered.ok)
        return NextResponse.json(
          { error: 'Meta could not register this number. Check verification and account eligibility.' },
          { status: 409 },
        );
    }
    const token = encryptTenantToken(input.accessToken);
    const appSecret = encryptTenantToken(input.appSecret);
    const verifyToken = encryptTenantToken(input.verifyToken);
    const row = {
      tenant_id: tenantId,
      onboarding_method: coexist ? 'meta_coexistence' : 'manual_cloud_api',
      coexistence_enabled: coexist,
      provider_connected: embedded,
      webhook_slug: slug,
      meta_app_id: input.metaAppId.trim(),
      waba_id: input.wabaId.trim(),
      phone_number_id: input.phoneNumberId.trim(),
      display_phone_number: phone.display_phone_number ?? null,
      meta_catalog_id: input.metaCatalogId?.trim() || null,
      token_hint: token.hint,
      app_secret_hint: appSecret.hint,
      webhook_verify_token_hint: verifyToken.hint,
      encrypted_access_token: token.ciphertext,
      token_iv: token.iv,
      token_auth_tag: token.authTag,
      encrypted_app_secret: appSecret.ciphertext,
      app_secret_iv: appSecret.iv,
      app_secret_auth_tag: appSecret.authTag,
      encrypted_verify_token: verifyToken.ciphertext,
      verify_token_iv: verifyToken.iv,
      verify_token_auth_tag: verifyToken.authTag,
      permissions_verified: requiredScopes.map((name) => ({ name, granted: true })),
      health_status: 'unverified',
      last_health_check_at: new Date().toISOString(),
      webhook_subscribed: false,
      walkthrough_completed: false,
      created_by: user.id,
    };
    const { error: saveError } = await admin
      .from('whatsapp_integrations')
      .upsert(row, { onConflict: 'tenant_id' });
    if (saveError) throw saveError;
    const callback = callbackBase.replace(/\/$/, '') + '/api/webhooks/whatsapp/' + slug;
    if (embedded) {
      const sub = await fetch(graph + '/' + encodeURIComponent(input.wabaId) + '/subscribed_apps', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + input.accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ override_callback_uri: callback, verify_token: input.verifyToken }),
      });
      const ok = sub.ok && (await sub.json()).success === true;
      await admin
        .from('whatsapp_integrations')
        .update({
          webhook_subscribed: ok,
          health_status: ok ? 'healthy' : 'degraded',
          walkthrough_completed: ok,
        })
        .eq('tenant_id', tenantId);
      if (!ok)
        return NextResponse.json(
          {
            error:
              'Meta could not subscribe to the workspace callback. Ask support to check the app configuration.',
          },
          { status: 409 },
        );
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({
      ok: true,
      webhookCallbackUrl: `${callbackBase.replace(/\/$/, '')}/api/webhooks/whatsapp/${slug}`,
      verifyTokenOnce: input.verifyToken,
      webhookFields: ['messages'],
      phone: { displayPhone: phone.display_phone_number, verifiedName: phone.verified_name },
    });
  } catch (error) {
    console.error('WhatsApp provisioning failed');
    return NextResponse.json(
      { error: 'Could not securely save WhatsApp setup. Check server configuration and try again.' },
      { status: 500 },
    );
  }
}
