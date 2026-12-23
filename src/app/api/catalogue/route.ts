import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { decryptTenantToken } from '../../../../server/crypto.ts';

export const runtime = 'nodejs';

const GRAPH_ORIGIN = 'https://graph.facebook.com';
const AVAILABILITY = ['in stock', 'out of stock', 'preorder', 'available for order', 'discontinued', 'pending', 'mark_as_sold', 'mark_as_expired'] as const;
const PRODUCT_FIELDS = 'id,retailer_id,name,description,product_type,category,price,currency,availability,image_url,images,additional_image_urls,url,inventory';

type MetaError = { error?: { message?: string; type?: string; code?: number; error_subcode?: number } };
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

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error('Server Supabase credentials are not configured.');
  return createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function authorize(request: Request, tenantId: string, manage: boolean) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!accessToken) return { error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) } as const;
  const admin = adminClient();
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user) return { error: NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 }) } as const;
  const { data: membership } = await admin.from('tenant_memberships').select('role,active')
    .eq('tenant_id', tenantId).eq('user_id', userData.user.id).maybeSingle();
  const permitted = manage ? ['owner', 'admin'].includes(membership?.role) : ['owner', 'admin', 'agent'].includes(membership?.role);
  if (!membership?.active || !permitted) return { error: NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 }) } as const;
  const { data: integration, error: integrationError } = await admin.from('whatsapp_integrations')
    .select('waba_id,meta_catalog_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version')
    .eq('tenant_id', tenantId).maybeSingle();
  if (integrationError) return { error: NextResponse.json({ error: 'Could not read the workspace Meta connection.' }, { status: 500 }) } as const;
  return { admin, tenantId, role: membership.role, integration } as const;
}

function graphVersion() {
  return (process.env.META_GRAPH_API_VERSION || 'v25.0').replace(/^\/?/, '').replace(/\/$/, '');
}

function graphUrl(path: string) {
  return new URL(`/${graphVersion()}/${path.replace(/^\//, '')}`, GRAPH_ORIGIN);
}

async function graphRequest<T extends object>(url: URL, token: string, method = 'GET', body?: URLSearchParams) {
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    ...(body ? { body } : {}),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({})) as T & MetaError;
  return { response, data };
}

function safeMetaError(data: MetaError, token: string, status: number) {
  const message = data.error?.message?.replaceAll(token, '[redacted]').slice(0, 500);
  if (data.error?.code === 200 || /permission|catalog_management/i.test(message ?? '')) {
    return 'Meta denied catalog access. Check that this system user can manage the catalog and that the app has catalog_management permission approved for this use.';
  }
  return message || `Meta catalog request failed (HTTP ${status}).`;
}

function tenantToken(integration: Record<string, unknown> | null) {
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
  if (typeof raw === 'number' && Number.isFinite(raw)) return { amount: raw / 100, currency: suppliedCurrency?.toUpperCase() ?? '' };
  if (typeof raw !== 'string') return { amount: NaN, currency: suppliedCurrency?.toUpperCase() ?? '' };
  const value = raw.trim();
  const withCurrency = value.match(/^([A-Z]{3})\s*([0-9]+(?:\.[0-9]+)?)$|^([0-9]+(?:\.[0-9]+)?)\s*([A-Z]{3})$/i);
  if (withCurrency) {
    const currency = (withCurrency[1] ?? withCurrency[4] ?? suppliedCurrency ?? '').toUpperCase();
    const amount = Number(withCurrency[2] ?? withCurrency[3]);
    return { amount, currency };
  }
  const amount = Number(value);
  return { amount: Number.isFinite(amount) ? (value.includes('.') ? amount : amount / 100) : NaN, currency: suppliedCurrency?.toUpperCase() ?? '' };
}

