import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey)
    return NextResponse.json({ error: 'Server Supabase credentials are not configured.' }, { status: 503 });
  if (!accessToken) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });

  const tenantId = new URL(request.url).searchParams.get('tenantId');
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });

  const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user)
    return NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 });

  const { data: membership, error: membershipError } = await admin
    .from('tenant_memberships')
    .select('role,active,tenants!inner(status)')
    .in('tenants.status', ['active', 'onboarding'])
    .eq('tenant_id', tenantId)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (membershipError || !membership?.active || !['owner', 'admin', 'agent'].includes(membership.role)) {
    return NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 });
  }

  const { data: integration, error } = await admin
    .from('whatsapp_integrations')
    .select('walkthrough_completed,webhook_subscribed,health_status,last_health_check_at')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not read WhatsApp setup status.' }, { status: 500 });
  if (!integration)
    return NextResponse.json({
      configured: false,
      onboardingComplete: false,
      webhookVerified: false,
      canManage: ['owner', 'admin'].includes(membership.role),
    });

  // Keep first-time onboarding completion separate from current connection health.
  // Older confirmed workspaces are backfilled from the previously persisted flag.
  const onboardingComplete =
    integration.walkthrough_completed === true || integration.webhook_subscribed === true;
  if (onboardingComplete && !integration.walkthrough_completed) {
    await admin
      .from('whatsapp_integrations')
      .update({ walkthrough_completed: true })
      .eq('tenant_id', tenantId);
  }

  return NextResponse.json({
    configured: true,
    onboardingComplete,
    webhookVerified: integration.webhook_subscribed === true,
    healthStatus: integration.health_status,
    lastHealthCheckAt: integration.last_health_check_at,
    canManage: ['owner', 'admin'].includes(membership.role),
  });
}
