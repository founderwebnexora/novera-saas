import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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

  let input: { tenantId?: string; conversationId?: string; content?: string };
  try {
    input = (await request.json()) as typeof input;
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const tenantId = input.tenantId?.trim();
  const conversationId = input.conversationId?.trim();
  const content = input.content?.trim();
  if (!tenantId || !conversationId || !content || content.length > 2000) {
    return NextResponse.json({ error: 'Enter a note of 1 to 2000 characters.' }, { status: 400 });
  }

  const { data: membership } = await admin
    .from('tenant_memberships')
    .select('id,role,active,tenants!inner(status)')
    .in('tenants.status', ['active', 'onboarding'])
    .eq('tenant_id', tenantId)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (!membership?.active || !['owner', 'admin', 'agent'].includes(membership.role)) {
    return NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 });
  }
  if (
    !(
      await admin.rpc('can_handle', { workspace: tenantId, member_id: membership.id, thread: conversationId })
    ).data
  )
    return NextResponse.json({ error: 'Conversation access changed.' }, { status: 403 });
  const { data: conversation } = await admin
    .from('conversations')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('id', conversationId)
    .maybeSingle();
  if (!conversation)
    return NextResponse.json({ error: 'Conversation not found in this workspace.' }, { status: 404 });

  const { data: note, error } = await admin
    .from('internal_notes')
    .insert({
      tenant_id: tenantId,
      conversation_id: conversationId,
      author_member_id: membership.id,
      content,
    })
    .select('id,content,created_at')
    .single();
  if (error || !note) return NextResponse.json({ error: 'Could not save the staff note.' }, { status: 500 });
  return NextResponse.json({ note });
}