function normalizeMetaProduct(item: MetaProduct, tenantId: string, catalogId: string) {
  const retailerId = item.retailer_id?.trim();
  const name = item.name?.trim();
  const imageUrl = item.image_url?.trim() || item.images?.[0]?.trim();
  const price = parsePrice(item.price, item.currency);
  if (!retailerId || !name || !imageUrl || !/^[A-Z]{3}$/.test(price.currency) || !Number.isFinite(price.amount)) return null;
  const availability = AVAILABILITY.includes(item.availability as typeof AVAILABILITY[number]) ? item.availability! : 'pending';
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
    inventory: Number.isInteger(item.inventory) && Number(item.inventory) >= 0 ? Number(item.inventory) : null,
    additional_image_urls: Array.isArray(item.additional_image_urls) ? item.additional_image_urls : [],
    last_sync_status: 'synced',
    last_sync_error: null,
    meta_synced_at: new Date().toISOString(),
  };
}

async function discoverCatalogs(wabaId: string, token: string) {
  if (!wabaId) throw new Error('The saved WhatsApp connection has no Messaging Account ID.');
  const url = graphUrl(`${encodeURIComponent(wabaId)}/product_catalogs`);
  url.searchParams.set('fields', 'id,name');
  const { response, data } = await graphRequest<{ data?: Array<{ id?: string; name?: string }> }>(url, token);
  if (!response.ok) {
    if (data.error?.code === 10 && /SMB business type/i.test(data.error.message ?? '')) {
      throw new Error('Meta does not support automatic catalog discovery for this SMB account. Enter the Catalog ID manually below; Novera will verify access directly.');
    }
    throw new Error(safeMetaError(data, token, response.status));
  }
  return (data.data ?? []).filter((catalog) => catalog.id).map((catalog) => ({ id: String(catalog.id), name: catalog.name?.trim() || `Meta catalog ${catalog.id}` }));
}

async function fetchAllProducts(catalogId: string, token: string) {
  let url: URL | null = graphUrl(`${encodeURIComponent(catalogId)}/products`);
  url.searchParams.set('fields', PRODUCT_FIELDS);
  url.searchParams.set('limit', '100');
  const products: MetaProduct[] = [];
  let complete = true;
  for (let page = 0; url && page < 20; page += 1) {
    const currentUrl: URL = url;
    const result = await graphRequest<{ data?: MetaProduct[]; paging?: { next?: string } }>(currentUrl, token);
    const metaPage: { data?: MetaProduct[]; paging?: { next?: string } } & MetaError = result.data;
    if (!result.response.ok) throw new Error(safeMetaError(metaPage, token, result.response.status));
    products.push(...(metaPage.data ?? []));
    const next: string | undefined = metaPage.paging?.next;
    if (!next) { url = null; break; }
    const nextUrl: URL = new URL(next);
    const allowedPath = `/${graphVersion()}/${encodeURIComponent(catalogId)}/products`;
    if (nextUrl.origin !== GRAPH_ORIGIN || !nextUrl.pathname.startsWith(allowedPath)) throw new Error('Meta returned an unexpected catalog paging URL.');
    nextUrl.searchParams.delete('access_token');
    url = nextUrl;
    if (page === 19) complete = false;
  }
  return { products, complete };
}

