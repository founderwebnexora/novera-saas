import { adminClient, refreshWorkspaceCatalogue } from './catalogue.ts';

export async function refreshCatalogues(db = adminClient()) {
  const result = { checked: 0, synced: 0, failed: 0, partial: 0 };
  const allowed = new Set([process.env.NOVERA_DEMO_TENANT,
    ...(process.env.CATALOGUE_SYNC_TENANTS || '').split(',')].filter(Boolean));
  for (const tenant of allowed) {
    try {
      if (!/^[a-f0-9-]{36}$/i.test(tenant)) throw Error();
      const sync = await refreshWorkspaceCatalogue(db, tenant);
      if (!sync) continue;
      result.checked++;
      result.synced += sync.synced;
      if (sync.partial) result.partial++;
    } catch {
      result.failed++;
    }
  }
  return result;
}

export async function scheduleCatalogues() {
  try {
    console.log('Catalogue refresh', await refreshCatalogues());
  } catch {
    console.error('Catalogue schedule unavailable');
  } finally {
    setTimeout(scheduleCatalogues, 6 * 3600000).unref();
  }
}

if (import.meta.main) {
  const result = await refreshCatalogues();
  console.log(result);
  if (result.failed || result.partial) process.exitCode = 1;
}
