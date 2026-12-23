/**
 * Meta Commerce Catalog — Sole Product Source of Truth
 * Builds native WhatsApp Single-Product or Multi-Product interactive payloads.
 * Defaults to 1 interactive message per recommendation turn; optional 2-message mode.
 */
export interface CatalogProductRecord {
  retailerId: string;
  name: string;
  description: string;
  category: string;
  priceAmount: number;
  currency: string;
  availability: 'in stock' | 'out of stock' | 'available for order';
  imageUrl: string;
}

export interface ProductRecommendationRequest {
  catalogId: string;
  recipientWaId: string;
  products: CatalogProductRecord[];
  bodyExplanation: string;
  followUpQuestion: string;
  headerText?: string;
  footerText?: string;
  deliveryMode: 'single_interactive' | 'two_message_detailed';
}

export function filterCatalogProducts(
  catalog: CatalogProductRecord[],
  criteria: { query?: string; category?: string; maxPrice?: number; inStockOnly?: boolean }
): CatalogProductRecord[] {
  const q = criteria.query?.trim().toLowerCase() ?? '';
  return catalog
    .filter((item) => {
      if (criteria.inStockOnly !== false && item.availability !== 'in stock') return false;
      if (criteria.category && criteria.category !== 'All' && item.category !== criteria.category) return false;
      if (criteria.maxPrice !== undefined && item.priceAmount > criteria.maxPrice) return false;
      if (q) {
        const hay = `${item.name} ${item.description} ${item.category}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    })
    .slice(0, 10); // WhatsApp recommendation cap: 1–10 products
}

export function buildMetaProductMessages(req: ProductRecommendationRequest): Array<Record<string, unknown>> {
  if (req.products.length === 0 || req.products.length > 10) {
    throw new Error('Meta Catalog recommendation requires between 1 and 10 products.');
  }
  const combinedBody = `${req.bodyExplanation.trim()}\n\n${req.followUpQuestion.trim()}`.slice(0, 1024);
  const messages: Array<Record<string, unknown>> = [];

  if (req.deliveryMode === 'two_message_detailed') {
    const details = req.products
      .map((p) => `• ${p.name} (${p.currency} ${p.priceAmount.toLocaleString()}): ${p.description}`)
      .join('\n');
    messages.push({
      messaging_product: 'whatsapp',
      to: req.recipientWaId,
      type: 'text',
      text: { body: `${req.bodyExplanation}\n\n${details}` },
    });
  }

  if (req.products.length === 1) {
    messages.push({
      messaging_product: 'whatsapp',
      to: req.recipientWaId,
      type: 'interactive',
      interactive: {
        type: 'product',
        body: { text: req.deliveryMode === 'single_interactive' ? combinedBody : req.followUpQuestion },
        ...(req.footerText ? { footer: { text: req.footerText } } : {}),
        action: {
          catalog_id: req.catalogId,
          product_retailer_id: req.products[0].retailerId,
        },
      },
    });
  } else {
    messages.push({
      messaging_product: 'whatsapp',
      to: req.recipientWaId,
      type: 'interactive',
      interactive: {
        type: 'product_list',
        header: { type: 'text', text: (req.headerText ?? 'Recommended for you').slice(0, 60) },
        body: { text: req.deliveryMode === 'single_interactive' ? combinedBody : req.followUpQuestion },
        ...(req.footerText ? { footer: { text: req.footerText } } : {}),
        action: {
          catalog_id: req.catalogId,
          sections: [
            {
              title: 'Top Catalog Matches',
              product_items: req.products.map((p) => ({ product_retailer_id: p.retailerId })),
            },
          ],
        },
      },
    });
  }

  return messages;
}
