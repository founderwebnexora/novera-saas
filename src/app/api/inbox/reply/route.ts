import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { decryptTenantToken } from '../../../../../server/crypto.ts';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    return NextResponse.json({ error: 'Server Supabase credentials are not configured.' }, { status: 503 });
  if (!accessToken) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user)
    return NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 });

  let file: File | null = null;
  let input: {
    tenantId?: string;
    conversationId?: string;
    body?: string;
    reviewId?: string;
    revision?: number;
    seenId?: string;
    completeDecision?: boolean;
  };
  try {
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      if (Number(request.headers.get('content-length')) > 4250000) return new Response(null, { status: 413 });
      const f = await request.formData(),
        part = f.get('file');
      if (
        !(part instanceof File) ||
        !part.size ||
        part.size > 4000000 ||
        !['image/jpeg', 'image/png', 'application/pdf'].includes(part.type)
      )
        return NextResponse.json({ error: 'Choose a JPEG, PNG or PDF under 4 MB.' }, { status: 400 });
      file = part;
      input = {
        tenantId: String(f.get('tenantId') || ''),
        conversationId: String(f.get('conversationId') || ''),
        seenId: String(f.get('seenId') || ''),
        reviewId: String(f.get('reviewId') || ''),
        revision: Number(f.get('revision')),
        body: String(f.get('body') || ''),
      };
    } else input = (await request.json()) as typeof input;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const tenantId = input.tenantId?.trim();
  const conversationId = input.conversationId?.trim();
  const body = input.body?.trim() || '';
  if (!tenantId || !conversationId || (!file && !body) || body.length > (file ? 1024 : 4096))
    return NextResponse.json({ error: 'Enter a message of 1 to 4096 characters.' }, { status: 400 });

  const { data: membership } = await admin
    .from('tenant_memberships')
    .select('id,role,active,tenants!inner(status)')
    .in('tenants.status', ['active', 'onboarding'])
    .eq('tenant_id', tenantId)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (!membership?.active || !['owner', 'admin', 'agent'].includes(membership.role))
    return NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 });

  if (
    !(
      await admin.rpc('can_handle', { workspace: tenantId, member_id: membership.id, thread: conversationId })
    ).data
  )
    return NextResponse.json({ error: 'Conversation access changed.' }, { status: 403 });
  const { data: conversation, error: conversationError } = await admin
    .from('conversations')
    .select('id,service_window_expires_at,contacts(wa_id)')
    .eq('id', conversationId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (conversationError || !conversation)
    return NextResponse.json({ error: 'Conversation not found in this workspace.' }, { status: 404 });
  if (
    !conversation.service_window_expires_at ||
    new Date(conversation.service_window_expires_at).getTime() <= Date.now()
  ) {
    return NextResponse.json(
      {
        error:
          'The 24-hour customer service window is closed. An approved WhatsApp message template is required outside that window.',
      },
      { status: 409 },
    );
  }
  const contact = conversation.contacts as unknown as { wa_id?: string } | null;
  if (!contact?.wa_id)
    return NextResponse.json({ error: 'Customer WhatsApp ID is missing.' }, { status: 409 });

  const { data: integration } = await admin
    .from('whatsapp_integrations')
    .select('phone_number_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version')
    .eq('tenant_id', tenantId)
    .eq('webhook_subscribed', true)
    .eq('health_status', 'healthy')
    .maybeSingle();
  if (!integration)
    return NextResponse.json({ error: 'WhatsApp connection is not active.' }, { status: 409 });
  const token = decryptTenantToken({
    ciphertext: integration.encrypted_access_token,
    iv: integration.token_iv,
    authTag: integration.token_auth_tag,
    keyVersion: integration.token_key_version,
  });

  const version = process.env.META_GRAPH_API_VERSION || 'v25.0';
  const kind = file ? (file.type === 'application/pdf' ? 'document' : 'image') : 'text';
  let attachment: { id: string; caption?: string; filename?: string } | undefined;
  if (file) {
    const form = new FormData();
    form.set('messaging_product', 'whatsapp');
    form.set('type', file.type);
    form.set('file', file);
    const res = await fetch(
      'https://graph.facebook.com/' +
        version +
        '/' +
        encodeURIComponent(integration.phone_number_id) +
        '/media',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(25000),
      },
    ).catch(() => null);
    const uploaded = await res?.json().catch(() => null);
    if (!res?.ok || !/^\d{1,32}$/.test(uploaded?.id))
      return NextResponse.json({ error: 'WhatsApp could not upload this attachment.' }, { status: 502 });
    attachment = {
      id: String(uploaded.id),
      caption: body || undefined,
      filename: kind === 'document' ? file.name.slice(0, 120) : undefined,
    };
  }
  const preview = body || '[' + kind + ']';
  const { error: checkWindow } = await admin
    .from('conversations')
    .update({ controls_changed: new Date().toISOString() })
    .eq('tenant_id', tenantId)
    .eq('id', conversationId)
    .gt('service_window_expires_at', new Date().toISOString())
    .select('id')
    .single();
  if (checkWindow)
    return NextResponse.json({ error: 'Check the reply window and try again.' }, { status: 409 });
  const { data: savedMessage, error: insertError } = await admin
    .from('messages')
    .insert({
      tenant_id: tenantId,
      conversation_id: conversationId,
      sender_type: 'human',
      sender_member_id: membership.id,
      source: 'whatsapp_cloud',
      message_type: kind,
      body: preview,
      metadata: {
        complete_decision: input.completeDecision === true,
        seen_id: input.seenId || null,
        ...(attachment ? { media_id: attachment.id, filename: attachment.filename } : {}),
        ...(input.reviewId ? { review_id: input.reviewId, review_version: input.revision } : {}),
      },
      delivery_status: 'queued',
    })
    .select('id,conversation_id,body,sender_type,message_type,created_at,delivery_status')
    .single();
  if (insertError?.code === 'P0001')
    return NextResponse.json(
      { error: input.reviewId ? 'Request changed. Check the assignment and decision before sending.' : 'Conversation changed. Check the latest message and handler before sending.' },
      { status: 409 },
    );
  if (insertError || !savedMessage)
    return NextResponse.json({ error: 'Could not save the reply before sending.' }, { status: 500 });

  const metaResponse = await fetch(
    `https://graph.facebook.com/${version}/${encodeURIComponent(integration.phone_number_id)}/messages`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: contact.wa_id,
        type: kind,
        [kind]: attachment || { preview_url: false, body },
      }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    },
  ).catch(() => null);
  if (!metaResponse) {
    await admin
      .from('messages')
      .update({ delivery_status: 'failed' })
      .eq('id', savedMessage.id)
      .eq('tenant_id', tenantId);
    return NextResponse.json(
      { error: 'Delivery uncertain. Check WhatsApp before retrying.' },
      { status: 502 },
    );
  }
  const meta = (await metaResponse.json().catch(() => ({}))) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string };
  };
  const wamid = meta.messages?.[0]?.id;
  if (!metaResponse.ok || !wamid) {
    await admin
      .from('messages')
      .update({ delivery_status: 'failed' })
      .eq('id', savedMessage.id)
      .eq('tenant_id', tenantId);
    return NextResponse.json({ error: 'Meta did not accept the WhatsApp reply.' }, { status: 502 });
  }

  const { data: sentMessage, error: updateError } = await admin
    .from('messages')
    .update({ wamid, delivery_status: 'sent' })
    .eq('id', savedMessage.id)
    .eq('tenant_id', tenantId)
    .select('id,conversation_id,body,sender_type,message_type,created_at,delivery_status')
    .single();
  if (updateError || !sentMessage)
    return NextResponse.json(
      { error: 'Meta accepted the reply, but Novera could not update its local message record.' },
      { status: 500 },
    );
  await admin
    .from('conversations')
    .update({
      unread_count: 0,
      last_message_preview: preview.slice(0, 240),
      last_message_at: sentMessage.created_at,
      needs_response: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', conversationId)
    .lte('last_message_at', sentMessage.created_at)
    .eq('tenant_id', tenantId);
  return NextResponse.json({ message: sentMessage });
}
