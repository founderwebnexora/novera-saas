import { createClient, type User } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
export function database() {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  if (!url || !key) fail('Service is not configured.', 503);
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export type DB = ReturnType<typeof database>;
class Fault extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function fail(message = 'Access denied.', status = 403): never {
  throw new Fault(message, status);
}
export function requireThat(ok: unknown, message = 'Access denied.', status = 403): asserts ok {
  if (!ok) fail(message, status);
}
export function clean(value: unknown, max = 100) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}
export function phone(value: unknown) {
  const number = clean(value, 32).replace(/[ ()+-]/g, '');
  requireThat(/^\d{7,15}$/.test(number), 'Use a phone number with country code.', 400);
  return number;
}
export function uuid(value: unknown) {
  requireThat(
    typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
    'Invalid record.',
    400,
  );
  return value;
}
export async function read<T>(query: PromiseLike<{ data: T; error: any }>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) {
    if (error.message === 'Access denied') fail();
    if (error.code === 'P0001' && /review|assignment/i.test(error.message))
      fail('Check the current review and assignment before replying.', 409);
    if (error.code === '23505') fail('This record already exists. Ask the owner to review it.', 409);
    if (error.message?.includes('Overlapping booking')) fail('That slot is already taken.', 409);
    if (error.code === 'PGRST205' || error.code === 'PGRST202' || error.code === '42P01')
      fail('Workspace update pending. The database migration must be applied.', 503);
    console.error('Database operation failed', error.code);
    fail('Could not complete the operation. Please retry.', 500);
  }
  return data as NonNullable<T>;
}
export async function quota(db: DB, key: string, ceiling: number, seconds = 3600) {
  const ok = await read(
    db.rpc('check_quota', { k: createHash('sha256').update(key).digest('hex'), ceiling, seconds }),
  );
  requireThat(ok, 'Limit reached. Please try again later.', 429);
}
export async function member(db: DB, user: User, id: string, roles = ['owner', 'admin', 'agent']) {
  const m = await read(
    db
      .from('tenant_memberships')
      .select('id,role,supervisor,tenants!inner(status)')
      .eq('tenant_id', uuid(id))
      .eq('user_id', user.id)
      .eq('active', true)
      .maybeSingle(),
  );
  requireThat(m && roles.includes(m.role) && ['onboarding', 'active'].includes((m.tenants as any).status));
  return m;
}
export async function checkThread(db: DB, workspace: string, memberId: string, id: string) {
  requireThat(
    await read(db.rpc('can_handle', { workspace, member_id: memberId, thread: uuid(id) })),
    'This conversation is not assigned to you.',
  );
}
export async function staff(db: DB, user: User, request: Request) {
  const employee = await read(
    db.from('platform_staff').select('*').eq('user_id', user.id).eq('active', true).maybeSingle(),
  );
  requireThat(
    employee && (!employee.expires_at || Date.parse(employee.expires_at) > Date.now()),
    'This account does not have staff access.',
  );
  // Only inspect authentication level after Supabase has validated this exact token.
  const token = request.headers.get('authorization')!.slice(7);
  const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  const allowSingleFactor = (process.env.HQ_REQUIRE_MFA ?? 'false') === 'false';
  requireThat(
    claims.aal === 'aal2' || (allowSingleFactor && claims.aal === 'aal1'),
    'Verify your authenticator to open HQ.',
    428,
  );
  const roles: string[] = employee.roles;
  return { employee, can: (role: string) => roles.includes('founder') || roles.includes(role) };
}
type Context = { db: DB; user: User; b: Record<string, any>; request: Request };
export function endpoint(handler: (ctx: Context) => Promise<unknown>, isPublic = false) {
  return async (request: Request) => {
    try {
      requireThat(request.headers.get('content-type')?.startsWith('application/json'), 'Expected JSON.', 415);
      const origin = request.headers.get('origin');
      if (origin)
        requireThat(
          new URL(origin).host === new URL(request.url).host || origin === process.env.APP_PUBLIC_URL,
        );
      requireThat(Number(request.headers.get('content-length') || 0) < 64000, 'Request too large.', 413);
      const raw = await request.text();
      requireThat(raw.length < 64000, 'Request too large.', 413);
      const b = JSON.parse(raw);
      requireThat(b && typeof b === 'object' && !Array.isArray(b), 'Invalid request.', 400);
      const db = database();
      let user: User | null = null;
      if (!isPublic || b.lead) {
        const header = request.headers.get('authorization');
        requireThat(header?.startsWith('Bearer '), 'Please sign in.', 401);
        const result = await db.auth.getUser(header!.slice(7));
        user = result.data.user;
        requireThat(user && !result.error, 'Session expired. Please sign in.', 401);
      }
      if (isPublic) {
        const ip =
          request.headers.get('x-real-ip') ||
          request.headers.get('x-forwarded-for')?.split(',')[0] ||
          'local';
        const path = new URL(request.url).pathname;
        if (path === '/api/preview') await quota(db, path + ip, 40, 60);
        else await quota(db, path + ip, 24);
      }
      const result = await handler({ request, db, user: user!, b });
      return Response.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof Fault) return Response.json({ error: e.message }, { status: e.status });
      return Response.json(
        { error: e instanceof SyntaxError ? 'Invalid request.' : 'The service is temporarily unavailable.' },
        { status: e instanceof SyntaxError ? 400 : 503 },
      );
    }
  };
}
