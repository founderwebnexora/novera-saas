import { NextResponse } from 'next/server';
import {
  adminClient, AVAILABILITY, discoverCatalogs, graphRequest, graphUrl, safeMetaError,
  syncCatalog, tenantToken, type MetaError,
} from '../../../../server/catalogue.ts';

export const runtime = 'nodejs';

async function authorize(request: Request, tenantId: string, manage: boolean) {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!accessToken)
    return { error: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) } as const;
  const admin = adminClient();
  const { data: userData, error: authError } = await admin.auth.getUser(accessToken);
  if (authError || !userData.user)
    return {
      error: NextResponse.json({ error: 'Session is invalid or expired.' }, { status: 401 }),
    } as const;
  const { data: membership } = await admin
    .from('tenant_memberships')
    .select('role,active,tenants!inner(status)')
    .in('tenants.status', ['active', 'onboarding'])
    .eq('tenant_id', tenantId)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  const permitted = manage
    ? ['owner', 'admin'].includes(membership?.role)
    : ['owner', 'admin', 'agent'].includes(membership?.role);
  if (!membership?.active || !permitted)
    return {
      error: NextResponse.json({ error: 'Workspace access is not allowed.' }, { status: 403 }),
    } as const;
  const { data: integration, error: integrationError } = await admin
    .from('whatsapp_integrations')
    .select('waba_id,meta_catalog_id,encrypted_access_token,token_iv,token_auth_tag,token_key_version')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (integrationError)
    return {
      error: NextResponse.json({ error: 'Could not read the workspace Meta connection.' }, { status: 500 }),
    } as const;
  return { admin, tenantId, role: membership.role, integration } as const;
}

