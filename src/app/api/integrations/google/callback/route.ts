import { cookies } from 'next/headers';
import { database, read, requireThat, uuid } from '../../../../../lib/backend';
import { token } from '../../../../../lib/google';
import { encryptTenantToken } from '../../../../../../server/crypto.ts';
export async function GET(req: Request) {
  const url = new URL(req.url);
  const done = new URL('/app/settings', url);
  try {
    const db = database();
    const jar = await cookies();
    requireThat(jar.get('nv-google')?.value === uuid(url.searchParams.get('state')));
    jar.delete({ name: 'nv-google', path: '/api/integrations/google' });
    const attempt = await read(
      db
        .from('oauth_requests')
        .delete()
        .eq('id', uuid(url.searchParams.get('state')))
        .gt('expires_at', new Date().toISOString())
        .select()
        .single(),
    );
    await read(
      db
        .from('tenant_memberships')
        .select('role')
        .eq('user_id', attempt.owner_id)
        .eq('tenant_id', attempt.tenant_id)
        .eq('active', true)
        .in('role', ['owner', 'admin'])
        .single(),
    );
    const data = await token({
      grant_type: 'authorization_code',
      code: url.searchParams.get('code') || '',
      redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
    });
    requireThat(data.refresh_token);
    await read(
      db
        .from('google_links')
        .upsert({
          tenant_id: attempt.tenant_id,
          secret: encryptTenantToken(data.refresh_token),
          calendar_id: null,
          updated_at: new Date(),
        }),
    );
    done.searchParams.set('workspace', attempt.tenant_id);
  } catch {
    done.searchParams.set('calendar', 'failed');
  }
  return Response.redirect(done, 303);
}
