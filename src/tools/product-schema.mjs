/**
 * Offline Schema.org Product / Offer JSON-LD validator for Google Rich Results
 * and Google Merchant Listing compliance.
 */

import { ISO_4217_CURRENCIES, inspectUrl } from './currencies.mjs';
import { validateGtinCode } from './gtin.mjs';

const MAX_JSONLD_BYTES = 512 * 1024;

const CANONICAL_AVAILABILITY = new Set([
  'InStock',
  'OutOfStock',
  'PreOrder',
  'PreSale',
  'BackOrder',
  'Discontinued',
  'LimitedAvailability',
  'OnlineOnly',
  'InStoreOnly',
  'SoldOut',
]);

const GTIN_KEYS = ['gtin', 'gtin8', 'gtin12', 'gtin13', 'gtin14'];

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function normalizeTypes(node) {
  return asArray(node?.['@type']).map((t) => String(t).replace(/^https?:\/\/schema\.org\//i, ''));
}

function hasSchemaContext(root) {
  const ctx = root?.['@context'];
  if (!ctx) return false;
  if (typeof ctx === 'string') return /schema\.org/i.test(ctx);
  if (Array.isArray(ctx)) return ctx.some((c) => (typeof c === 'string' && /schema\.org/i.test(c)) || (c && typeof c === 'object' && /schema\.org/i.test(String(c['@vocab'] ?? ''))));
  if (typeof ctx === 'object') return /schema\.org/i.test(String(ctx['@vocab'] ?? ''));
  return false;
}

function parseJsonLdInput(input) {
  if (typeof input === 'object' && input !== null) {
    return { blocks: [input], parseErrors: [] };
  }
  if (typeof input !== 'string') {
    return { blocks: [], parseErrors: ['Input jsonLd must be a JSON string or object.'] };
  }
  const bytes = Buffer.byteLength(input, 'utf8');
  if (bytes > MAX_JSONLD_BYTES) {
    return {
      blocks: [],
      parseErrors: [`Input exceeds maximum size of ${MAX_JSONLD_BYTES} bytes (${bytes} bytes received).`],
    };
  }
  const trimmed = input.trim();
  if (!trimmed) {
    return { blocks: [], parseErrors: ['Input jsonLd string is empty.'] };
  }

  // Allow pasting HTML <script type="application/ld+json">...</script> tags directly.
  const scriptRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const scriptMatches = [...trimmed.matchAll(scriptRegex)];
  const rawBlocks = scriptMatches.length > 0 ? scriptMatches.map((m) => m[1].trim()) : [trimmed];

  const blocks = [];
  const parseErrors = [];
  for (let i = 0; i < rawBlocks.length; i += 1) {
    try {
      blocks.push(JSON.parse(rawBlocks[i]));
    } catch (err) {
      parseErrors.push(`JSON parse error in block ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { blocks, parseErrors };
}

function collectProductNodes(blocks) {
  const products = [];
  const visit = (node, rootContextOk, path) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, idx) => visit(item, rootContextOk, `${path}[${idx}]`));
      return;
    }
    const ctxOk = rootContextOk || hasSchemaContext(node);
    const types = normalizeTypes(node);

    if (types.includes('Product')) {
      products.push({ node, path, hasContext: ctxOk });
      return;
    }
    if (types.includes('ProductGroup') && node.hasVariant) {
      visit(node.hasVariant, ctxOk, `${path}.hasVariant`);
    }
    if (node['@graph']) {
      visit(node['@graph'], ctxOk, `${path}.@graph`);
    }
    if (node.mainEntity) {
      visit(node.mainEntity, ctxOk, `${path}.mainEntity`);
    }
  };

  blocks.forEach((block, idx) => visit(block, false, `$[${idx}]`));
  return products;
}

function validateImageEntry(img) {
  if (typeof img === 'string') return { url: img, validType: true };
  if (img && typeof img === 'object') {
    const url = img.url ?? img.contentUrl;
    if (typeof url === 'string') return { url, validType: true };
  }
  return { url: '', validType: false };
}

function parseOfferPrice(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? { ok: true, value: raw, hasSymbol: false } : { ok: false };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false };
    const hasSymbol = /[$€£¥₹]/.test(trimmed) || /[A-Za-z]{3}/.test(trimmed);
    if (/^\d+(?:\.\d{1,4})?$/.test(trimmed)) {
      return { ok: true, value: Number(trimmed), hasSymbol: false };
    }
    return { ok: false, hasSymbol };
  }
  return { ok: false };
}

function validateAvailability(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { status: 'missing' };
  }
  const value = raw.trim();
  const match = value.match(/^(https?):\/\/schema\.org\/([A-Za-z]+)$/);
  if (match) {
    const [, proto, token] = match;
    if (!CANONICAL_AVAILABILITY.has(token)) {
      return { status: 'invalid', token, detail: `Unrecognized Schema.org ItemAvailability "${value}".` };
    }
    if (proto === 'http') {
      return { status: 'http_warning', token, detail: `Use https://schema.org/${token} instead of http://.` };
    }
    return { status: 'ok', token };
  }
  if (CANONICAL_AVAILABILITY.has(value)) {
    return { status: 'bare_warning', token: value, detail: `Prefer full URI "https://schema.org/${value}" instead of bare "${value}".` };
  }
  return { status: 'invalid', detail: `Invalid availability "${value}". Expected https://schema.org/InStock, OutOfStock, PreOrder, etc.` };
}

function validateSingleProduct(product, hasContext, path) {
  const errors = [];
  const warnings = [];
  const passes = [];

  const pushErr = (code, field, message) => errors.push({ code, field, path, message });
  const pushWarn = (code, field, message) => warnings.push({ code, field, path, message });
  const pushPass = (field, message) => passes.push({ field, message });

  if (hasContext) {
    pushPass('@context', 'Declares schema.org @context.');
  } else {
    pushErr('MISSING_CONTEXT', '@context', 'Missing or non-schema.org "@context" (expected "https://schema.org").');
  }

  // Name
  const name = typeof product.name === 'string' ? product.name.trim() : '';
  if (!name) {
    pushErr('MISSING_NAME', 'name', 'Required property "name" is missing or empty.');
  } else {
    pushPass('name', `Product name present (${name.length} chars).`);
    if (name.length > 150) {
      pushWarn('LONG_NAME', 'name', `Product name is ${name.length} chars (Google Merchant recommends ≤150 chars).`);
    }
    const letters = name.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 6 && letters === letters.toUpperCase()) {
      pushWarn('ALL_CAPS_NAME', 'name', 'Product name is ALL CAPS; use natural title case.');
    }
  }

  // Description
  const desc = typeof product.description === 'string' ? product.description.trim() : '';
  if (!desc) {
    pushWarn('MISSING_DESCRIPTION', 'description', 'Recommended property "description" is missing.');
  } else if (desc.length < 20) {
    pushWarn('SHORT_DESCRIPTION', 'description', `Description is very short (${desc.length} chars).`);
  } else {
    pushPass('description', `Description present (${desc.length} chars).`);
  }

  // Images
  const images = asArray(product.image);
  let validRasterImageCount = 0;
  if (images.length === 0) {
    pushErr('MISSING_IMAGE', 'image', 'Required property "image" is missing for Merchant Listing eligibility.');
  } else {
    images.forEach((img, idx) => {
      const { url, validType } = validateImageEntry(img);
      const field = images.length > 1 ? `image[${idx}]` : 'image';
      if (!validType || !url) {
        pushErr('INVALID_IMAGE_NODE', field, 'Image must be a URL string or ImageObject with "url".');
        return;
      }
      const info = inspectUrl(url);
      if (!info.valid) {
        pushErr('INVALID_IMAGE_URL', field, `Invalid image URL "${url}": ${info.reason}`);
      } else if (info.isSvg) {
        pushErr('SVG_IMAGE_NOT_ALLOWED', field, `SVG image "${url}" is not supported by Google Merchant/Rich Results; use a raster format (JPEG, PNG, WebP).`);
      } else if (!info.isHttps) {
        pushWarn('NON_HTTPS_IMAGE', field, `Image URL "${url}" uses http://; serve over https://.`);
        validRasterImageCount += 1;
      } else {
        validRasterImageCount += 1;
      }
    });
    if (validRasterImageCount > 0) {
      pushPass('image', `${validRasterImageCount} valid raster image URL(s) found.`);
    }
  }

  // Brand
  let brandName = '';
  if (typeof product.brand === 'string') brandName = product.brand.trim();
  else if (product.brand && typeof product.brand === 'object' && typeof product.brand.name === 'string') {
    brandName = product.brand.name.trim();
  }
  if (!brandName) {
    pushWarn('MISSING_BRAND', 'brand', 'Recommended property "brand" (Brand object with "name") is missing.');
  } else {
    if (typeof product.brand === 'string') {
      pushWarn('BRAND_STRING', 'brand', 'Prefer structured {"@type": "Brand", "name": "..."} over a plain string.');
    }
    pushPass('brand', `Brand "${brandName}" present.`);
  }

  // Identifiers (gtin*, sku, mpn)
  let identifierCount = 0;
  for (const key of GTIN_KEYS) {
    for (const val of asArray(product[key])) {
      identifierCount += 1;
      const check = validateGtinCode(String(val), 'validate');
      if (!check.valid) {
        pushErr('INVALID_GTIN', key, `Invalid ${key} "${val}": ${check.reason}`);
      } else {
        const expectedLen = key === 'gtin' ? null : Number(key.slice(4));
        if (expectedLen && check.normalized.length !== expectedLen) {
          pushWarn('GTIN_LENGTH_PROPERTY_MISMATCH', key, `Property "${key}" holds a ${check.normalized.length}-digit ${check.format} code.`);
        } else {
          pushPass(key, `Valid ${check.format} (${check.normalized}).`);
        }
      }
    }
  }
  if (typeof product.sku === 'string' && product.sku.trim()) {
    identifierCount += 1;
    pushPass('sku', `SKU "${product.sku.trim()}" present.`);
  }
  if (typeof product.mpn === 'string' && product.mpn.trim()) {
    identifierCount += 1;
    pushPass('mpn', `MPN "${product.mpn.trim()}" present.`);
  }
  if (identifierCount === 0) {
    pushWarn('MISSING_IDENTIFIERS', 'gtin/sku/mpn', 'No product identifiers found (gtin, sku, or mpn); recommended for Merchant Listing matching.');
  }

  // Offers
  const offers = asArray(product.offers);
  let hasValidOffer = false;
  if (offers.length === 0) {
    pushErr('MISSING_OFFERS', 'offers', 'Missing "offers" (at least one Offer or AggregateOffer is required for Merchant Listings).');
  } else {
    offers.forEach((offer, idx) => {
      const prefix = offers.length > 1 ? `offers[${idx}]` : 'offers';
      if (!offer || typeof offer !== 'object') {
        pushErr('INVALID_OFFER', prefix, 'Offer entry must be a JSON object.');
        return;
      }
      const offerTypes = normalizeTypes(offer);
      const isAggregate = offerTypes.includes('AggregateOffer');
      const priceField = isAggregate ? 'lowPrice' : 'price';
      const rawPrice = isAggregate ? (offer.lowPrice ?? offer.price) : offer.price;
      const priceParsed = parseOfferPrice(rawPrice);

      let offerPriceOk = false;
      if (!priceParsed.ok) {
        pushErr(
          'INVALID_PRICE',
          `${prefix}.${priceField}`,
          priceParsed.hasSymbol
            ? `Numeric "${priceField}" must not include currency symbols or codes (got "${rawPrice}"); place currency in "priceCurrency".`
            : `Missing or non-numeric required "${priceField}".`
        );
      } else if (priceParsed.value < 0) {
        pushErr('NEGATIVE_PRICE', `${prefix}.${priceField}`, `"${priceField}" must be non-negative (got ${priceParsed.value}).`);
      } else {
        offerPriceOk = true;
      }

      const rawCurrency = typeof offer.priceCurrency === 'string' ? offer.priceCurrency.trim().toUpperCase() : '';
      let currencyOk = false;
      if (!rawCurrency) {
        pushErr('MISSING_CURRENCY', `${prefix}.priceCurrency`, 'Required "priceCurrency" (ISO-4217 3-letter code) is missing.');
      } else if (!ISO_4217_CURRENCIES.has(rawCurrency)) {
        pushErr('INVALID_CURRENCY', `${prefix}.priceCurrency`, `Unrecognized ISO-4217 currency code "${offer.priceCurrency}".`);
      } else {
        currencyOk = true;
      }

      const avail = validateAvailability(offer.availability);
      if (avail.status === 'missing') {
        pushWarn('MISSING_AVAILABILITY', `${prefix}.availability`, 'Recommended "availability" is missing (e.g. "https://schema.org/InStock").');
      } else if (avail.status === 'invalid') {
        pushErr('INVALID_AVAILABILITY', `${prefix}.availability`, avail.detail);
      } else if (avail.status === 'http_warning' || avail.status === 'bare_warning') {
        pushWarn('NON_CANONICAL_AVAILABILITY', `${prefix}.availability`, avail.detail);
      } else {
        pushPass(`${prefix}.availability`, `Canonical availability ${avail.token}.`);
      }

      if (offer.url !== undefined) {
        const urlInfo = inspectUrl(offer.url);
        if (!urlInfo.valid) {
          pushErr('INVALID_OFFER_URL', `${prefix}.url`, `Invalid offer URL "${offer.url}": ${urlInfo.reason}`);
        } else if (!urlInfo.isHttps) {
          pushWarn('NON_HTTPS_OFFER_URL', `${prefix}.url`, `Offer URL "${offer.url}" uses http://; prefer https://.`);
        }
      }

      if (offer.priceValidUntil !== undefined) {
        const pvu = String(offer.priceValidUntil).trim();
        if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(pvu)) {
          pushWarn('INVALID_PRICE_VALID_UNTIL', `${prefix}.priceValidUntil`, `"priceValidUntil" should be an ISO-8601 date (YYYY-MM-DD), got "${pvu}".`);
        }
      }

      if (offerPriceOk && currencyOk) {
        hasValidOffer = true;
        pushPass(prefix, `Valid ${isAggregate ? 'AggregateOffer' : 'Offer'} (${priceParsed.value} ${rawCurrency}).`);
      }
    });
  }

  // aggregateRating sanity check
  let hasReviewOrRating = false;
  if (product.aggregateRating && typeof product.aggregateRating === 'object') {
    const ar = product.aggregateRating;
    const val = Number(ar.ratingValue);
    const best = ar.bestRating !== undefined ? Number(ar.bestRating) : 5;
    const worst = ar.worstRating !== undefined ? Number(ar.worstRating) : 1;
    const count = Number(ar.ratingCount ?? ar.reviewCount);
    if (!Number.isFinite(val) || val < worst || val > best) {
      pushErr('INVALID_RATING_VALUE', 'aggregateRating.ratingValue', `ratingValue (${ar.ratingValue}) must fall within [${worst}, ${best}].`);
    } else if (!Number.isFinite(count) || count <= 0) {
      pushErr('INVALID_RATING_COUNT', 'aggregateRating.ratingCount', 'aggregateRating requires a positive ratingCount or reviewCount.');
    } else {
      hasReviewOrRating = true;
      pushPass('aggregateRating', `Valid rating ${val}/${best} (${count} ratings/reviews).`);
    }
  }
  if (asArray(product.review).length > 0) {
    hasReviewOrRating = true;
  }

  const eligibleForRichResults = Boolean(hasContext && name && (hasValidOffer || hasReviewOrRating)) && errors.every((e) => e.code !== 'INVALID_RATING_VALUE' && e.code !== 'INVALID_RATING_COUNT');
  const eligibleForMerchantListing = Boolean(hasContext && name && validRasterImageCount > 0 && hasValidOffer && errors.length === 0);

  const score = Math.max(0, Math.min(100, 100 - errors.length * 18 - warnings.length * 5));

  return {
    path,
    name: name || null,
    valid: errors.length === 0,
    eligibleForRichResults,
    eligibleForMerchantListing,
    score,
    errors,
    warnings,
    passes,
  };
}

/**
 * Validate one or more Schema.org Product JSON-LD objects.
 * @param {string|object} jsonLd
 */
export function checkProductSchema(jsonLd) {
  const { blocks, parseErrors } = parseJsonLdInput(jsonLd);
  if (parseErrors.length > 0) {
    return {
      valid: false,
      eligibleForRichResults: false,
      eligibleForMerchantListing: false,
      score: 0,
      productsFound: 0,
      errors: parseErrors.map((message) => ({ code: 'PARSE_ERROR', field: '$', path: '$', message })),
      warnings: [],
      products: [],
    };
  }

  const nodes = collectProductNodes(blocks);
  if (nodes.length === 0) {
    return {
      valid: false,
      eligibleForRichResults: false,
      eligibleForMerchantListing: false,
      score: 0,
      productsFound: 0,
      errors: [{ code: 'NO_PRODUCT_NODE', field: '@type', path: '$', message: 'No Schema.org Product node found in JSON-LD input.' }],
      warnings: [],
      products: [],
    };
  }

  const results = nodes.map(({ node, hasContext, path }) => validateSingleProduct(node, hasContext, path));
  const allErrors = results.flatMap((r) => r.errors);
  const allWarnings = results.flatMap((r) => r.warnings);
  const avgScore = Math.round(results.reduce((acc, r) => acc + r.score, 0) / results.length);

  return {
    valid: allErrors.length === 0,
    eligibleForRichResults: results.every((r) => r.eligibleForRichResults),
    eligibleForMerchantListing: results.every((r) => r.eligibleForMerchantListing),
    score: avgScore,
    productsFound: results.length,
    errorCount: allErrors.length,
    warningCount: allWarnings.length,
    errors: allErrors,
    warnings: allWarnings,
    products: results,
  };
}
