import { adminClient, refreshWorkspaceCatalogue } from '../../../../../server/catalogue.ts';

export const maxDuration = 60;

export async function POST(request: Request) {
  const ticket = /^Bearer ([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i
    .exec(request.headers.get('authorization') || '')?.[1];
  if (!ticket) return new Response(null, { status: 401 });
  try {
    const db = adminClient();
    const { data: tenant, error } = await db.rpc('claim_catalogue_refresh', { ticket });
    if (error) throw error;
    if (!tenant) return new Response(null, { status: 401 });
    const result = await refreshWorkspaceCatalogue(db, tenant);
    if (!result || result.partial) return new Response(null, { status: 409 });
    return Response.json({ synced: result.synced });
  } catch {
    return new Response(null, { status: 503 });
  }
}