async function productInput(input: Record<string, unknown>) {
  const product = input.product as Record<string, unknown> | undefined;
  if (!product) throw new Error('Product details are required.');
  const retailerId = String(product.retailerId ?? '').trim();
  const name = String(product.name ?? '').trim();
  const description = String(product.description ?? '').trim();
  const category = String(product.category ?? 'Uncategorized').trim();
  const currency = String(product.currency ?? '')
    .trim()
    .toUpperCase();
  const amount = Number(product.priceAmount);
  const availability = String(product.availability ?? 'in stock');
  const imageUrl = String(product.imageUrl ?? '').trim();
  const productUrl = String(product.productUrl ?? '').trim();
  const inventory = product.inventory == null || product.inventory === '' ? null : Number(product.inventory);
  const images = Array.isArray(product.additionalImageUrls)
    ? product.additionalImageUrls.map(String).filter((url) => /^https:\/\//i.test(url))
    : [];
  if (!retailerId || retailerId.length > 100 || !name || name.length > 200)
    throw new Error('Enter a product name and a unique retailer/SKU ID (up to 100 characters).');
  if (description.length > 5000 || category.length > 750)
    throw new Error('Description or category is too long for Meta.');
  if (!/^[A-Z]{3}$/.test(currency) || !Number.isFinite(amount) || amount < 0 || amount > 999999999)
    throw new Error('Enter a valid non-negative price and 3-letter currency code.');
  if (!AVAILABILITY.includes(availability as (typeof AVAILABILITY)[number]))
    throw new Error('Choose a supported Meta product availability.');
  if (!/^https:\/\//i.test(imageUrl)) throw new Error('Meta needs a publicly reachable HTTPS image URL.');
  if (productUrl && !/^https:\/\//i.test(productUrl)) throw new Error('Product link must use HTTPS.');
  if (inventory !== null && (!Number.isInteger(inventory) || inventory < 0))
    throw new Error('Inventory must be a non-negative whole number.');
  return {
    retailerId,
    name,
    description,
    category: category || 'Uncategorized',
    currency,
    amount,
    availability,
    imageUrl,
    productUrl: productUrl || null,
    inventory,
    images,
  };
}

async function saveProductToMeta(
  admin: ReturnType<typeof adminClient>,
  tenantId: string,
  catalogId: string,
  token: string,
  productInputValue: Record<string, unknown>,
) {
  const product = await productInput({ product: productInputValue });
  const { data: existing, error: lookupError } = await admin
    .from('meta_catalog_cache')
    .select('meta_product_id')
    .eq('tenant_id', tenantId)
    .eq('meta_catalog_id', catalogId)
    .eq('retailer_id', product.retailerId)
    .maybeSingle();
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
  const metaPath = existing?.meta_product_id
    ? String(existing.meta_product_id)
    : `${encodeURIComponent(catalogId)}/products`;
  const { response, data } = await graphRequest<{ id?: string; success?: boolean } & MetaError>(
    graphUrl(metaPath),
    token,
    'POST',
    form,
  );
  if (!response.ok || (!data.id && data.success !== true))
    throw new Error(safeMetaError(data, token, response.status));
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
  const { error } = await admin
    .from('meta_catalog_cache')
    .upsert(row, { onConflict: 'tenant_id,meta_catalog_id,retailer_id' });
  if (error)
    throw new Error(
      'Meta accepted the product, but Novera could not update its mirror. Run Sync from Meta to reconcile.',
    );
  return product.retailerId;
}

export async function GET(request: Request) {
  const tenantId = new URL(request.url).searchParams.get('tenantId')?.trim();
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });
  try {
    const context = await authorize(request, tenantId, false);
    if ('error' in context) return context.error;
    return NextResponse.json({
      configured: Boolean(context.integration),
      catalogId: context.integration?.meta_catalog_id ?? null,
      canManage: ['owner', 'admin'].includes(context.role),
    });
  } catch {
    return NextResponse.json({ error: 'Server catalog configuration is unavailable.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }
  const tenantId = String(input.tenantId ?? '').trim();
  const action = String(input.action ?? '');
  if (!tenantId) return NextResponse.json({ error: 'Workspace ID is required.' }, { status: 400 });
  try {
    const context = await authorize(request, tenantId, true);
    if ('error' in context) return context.error;
    if (!context.integration)
      return NextResponse.json({ error: 'Connect WhatsApp before linking a Meta catalog.' }, { status: 409 });
    const token = tenantToken(context.integration as unknown as Record<string, unknown>);
    const { admin, integration } = context;

    if (action === 'discover_catalogs') {
      const catalogs = await discoverCatalogs(String(integration.waba_id), token);
      return NextResponse.json({ catalogs });
    }

    if (action === 'select_catalog') {
      const catalogId = String(input.catalogId ?? '').trim();
      if (!/^\d{5,30}$/.test(catalogId))
        return NextResponse.json({ error: 'Enter a valid Meta catalog ID.' }, { status: 400 });
      const { response, data } = await graphRequest<{ id?: string; name?: string } & MetaError>(
        graphUrl(`${encodeURIComponent(catalogId)}?fields=id,name`),
        token,
      );
      if (!response.ok || String(data.id ?? '') !== catalogId)
        return NextResponse.json({ error: safeMetaError(data, token, response.status) }, { status: 422 });
      const { error } = await admin
        .from('whatsapp_integrations')
        .update({ meta_catalog_id: catalogId })
        .eq('tenant_id', tenantId);
      if (error)
        return NextResponse.json(
          { error: 'Meta confirmed this catalog, but Novera could not save its connection.' },
          { status: 500 },
        );
      return NextResponse.json({ catalogId, catalogName: data.name ?? null });
    }

    const savedCatalogId = String(integration.meta_catalog_id ?? '').trim();

    if (action === 'sync') {
      let catalogId = savedCatalogId;
      if (!catalogId) {
        const catalogs = await discoverCatalogs(String(integration.waba_id), token);
        if (catalogs.length === 0)
          return NextResponse.json(
            {
              error:
                'No catalog is linked to this Messaging Account. Connect one in Meta Commerce Manager, then choose Find catalog again.',
              catalogRequired: true,
            },
            { status: 409 },
          );
        if (catalogs.length > 1)
          return NextResponse.json(
            { error: 'Choose which connected Meta catalog to sync.', catalogs, catalogRequired: true },
            { status: 409 },
          );
        catalogId = catalogs[0].id;
        const { error } = await admin
          .from('whatsapp_integrations')
          .update({ meta_catalog_id: catalogId })
          .eq('tenant_id', tenantId);
        if (error)
          return NextResponse.json(
            { error: 'Catalog found in Meta, but Novera could not save the catalog connection.' },
            { status: 500 },
          );
      }
      const result = await syncCatalog(admin, tenantId, catalogId, token);
      return NextResponse.json({ catalogId, ...result });
    }

    if (action === 'save_product') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      if (!catalogId)
        return NextResponse.json(
          { error: 'Find and connect a Meta catalog before saving products.' },
          { status: 409 },
        );
      try {
        const retailerId = await saveProductToMeta(
          admin,
          tenantId,
          catalogId,
          token,
          input.product as Record<string, unknown>,
        );
        return NextResponse.json({ saved: true, retailerId });
      } catch (saveError) {
        const message = saveError instanceof Error ? saveError.message : 'Could not save the Meta product.';
        return NextResponse.json(
          { error: message },
          { status: /Meta|catalog|product record/i.test(message) ? 502 : 400 },
        );
      }
    }

    if (action === 'bulk_import') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      const products = input.products;
      if (!catalogId)
        return NextResponse.json(
          { error: 'Find and connect a Meta catalog before importing products.' },
          { status: 409 },
        );
      if (!Array.isArray(products) || products.length < 1 || products.length > 100)
        return NextResponse.json({ error: 'Import between 1 and 100 products per file.' }, { status: 400 });
      const results: Array<{ row: number; retailerId?: string; error?: string }> = [];
      for (let index = 0; index < products.length; index += 1) {
        try {
          if (!products[index] || typeof products[index] !== 'object' || Array.isArray(products[index]))
            throw new Error('Product row must be an object.');
          const retailerId = await saveProductToMeta(
            admin,
            tenantId,
            catalogId,
            token,
            products[index] as Record<string, unknown>,
          );
          results.push({ row: index + 2, retailerId });
        } catch (rowError) {
          results.push({
            row: index + 2,
            error: rowError instanceof Error ? rowError.message.slice(0, 300) : 'Product import failed.',
          });
        }
      }
      return NextResponse.json({
        imported: results.filter((result) => !result.error).length,
        failed: results.filter((result) => result.error).length,
        results,
      });
    }

    if (action === 'delete_product') {
      const catalogId = String(integration.meta_catalog_id ?? '').trim();
      const retailerId = String(input.retailerId ?? '').trim();
      if (!catalogId || !retailerId)
        return NextResponse.json({ error: 'Catalog and retailer IDs are required.' }, { status: 400 });
      const { data: existing, error: lookupError } = await admin
        .from('meta_catalog_cache')
        .select('id,meta_product_id')
        .eq('tenant_id', tenantId)
        .eq('meta_catalog_id', catalogId)
        .eq('retailer_id', retailerId)
        .maybeSingle();
      if (lookupError || !existing)
        return NextResponse.json(
          { error: 'Product not found in this workspace catalog. Sync from Meta first.' },
          { status: 404 },
        );
      if (!existing.meta_product_id)
        return NextResponse.json(
          { error: 'This item has no Meta product ID yet. Sync from Meta before deleting it.' },
          { status: 409 },
        );
      const { response, data } = await graphRequest<{ success?: boolean } & MetaError>(
        graphUrl(String(existing.meta_product_id)),
        token,
        'DELETE',
      );
      if (!response.ok || data.success !== true)
        return NextResponse.json({ error: safeMetaError(data, token, response.status) }, { status: 502 });
      const { error } = await admin
        .from('meta_catalog_cache')
        .delete()
        .eq('tenant_id', tenantId)
        .eq('id', existing.id);
      if (error)
        return NextResponse.json(
          {
            error:
              'Meta deleted the product, but Novera could not update its mirror. Run Sync from Meta to reconcile.',
          },
          { status: 502 },
        );
      return NextResponse.json({ deleted: true });
    }

    return NextResponse.json({ error: 'Unsupported catalog action.' }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Catalog request failed.' },
      { status: 502 },
    );
  }
}
