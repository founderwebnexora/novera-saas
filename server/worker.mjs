import { scheduleCatalogues } from './catalogue-worker.mjs';
import { setTimeout as sleep } from 'node:timers/promises';
const origin = new URL(process.env.WORKER_ORIGIN || 'http://127.0.0.1:3000');
if (
  origin.protocol !== 'https:' &&
  !(origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname))
)
  throw Error('Worker requires HTTPS or loopback.');
const key = process.env.CRON_SECRET;
if (!key) throw Error('Set CRON_SECRET on the worker and the Next.js server.');
if (process.env.LOCAL_CATALOGUE_SCHEDULE === 'true') void scheduleCatalogues();
let running = true;
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    running = false;
  });
let failures = 0;
while (running) {
  try {
    const response = await fetch(new URL('/api/worker', origin), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key },
      redirect: 'error',
      signal: AbortSignal.timeout(65000),
    });
    if (response.status === 401) {
      console.error('Worker credentials rejected.');
      process.exitCode = 1;
      break;
    }
    if (!response.ok) throw Error();
    const { processed, status } = await response.json();
    if (status === 'failed') console.error('A job requires review in HQ.');
    failures = 0;
    if (!processed) await sleep(2000);
  } catch {
    failures++;
    if (failures === 1) console.error('Worker unavailable. Retrying with backoff.');
    await sleep(Math.min(60000, 2000 * 2 ** failures));
  }
}
