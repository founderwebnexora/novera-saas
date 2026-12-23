import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) return NextResponse.json({ error: 'Server Supabase credentials are not configured.' }, { status: 503 });
  if (!accessToken) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  const requestUrl = new URL(request.url);
  const tenantId = requestUrl.searchParams.get('tenantId');
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user) return NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 });
  const { data: membership } = await admin.from('tenant_memberships').select('role,active')
    .eq('tenant_id', tenantId).eq('user_id', userData.user.id).maybeSingle();
  if (!membership?.active || !['owner', 'admin', 'agent'].includes(membership.role)) {
    return NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 });
  }

  const { data: conversations, error: conversationError } = await admin.from('conversations')
    .select('id,mode,last_message_preview,last_message_at,service_window_expires_at,unread_count,needs_response,contacts(full_name,wa_id,email,tags,ai_summary,profile_photo_url)')
    .eq('tenant_id', tenantId).order('last_message_at', { ascending: false }).limit(50);
  if (conversationError) return NextResponse.json({ error: 'Could not load workspace conversations.' }, { status: 500 });
  const ids = (conversations ?? []).map((conversation) => conversation.id);
  if (!ids.length) return NextResponse.json({ conversations: [], messages: [] });
  const { data: messages, error: messageError } = await admin.from('messages')
    .select('id,conversation_id,body,sender_type,message_type,created_at,delivery_status')
    .eq('tenant_id', tenantId).in('conversation_id', ids).order('created_at', { ascending: false }).limit(300);
  if (messageError) return NextResponse.json({ error: 'Could not load workspace messages.' }, { status: 500 });
  const requestedConversationId = requestUrl.searchParams.get('conversationId');
  let toolActivity: Array<{ id: string; job_type: string; status: string; updated_at: string }> = [];
  if (requestedConversationId && ids.includes(requestedConversationId)) {
    const { data: jobs } = await admin.from('background_jobs')
      .select('id,job_type,status,updated_at,payload').eq('tenant_id', tenantId)
      .order('updated_at', { ascending: false }).limit(100);
    toolActivity = (jobs ?? [])
      .filter((job) => JSON.stringify(job.payload ?? {}).includes(requestedConversationId))
      .slice(0, 8)
      .map(({ id, job_type, status, updated_at }) => ({ id, job_type, status, updated_at }));
  }
  const latestInbound = new Map<string, string>();
  for (const message of messages ?? []) {
    if (message.sender_type === 'customer' && !latestInbound.has(message.conversation_id)) latestInbound.set(message.conversation_id, message.created_at);
  }
  for (const conversation of conversations ?? []) {
    if (conversation.service_window_expires_at || !latestInbound.has(conversation.id)) continue;
    const expiresAt = new Date(new Date(latestInbound.get(conversation.id)!).getTime() + 24 * 60 * 60 * 1000).toISOString();
    if (new Date(expiresAt).getTime() > Date.now()) {
      await admin.from('conversations').update({ service_window_expires_at: expiresAt }).eq('id', conversation.id).eq('tenant_id', tenantId);
      conversation.service_window_expires_at = expiresAt;
    }
  }
  return NextResponse.json({ conversations: conversations ?? [], messages: messages ?? [], toolActivity });
}