async function syncCatalog(admin: ReturnType<typeof adminClient>, tenantId: string, catalogId: string, token: string) {
  const { products, complete } = await fetchAllProducts(catalogId, token);
  const byRetailerId = new Map<string, NonNullable<ReturnType<typeof normalizeMetaProduct>>>();
  for (const item of products) {
    const normalized = normalizeMetaProduct(item, tenantId, catalogId);
    if (normalized) byRetailerId.set(normalized.retailer_id, normalized);
  }
  const normalized = [...byRetailerId.values()];
  if (products.length > 0 && normalized.length === 0) throw new Error('Meta returned products, but none had the required name, retailer ID, image, price, and currency fields.');
  if (normalized.length) {
    const { error } = await admin.from('meta_catalog_cache').upsert(normalized, { onConflict: 'tenant_id,meta_catalog_id,retailer_id' });
    if (error) throw new Error('Meta products were fetched, but Novera could not update the workspace catalog cache.');
  }
  let removed = 0;
  if (complete) {
    const { data: existing, error } = await admin.from('meta_catalog_cache').select('retailer_id')
      .eq('tenant_id', tenantId).eq('meta_catalog_id', catalogId);
    if (error) throw new Error('Products synced, but Novera could not reconcile removed Meta items.');
    const active = new Set(normalized.map((product) => product.retailer_id));
    const stale = (existing ?? []).map((row) => row.retailer_id).filter((id) => !active.has(id));
    for (let start = 0; start < stale.length; start += 200) {
      const batch = stale.slice(start, start + 200);
      if (!batch.length) continue;
      const { error: deleteError } = await admin.from('meta_catalog_cache').delete()
        .eq('tenant_id', tenantId).eq('meta_catalog_id', catalogId).in('retailer_id', batch);
      if (deleteError) throw new Error('Products synced, but Novera could not remove deleted Meta items from the cache.');
      removed += batch.length;
    }
  }
  return { synced: normalized.length, skipped: products.length - normalized.length, removed, partial: !complete };
}

