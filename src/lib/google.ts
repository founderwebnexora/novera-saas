import { read, requireThat, type DB } from './backend';
import { decryptTenantToken } from '../../server/crypto.ts';
export const base = 'https://www.googleapis.com/calendar/v3/';
export const oauth = () => ({
  client_id: process.env.GOOGLE_CLIENT_ID || '',
  client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
});
export async function token(params: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ ...oauth(), ...params }),
    signal: AbortSignal.timeout(10000),
  });
  requireThat(r.ok, 'Reconnect Google Calendar in Settings.', 409);
  return r.json();
}
export async function google(db: DB, t: string) {
  const link = await read(db.from('google_links').select('*').eq('tenant_id', t).maybeSingle());
  if (!link) return null;
  const { access_token } = await token({
    grant_type: 'refresh_token',
    refresh_token: decryptTenantToken(link.secret),
  });
  const call = async (path: string, method = 'GET', body?: object) => {
    const r = await fetch(base + path, {
      method,
      headers: { Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
    if (method === 'DELETE' && [204, 410, 404].includes(r.status)) return {};
    requireThat(r.ok, 'Google Calendar did not accept this update. Check access or reconnect.', 409);
    return r.json();
  };
  return { call, calendar: link.calendar_id as string | null };
}
export async function checkFree(
  client: NonNullable<Awaited<ReturnType<typeof google>>>,
  start: string,
  end: string,
  ignore?: string,
) {
  const id = client.calendar!;
  const result = await client.call(
    'calendars/' +
      encodeURIComponent(id) +
      '/events?' +
      new URLSearchParams({
        singleEvents: 'true',
        timeMin: start,
        timeMax: end,
        fields: 'nextPageToken,items(id,status,transparency)',
      }),
  );
  requireThat(
    !result.nextPageToken &&
      !result.items?.some(
        (x: any) => x.id !== ignore && x.status !== 'cancelled' && x.transparency !== 'transparent',
      ),
    'That time is busy in Google Calendar.',
    409,
  );
}
export async function syncBooking(
  db: DB,
  t: string,
  id: string,
  client: NonNullable<Awaited<ReturnType<typeof google>>>,
) {
  const booking = await read(db.from('bookings').select('*').eq('tenant_id', t).eq('id', id).single());
  const calendar = booking.remote_calendar || client.calendar;
  requireThat(calendar, 'Select a calendar.', 409);
  const path = 'calendars/' + encodeURIComponent(calendar) + '/events';
  const key = booking.google_event_id || 'nv' + id.replaceAll('-', '');
  const event = {
    summary: 'Novera appointment',
    start: { dateTime: booking.starts_at },
    end: { dateTime: booking.ends_at },
  };
  await read(
    db
      .from('bookings')
      .update({ remote_calendar: calendar, sync_state: 'pending' })
      .eq('tenant_id', t)
      .eq('id', id),
  );
  try {
    if (booking.status === 'cancelled') await client.call(path + '/' + encodeURIComponent(key), 'DELETE');
    else if (booking.google_event_id) await client.call(path + '/' + encodeURIComponent(key), 'PATCH', event);
    else await client.call(path, 'POST', { ...event, id: key });
    await read(
      db
        .from('bookings')
        .update({ google_event_id: key, sync_state: 'synced' })
        .eq('tenant_id', t)
        .eq('id', id),
    );
  } catch {
    await read(db.from('bookings').update({ sync_state: 'failed' }).eq('tenant_id', t).eq('id', id));
    return false;
  }
  return true;
}
