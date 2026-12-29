import { createClient } from '@supabase/supabase-js';
import { decryptTenantToken } from './crypto.ts';

const GRAPH_ORIGIN = 'https://graph.facebook.com';
export const AVAILABILITY = [
  'in stock',
  'out of stock',
  'preorder',
  'available for order',
  'discontinued',
  'pending',
  'mark_as_sold',
  'mark_as_expired',
] as const;
const PRODUCT_FIELDS =
  'id,retailer_id,name,description,product_type,category,price,currency,availability,image_url,images,additional_image_urls,url,inventory';

export type MetaError = { error?: { message?: string; type?: string; code?: number; error_subcode?: number } };
type MetaProduct = {
  id?: string | number;
  retailer_id?: string;
  name?: string;
  description?: string;
  product_type?: string;
  category?: string;
  price?: string | number;
  currency?: string;
  availability?: string;
  image_url?: string;
  images?: string[];
  additional_image_urls?: string[];
  url?: string;
  inventory?: number;
};

export function adminClient() {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error('Server Supabase credentials are not configured.');
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

function graphVersion() {
  return (process.env.META_GRAPH_API_VERSION || 'v25.0').replace(/^\/?/, '').replace(/\/$/, '');
}

export function graphUrl(path: string) {
  return new URL(`/${graphVersion()}/${path.replace(/^\//, '')}`, GRAPH_ORIGIN);
}

export async function graphRequest<T extends object>(
  url: URL,
  token: string,
  method = 'GET',
  body?: URLSearchParams,
) {
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    ...(body ? { body } : {}),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  const data = (await response.json().catch(() => ({}))) as T & MetaError;
  return { response, data };
}

export function safeMetaError(data: MetaError, token: string, status: number) {
  const message = data.error?.message?.replaceAll(token, '[redacted]').slice(0, 500);
  if (data.error?.code === 200 || /permission|catalog_management/i.test(message ?? '')) {
    return 'Meta denied catalog access. Check that this system user can manage the catalog and that the app has catalog_management permission approved for this use.';
  }
  return message || `Meta catalog request failed (HTTP ${status}).`;
}

export function tenantToken(integration: Record<string, unknown> | null) {
  if (!integration?.encrypted_access_token || !integration.token_iv || !integration.token_auth_tag) {
    throw new Error('Connect WhatsApp before linking a Meta catalog.');
  }
  return decryptTenantToken({
    ciphertext: String(integration.encrypted_access_token),
    iv: String(integration.token_iv),
    authTag: String(integration.token_auth_tag),
    keyVersion: Number(integration.token_key_version ?? 1),
  });
}

function parsePrice(raw: string | number | undefined, suppliedCurrency?: string) {
  if (typeof raw === 'number' && Number.isFinite(raw))
    return { amount: raw / 100, currency: suppliedCurrency?.toUpperCase() ?? '' };
  if (typeof raw !== 'string') return { amount: NaN, currency: suppliedCurrency?.toUpperCase() ?? '' };
  const value = raw.trim();
  // Meta can return a locale-formatted major-unit price instead of minor units.
  if (/^₹\s*(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value)
      && (!suppliedCurrency || suppliedCurrency.toUpperCase() === 'INR')) {
    return { amount: Number(value.replace(/[₹,\s]/g, '')), currency: 'INR' };
  }
  if (!value) return { amount: NaN, currency: '' };
  const withCurrency = value.match(
    /^([A-Z]{3})\s*([0-9]+(?:\.[0-9]+)?)$|^([0-9]+(?:\.[0-9]+)?)\s*([A-Z]{3})$/i,
  );
  if (withCurrency) {
    const currency = (withCurrency[1] ?? withCurrency[4] ?? suppliedCurrency ?? '').toUpperCase();
    const amount = Number(withCurrency[2] ?? withCurrency[3]);
    return { amount, currency };
  }
  const amount = Number(value);
  return {
    amount: Number.isFinite(amount) ? (value.includes('.') ? amount : amount / 100) : NaN,
    currency: suppliedCurrency?.toUpperCase() ?? '',
  };
}

function normalizeMetaProduct(item: MetaProduct, tenantId: string, catalogId: string) {
  const retailerId = item.retailer_id?.trim();
  const name = item.name?.trim();
  const imageUrl = item.image_url?.trim() || item.images?.[0]?.trim();
  const price = parsePrice(item.price, item.currency);
  if (
    !retailerId ||
    !name ||
    !imageUrl ||
    !/^[A-Z]{3}$/.test(price.currency) ||
    !Number.isFinite(price.amount)
  )
    return null;
  const availability = AVAILABILITY.includes(item.availability as (typeof AVAILABILITY)[number])
    ? item.availability!
    : 'pending';
  return {
    tenant_id: tenantId,
    meta_catalog_id: catalogId,
    meta_product_id: item.id == null ? null : String(item.id),
    retailer_id: retailerId,
    name,
    description: item.description ?? '',
    category: item.product_type ?? item.category ?? 'Uncategorized',
    currency: price.currency,
    price_amount: price.amount,
    availability,
    image_url: imageUrl,
    product_url: item.url ?? null,
    // Commerce catalogues may report 100 for available single-vehicle listings.
    inventory:
      /^HYD-\d{3}$/.test(retailerId) && item.url === 'https://novera.webnexora.com/vehicles/'+retailerId
        ? (item.inventory===0 || availability!=='in stock' ? 0 : 1)
        : Number.isInteger(item.inventory) && Number(item.inventory) >= 0 ? Number(item.inventory) : null,
    additional_image_urls: Array.isArray(item.additional_image_urls) ? item.additional_image_urls : [],
    last_sync_status: 'synced',
    last_sync_error: null,
    meta_synced_at: new Date().toISOString(),
  };
}

export async function discoverCatalogs(wabaId: string, token: string) {
  if (!wabaId) throw new Error('The saved WhatsApp connection has no Messaging Account ID.');
  const url = graphUrl(`${encodeURIComponent(wabaId)}/product_catalogs`);
  url.searchParams.set('fields', 'id,name');
  const { response, data } = await graphRequest<{ data?: Array<{ id?: string; name?: string }> }>(url, token);
  if (!response.ok) {
    if (data.error?.code === 10 && /SMB business type/i.test(data.error.message ?? '')) {
      throw new Error(
        'Meta does not support automatic catalog discovery for this SMB account. Enter the Catalog ID manually below; Novera will verify access directly.',
      );
    }
    throw new Error(safeMetaError(data, token, response.status));
  }
  return (data.data ?? [])
    .filter((catalog) => catalog.id)
    .map((catalog) => ({
      id: String(catalog.id),
      name: catalog.name?.trim() || `Meta catalog ${catalog.id}`,
    }));
}

async function fetchAllProducts(catalogId: string, token: string) {
  const url = graphUrl(`${encodeURIComponent(catalogId)}/products`);
  url.searchParams.set('fields', PRODUCT_FIELDS);
  url.searchParams.set('limit', '100');
  const products: MetaProduct[] = [];
  const cursors = new Set<string>();
  let complete = true;
  for (let page = 0; page < 20; page += 1) {
    const currentUrl: URL = url;
    const result = await graphRequest<{ data?: MetaProduct[]; paging?: { next?: string; cursors?: { after?: string } } }>(
      currentUrl,
      token,
    );
    const metaPage: { data?: MetaProduct[]; paging?: { next?: string; cursors?: { after?: string } } } & MetaError = result.data;
    if (!result.response.ok) throw new Error(safeMetaError(metaPage, token, result.response.status));
    if (!Array.isArray(metaPage.data)) throw new Error('Missing Meta product list.');
    products.push(...metaPage.data);
    if (!metaPage.paging?.next) break;
    // Meta can upgrade versions in paging links. Reuse only the opaque cursor.
    const after = metaPage.paging.cursors?.after;
    if (!after || cursors.has(after)) throw new Error('Invalid Meta pagination cursor.');
    cursors.add(after);
    url.searchParams.set('after', after);
    if (page === 19) complete = false;
  }
  return { products, complete };
}

export async function refreshWorkspaceCatalogue(db: ReturnType<typeof adminClient>, tenant: string) {
  const { data: row, error } = await db.from('whatsapp_integrations')
    .select('tenant_id,meta_catalog_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version,tenants!inner(status)')
    .eq('tenant_id', tenant)
    .in('tenants.status', ['active', 'onboarding'])
    .eq('health_status', 'healthy')
    .maybeSingle();
  if (error) throw error;
  if (!row?.meta_catalog_id) return null;
  if (row.tenant_id !== tenant || !/^\d+$/.test(row.meta_catalog_id)) throw Error();
  return syncCatalog(db, tenant, row.meta_catalog_id, tenantToken(row), false);
}

export async function syncCatalog(
  admin: ReturnType<typeof adminClient>,
  tenantId: string,
  catalogId: string,
  token: string,
  reconcile = true,
) {
  const { products, complete } = await fetchAllProducts(catalogId, token);
  const byRetailerId = new Map<string, NonNullable<ReturnType<typeof normalizeMetaProduct>>>();
  for (const item of products) {
    const normalized = normalizeMetaProduct(item, tenantId, catalogId);
    if (normalized) byRetailerId.set(normalized.retailer_id, normalized);
  }
  const normalized = [...byRetailerId.values()];
  if (products.length > 0 && normalized.length === 0)
    throw new Error(
      'Meta returned products, but none had the required name, retailer ID, image, price, and currency fields.',
    );
  if (normalized.length) {
    const { error } = await admin
      .from('meta_catalog_cache')
      .upsert(normalized, { onConflict: 'tenant_id,meta_catalog_id,retailer_id' });
    if (error)
      throw new Error('Meta products were fetched, but Novera could not update the workspace catalog cache.');
  }
  let removed = 0;
  if (reconcile && complete && normalized.length === products.length) {
    const { data: existing, error } = await admin
      .from('meta_catalog_cache')
      .select('retailer_id')
      .eq('tenant_id', tenantId)
      .eq('meta_catalog_id', catalogId);
    if (error) throw new Error('Products synced, but Novera could not reconcile removed Meta items.');
    const active = new Set(normalized.map((product) => product.retailer_id));
    const stale = (existing ?? []).map((row) => row.retailer_id).filter((id) => !active.has(id));
    for (let start = 0; start < stale.length; start += 200) {
      const batch = stale.slice(start, start + 200);
      if (!batch.length) continue;
      const { error: deleteError } = await admin
        .from('meta_catalog_cache')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('meta_catalog_id', catalogId)
        .in('retailer_id', batch);
      if (deleteError)
        throw new Error('Products synced, but Novera could not remove deleted Meta items from the cache.');
      removed += batch.length;
    }
  }
  return {
    synced: normalized.length,
    skipped: products.length - normalized.length,
    removed,
    partial: !complete || normalized.length !== products.length,
  };
}
