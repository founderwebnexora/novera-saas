import { cookies } from 'next/headers';
import { endpoint, read, member, requireThat } from '../../../../lib/backend';
import { oauth, google } from '../../../../lib/google';
export const POST = endpoint(async ({ db, b, user }) => {
  const t = b.tenantId;
  await member(db, user, t, ['owner', 'admin']);
  const cfg = oauth(),
    uri = process.env.GOOGLE_REDIRECT_URI;
  requireThat(
    cfg.client_id && cfg.client_secret && uri,
    'Google Calendar is unavailable. Use Novera Calendar for now.',
    503,
  );
  if (b.action === 'connect') {
    const state = await read(
      db.from('oauth_requests').insert({ tenant_id: t, owner_id: user.id }).select('id').single(),
    );
    const jar = await cookies();
    jar.set('nv-google', state.id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: uri.startsWith('https:'),
      maxAge: 600,
      path: '/api/integrations/google',
    });
    return {
      url:
        'https://accounts.google.com/o/oauth2/v2/auth?' +
        new URLSearchParams({
          client_id: cfg.client_id,
          redirect_uri: uri,
          response_type: 'code',
          scope:
            'https://www.googleapis.com/auth/calendar.calendarlist.readonly https://www.googleapis.com/auth/calendar.events',
          state: state.id,
          prompt: 'consent',
          access_type: 'offline',
        }),
    };
  }
  if (b.action === 'disconnect') {
    await read(db.from('google_links').delete().eq('tenant_id', t));
    return { connected: false };
  }
  const client = await google(db, t);
  if (!client) return { connected: false };
  const calendars = (await client.call('users/me/calendarList?minAccessRole=writer')).items.map((x: any) => ({
    name: x.summary,
    id: x.id,
  }));
  if (b.action === 'select') {
    requireThat(calendars.some((c: any) => c.id === b.calendar));
    await read(db.from('google_links').update({ calendar_id: b.calendar }).eq('tenant_id', t));
    client.calendar = b.calendar;
  }
  return { connected: true, calendars, selected: client.calendar };
});