async function productInput(input: Record<string, unknown>) {
  const product = input.product as Record<string, unknown> | undefined;
  if (!product) throw new Error('Product details are required.');
  const retailerId = String(product.retailerId ?? '').trim();
  const name = String(product.name ?? '').trim();
  const description = String(product.description ?? '').trim();
  const category = String(product.category ?? 'Uncategorized').trim();
  const currency = String(product.currency ?? '').trim().toUpperCase();
  const amount = Number(product.priceAmount);
  const availability = String(product.availability ?? 'in stock');
  const imageUrl = String(product.imageUrl ?? '').trim();
  const productUrl = String(product.productUrl ?? '').trim();
  const inventory = product.inventory == null || product.inventory === '' ? null : Number(product.inventory);
  const images = Array.isArray(product.additionalImageUrls) ? product.additionalImageUrls.map(String).filter((url) => /^https:\/\//i.test(url)) : [];
  if (!retailerId || retailerId.length > 100 || !name || name.length > 200) throw new Error('Enter a product name and a unique retailer/SKU ID (up to 100 characters).');
  if (description.length > 5000 || category.length > 750) throw new Error('Description or category is too long for Meta.');
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isFinite(amount) || amount < 0 || amount > 999999999) throw new Error('Enter a valid non-negative price and 3-letter currency code.');
  if (!AVAILABILITY.includes(availability as typeof AVAILABILITY[number])) throw new Error('Choose a supported Meta product availability.');
  if (!/^https:\/\//i.test(imageUrl)) throw new Error('Meta needs a publicly reachable HTTPS image URL.');
  if (productUrl && !/^https:\/\//i.test(productUrl)) throw new Error('Product link must use HTTPS.');
  if (inventory !== null && (!Number.isInteger(inventory) || inventory < 0)) throw new Error('Inventory must be a non-negative whole number.');
  return { retailerId, name, description, category: category || 'Uncategorized', currency, amount, availability, imageUrl, productUrl: productUrl || null, inventory, images };
}

async function saveProductToMeta(admin: ReturnType<typeof adminClient>, tenantId: string, catalogId: string, token: string, productInputValue: Record<string, unknown>) {
  const product = await productInput({ product: productInputValue });
  const { data: existing, error: lookupError } = await admin.from('meta_catalog_cache')
    .select('meta_product_id').eq('tenant_id', tenantId).eq('meta_catalog_id', catalogId).eq('retailer_id', product.retailerId).maybeSingle();
  if (lookupError) throw new Error('Could not check the current Meta product record.');
  const form = new URLSearchParams({
    retailer_id: product.retailerId,
    name: product.name,
    description: product.description,
    product_type: product.category,
    availability: product.availability,
    price: String(Math.round(product.amount * 100)),
    currency: product.currency,
    image_url: product.imageUrl,
    allow_upsert: 'true',
  });
  if (product.productUrl) form.set('url', product.productUrl);
  if (product.inventory !== null) form.set('inventory', String(product.inventory));
  if (product.images.length) form.set('additional_image_urls', JSON.stringify(product.images));
  const metaPath = existing?.meta_product_id ? String(existing.meta_product_id) : `${encodeURIComponent(catalogId)}/products`;
  const { response, data } = await graphRequest<{ id?: string; success?: boolean } & MetaError>(graphUrl(metaPath), token, 'POST', form);
  if (!response.ok || (!data.id && data.success !== true)) throw new Error(safeMetaError(data, token, response.status));
  const row = {
    tenant_id: tenantId,
    meta_catalog_id: catalogId,
    meta_product_id: data.id ?? existing?.meta_product_id ?? null,
    retailer_id: product.retailerId,
    name: product.name,
    description: product.description,
    category: product.category,
    currency: product.currency,
    price_amount: product.amount,
    availability: product.availability,
    image_url: product.imageUrl,
    product_url: product.productUrl,
    inventory: product.inventory,
    additional_image_urls: product.images,
    last_sync_status: 'synced',
    last_sync_error: null,
    meta_synced_at: new Date().toISOString(),
  };
  const { error } = await admin.from('meta_catalog_cache').upsert(row, { onConflict: 'tenant_id,meta_catalog_id,retailer_id' });
  if (error) throw new Error('Meta accepted the product, but Novera could not update its mirror. Run Sync from Meta to reconcile.');
  return product.retailerId;
}

export async function GET(request: Request) {
  const tenantId = new URL(request.url).searchParams.get('tenantId')?.trim();
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });
  try {
    const context = await authorize(request, tenantId, false);
    if ('error' in context) return context.error;
    return NextResponse.json({ configured: Boolean(context.integration), catalogId: context.integration?.meta_catalog_id ?? null, canManage: ['owner', 'admin'].includes(context.role) });
  } catch {
    return NextResponse.json({ error: 'Server catalog configuration is unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let input: Record<string, unknown>;
  try { input = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 }); }
  const tenantId = String(input.tenantId ?? '').trim();
  const action = String(input.action ?? '');
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });
  try {
    const context = await authorize(request, tenantId, true);
    if ('error' in context) return context.error;
    if (!context.integration) return NextResponse.json({ error: 'Connect WhatsApp before linking a Meta catalog.' }, { status: 409 });
    const token = tenantToken(context.integration as unknown as Record<string, unknown>);
    const { admin, integration } = context;

    if (action === 'discover_catalogs') {
      const catalogs = await discoverCatalogs(String(integration.waba_id), token);
      return NextResponse.json({ catalogs });
    }

    if (action === 'select_catalog') {
      const catalogId = String(input.catalogId ?? '').trim();
      if (!/^\d{5,30}$/.test(catalogId)) return NextResponse.json({ error: 'Enter a valid Meta catalog ID.' }, { status: 400 });
      const { response, data } = await graphRequest<{ id?: string; name?: string } & MetaError>(graphUrl(`${encodeURIComponent(catalogId)}?fields=id,name`), token);
      if (!response.ok || String(data.id ?? '') !== catalogId) return NextResponse.json({ error: safeMetaError(data, token, response.status) }, { status: 422 });
      const { error } = await admin.from('whatsapp_integrations').update({ meta_catalog_id: catalogId }).eq('tenant_id', tenantId);
      if (error) return NextResponse.json({ error: 'Meta confirmed this catalog, but Novera could not save its connection.' }, { status: 500 });
      return NextResponse.json({ catalogId, catalogName: data.name ?? null });
    }

    const savedCatalogId = String(integration.meta_catalog_id ?? '').trim();

    if (action === 'sync') {
      let catalogId = savedCatalogId;
      if (!catalogId) {
        const catalogs = await discoverCatalogs(String(integration.waba_id), token);
        if (catalogs.length === 0) return NextResponse.json({ error: 'No catalog is linked to this Messaging Account. Connect one in Meta Commerce Manager, then choose Find catalog again.', catalogRequired: true }, { status: 409 });
        if (catalogs.length > 1) return NextResponse.json({ error: 'Choose which connected Meta catalog to sync.', catalogs, catalogRequired: true }, { status: 409 });
        catalogId = catalogs[0].id;
        const { error } = await admin.from('whatsapp_integrations').update({ meta_catalog_id: catalogId }).eq('tenant_id', tenantId);
        if (error) return NextResponse.json({ error: 'Catalog found in Meta, but Novera could not save the catalog connection.' }, { status: 500 });
      }
      const result = await syncCatalog(admin, tenantId, catalogId, token);
      return NextResponse.json({ catalogId, ...result });
    }

    if (action === 'save_product') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      if (!catalogId) return NextResponse.json({ error: 'Find and connect a Meta catalog before saving products.' }, { status: 409 });
      try {
        const retailerId = await saveProductToMeta(admin, tenantId, catalogId, token, input.product as Record<string, unknown>);
        return NextResponse.json({ saved: true, retailerId });
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : 'Could not save the Meta product.';
        return NextResponse.json({ error: message }, { status: /Meta|catalog|product record/i.test(message) ? 502 : 400 });
      }
    }

    if (action === 'bulk_import') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      const products = input.products;
      if (!catalogId) return NextResponse.json({ error: 'Find and connect a Meta catalog before importing products.' }, { status: 409 });
      if (!Array.isArray(products) || products.length < 1 || products.length > 100) return NextResponse.json({ error: 'Import between 1 and 100 products per file.' }, { status: 400 });
      const results: Array<{ row: number; retailerId?: string; error?: string }> = [];
      for (let index = 0; index < products.length; index += 1) {
        try {
          if (!products[index] || typeof products[index] !== 'object' || Array.isArray(products[index])) throw new Error('Product row must be an object.');
          const retailerId = await saveProductToMeta(admin, tenantId, catalogId, token, products[index] as Record<string, unknown>);
          results.push({ row: index + 2, retailerId });
        } catch (rowError) {
          results.push({ row: index + 2, error: rowError instanceof Error ? rowError.message.slice(0, 300) : 'Product import failed.' });
        }
      }
      return NextResponse.json({ imported: results.filter((result) => !result.error).length, failed: results.filter((result) => result.error).length, results });
    }

    if (action === 'delete_product') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      const retailerId = String(input.retailerId ?? '').trim();
      if (!catalogId || !retailerId) return NextResponse.json({ error: 'Catalog and retailer IDs are required.' }, { status: 400 });
      const { data: existing, error: lookupError } = await admin.from('meta_catalog_cache').select('id,meta_product_id')
        .eq('tenant_id', tenantId).eq('meta_catalog_id', catalogId).eq('retailer_id', retailerId).maybeSingle();
      if (lookupError || !existing) return NextResponse.json({ error: 'Product not found in this workspace catalog. Sync from Meta first.' }, { status: 404 });
      if (!existing.meta_product_id) return NextResponse.json({ error: 'This item has no Meta product ID yet. Sync from Meta before deleting it.' }, { status: 409 });
      const { response, data } = await graphRequest<{ success?: boolean } & MetaError>(graphUrl(String(existing.meta_product_id)), token, 'DELETE');
      if (!response.ok || data.success !== true) return NextResponse.json({ error: safeMetaError(data, token, response.status) }, { status: 502 });
      const { error } = await admin.from('meta_catalog_cache').delete().eq('tenant_id', tenantId).eq('id', existing.id);
      if (error) return NextResponse.json({ error: 'Meta deleted the product, but Novera could not update its mirror. Run Sync from Meta to reconcile.' }, { status: 502 });
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Unsupported catalog action.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Catalog request failed.' }, { status: 502 });
  }
}
