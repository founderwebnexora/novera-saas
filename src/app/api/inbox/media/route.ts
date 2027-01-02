import { database } from '../../../../lib/backend.ts';
import { tenantToken, graphUrl } from '../../../../../server/catalogue.ts';

export async function GET(request: Request) {
  const key = request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!key) return new Response(null, { status: 401 });
  const q = new URL(request.url).searchParams;
  const tenant = q.get('tenantId'),
    id = q.get('id');
  const denied = () => new Response(null, { status: 404 });
  if (!tenant || !id) return denied();
  try {
    const db = database();
    const {
      data: { user },
    } = await db.auth.getUser(key);
    if (!user) return denied();
    const { data: m } = await db
      .from('tenant_memberships')
      .select('id,tenants!inner(status)')
      .eq('tenant_id', tenant)
      .eq('user_id', user.id)
      .eq('active', true)
      .in('role', ['owner', 'admin', 'agent'])
      .in('tenants.status', ['active', 'onboarding'])
      .maybeSingle();
    if (!m) return denied();
    const { data: message } = await db
      .from('messages')
      .select('metadata,conversation_id')
      .eq('tenant_id', tenant)
      .eq('id', id)
      .maybeSingle();
    if (
      !message ||
      !(await db.rpc('can_handle', { workspace: tenant, member_id: m.id, thread: message.conversation_id }))
        .data
    )
      return denied();
    const media = message?.metadata?.media_id;
    if (!media || !/^\d{1,32}$/.test(media)) return denied();
    const { data: r } = await db
      .from('whatsapp_integrations')
      .select('phone_number_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version')
      .eq('tenant_id', tenant)
      .eq('health_status', 'healthy')
      .single();
    if (!r) return denied();
    const init = {
      headers: { Authorization: 'Bearer ' + tenantToken(r) },
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    } as const;
    const url = graphUrl(media);
    url.searchParams.set('phone_number_id', r.phone_number_id);
    const info = await fetch(url, init);
    if (!info.ok) return denied();
    const f = await info.json();
    const remote = new URL(f.url);
    if (
      remote.origin !== 'https://lookaside.fbsbx.com' ||
      remote.username ||
      remote.password ||
      String(f.id) !== media ||
      !(Number(f.file_size) > 0 && Number(f.file_size) <= 25 * 1024 * 1024)
    )
      return denied();
    const mime = String(f.mime_type).split(';')[0];
    if (
      !/^(image\/(jpeg|png|webp)|audio\/(ogg|mpeg|mp4|aac|amr)|video\/(mp4|3gpp)|application\/pdf)$/.test(
        mime,
      )
    )
      return denied();
    const blob = await fetch(remote, init);
    if (!blob.ok || !blob.body) return denied();
    return new Response(blob.body, {
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': mime === 'application/pdf' ? 'attachment' : 'inline',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return denied();
  }
}
