import { database, read } from '../../../lib/backend.ts';
import { runClaimedReply } from './reply.ts';
export const maxDuration = 60;
export async function POST(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get('authorization') !== 'Bearer ' + process.env.CRON_SECRET)
    return new Response(null, { status: 401 });
  const db = database();
  const tick = await db.rpc('review_tick');
  if (tick.error) console.error('Review escalation failed', tick.error.code);
  const job = (await read(db.rpc('claim_reply')))[0];
  if (!job) return Response.json({ processed: 0 });
  const status = await runClaimedReply(db, job);
  return Response.json({ processed: 1, status });
}
export const GET = POST;
