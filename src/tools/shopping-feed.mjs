/**
 * Offline Google Merchant Center & Meta Commerce shopping feed auditor.
 * Parses RFC-4180 CSV/TSV/semicolon feeds using null-prototype row records.
 */

import { ISO_4217_CURRENCIES, inspectUrl } from './currencies.mjs';
import { parseDelimited } from './delimited.mjs';
import { validateGtinCode } from './gtin.mjs';

const GOOGLE_REQUIRED = ['id', 'title', 'description', 'link', 'image_link', 'availability', 'price'];
const META_REQUIRED = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand'];

const GOOGLE_AVAILABILITY = new Set([
  'in_stock',
  'in stock',
  'out_of_stock',
  'out of stock',
  'preorder',
  'backorder',
]);

const META_AVAILABILITY = new Set([
  'in stock',
  'out of stock',
  'available for order',
  'discontinued',
  'pending',
  'preorder',
]);

const VALID_CONDITIONS = new Set(['new', 'refurbished', 'used']);

const PROMO_PATTERN = /\b(free\s+shipping|best\s+seller|buy\s+now|limited\s+time|hot\s+deal|flash\s+sale|discount(?:ed)?|promo(?:tion)?|cheap|lowest\s+price|\d{1,2}%\s*off)\b|!{2,}/i;

function isFalseFlag(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'false' || v === 'no' || v === '0';
}

function parseFeedPrice(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: false, reason: 'Missing price.' };
  const match = trimmed.match(/^(\d+(?:\.\d{1,4})?)\s*([A-Za-z]{3})$/);
  if (!match) {
    if (/^\d+(?:\.\d{1,4})?$/.test(trimmed)) {
      return { ok: false, reason: `Price "${trimmed}" is missing an ISO-4217 currency code (e.g. "${trimmed} USD").` };
    }
    return { ok: false, reason: `Invalid price format "${trimmed}". Expected "<amount> <ISO-4217>" (e.g. "29.99 USD").` };
  }
  const amount = Number(match[1]);
  const currency = match[2].toUpperCase();
  if (!ISO_4217_CURRENCIES.has(currency)) {
    return { ok: false, reason: `Unrecognized ISO-4217 currency "${currency}".` };
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, reason: `Price must be non-negative (got "${trimmed}").` };
  }
  return { ok: true, amount, currency };
}

/**
 * Audit a CSV/TSV/semicolon shopping feed against Google Merchant Center and/or Meta Commerce rules.
 * @param {{ feedText: string, platform?: 'google'|'meta'|'both', delimiter?: ','|'\t'|';'|'auto', maxIssues?: number }} params
 */
export function auditShoppingFeed({
  feedText,
  platform = 'both',
  delimiter = 'auto',
  maxIssues = 100,
}) {
  const parsed = parseDelimited(feedText, { delimiter });
  const checkGoogle = platform === 'google' || platform === 'both';
  const checkMeta = platform === 'meta' || platform === 'both';

  const headerSet = Object.create(null);
  for (const h of parsed.headers) {
    headerSet[h] = true;
  }

  const missingHeaders = [];
  const required = new Set([
    ...(checkGoogle ? GOOGLE_REQUIRED : []),
    ...(checkMeta ? META_REQUIRED : []),
  ]);
  for (const col of required) {
    if (!headerSet[col]) missingHeaders.push(col);
  }

  const issues = [];
  const ruleCounts = Object.create(null);
  let totalErrors = 0;
  let totalWarnings = 0;
  let passedRows = 0;
  let warningRows = 0;
  let errorRows = 0;

  const recordIssue = (severity, code, rowNumber, id, field, message) => {
    ruleCounts[code] = (ruleCounts[code] ?? 0) + 1;
    if (severity === 'error') totalErrors += 1;
    else totalWarnings += 1;
    if (issues.length < maxIssues) {
      issues.push({ severity, code, row: rowNumber, id: id || null, field, message });
    }
  };

  for (const dup of parsed.duplicateHeaders) {
    recordIssue('warning', 'DUPLICATE_HEADER', 1, null, dup, `Duplicate header column "${dup}"; only first occurrence is evaluated.`);
  }
  for (const col of missingHeaders) {
    recordIssue('error', 'MISSING_REQUIRED_COLUMN', 1, null, col, `Required column "${col}" is absent for target "${platform}".`);
  }

  const seenIds = Object.create(null);

  for (const { lineNumber, values } of parsed.rows) {
    let rowHasError = false;
    let rowHasWarning = false;
    const id = values.id ?? '';

    const err = (code, field, message) => {
      rowHasError = true;
      recordIssue('error', code, lineNumber, id, field, message);
    };
    const warn = (code, field, message) => {
      rowHasWarning = true;
      recordIssue('warning', code, lineNumber, id, field, message);
    };

    // ID & duplicates
    if (!id) {
      err('MISSING_ID', 'id', 'Required "id" value is empty.');
    } else {
      if (seenIds[id]) {
        err('DUPLICATE_ID', 'id', `Duplicate product id "${id}" (first seen on line ${seenIds[id]}).`);
      } else {
        seenIds[id] = lineNumber;
      }
      if (checkGoogle && id.length > 50) {
        err('ID_TOO_LONG_GMC', 'id', `Product id is ${id.length} chars (Google Merchant cap is 50 chars).`);
      } else if (checkMeta && id.length > 100) {
        err('ID_TOO_LONG_META', 'id', `Product id is ${id.length} chars (Meta Commerce cap is 100 chars).`);
      }
    }

    // Title
    const title = values.title ?? '';
    if (!title) {
      err('MISSING_TITLE', 'title', 'Required "title" value is empty.');
    } else {
      if (checkGoogle && title.length > 150) {
        err('TITLE_TOO_LONG_GMC', 'title', `Title is ${title.length} chars (Google Merchant cap is 150).`);
      } else if (checkMeta && title.length > 200) {
        err('TITLE_TOO_LONG_META', 'title', `Title is ${title.length} chars (Meta Commerce cap is 200).`);
      }
      const letters = title.replace(/[^A-Za-z]/g, '');
      if (letters.length >= 6 && letters === letters.toUpperCase()) {
        warn('TITLE_ALL_CAPS', 'title', 'Title uses ALL CAPS; convert to natural capitalization to avoid feed disapproval.');
      }
      const promoMatch = title.match(PROMO_PATTERN);
      if (promoMatch) {
        warn('TITLE_PROMO_TEXT', 'title', `Title contains promotional text/punctuation ("${promoMatch[0]}"); move offers to sale_price or promotion attributes.`);
      }
    }

    // Description
    const description = values.description ?? '';
    if (!description) {
      err('MISSING_DESCRIPTION', 'description', 'Required "description" value is empty.');
    } else {
      if (description.length < 30) {
        warn('DESCRIPTION_TOO_SHORT', 'description', `Description is very short (${description.length} chars).`);
      }
      if (checkGoogle && description.length > 5000) {
        err('DESCRIPTION_TOO_LONG_GMC', 'description', `Description exceeds Google Merchant 5,000-char limit (${description.length}).`);
      } else if (checkMeta && description.length > 9999) {
        err('DESCRIPTION_TOO_LONG_META', 'description', `Description exceeds Meta Commerce 9,999-char limit (${description.length}).`);
      }
    }

    // Link
    const link = values.link ?? '';
    if (!link) {
      err('MISSING_LINK', 'link', 'Required "link" URL is empty.');
    } else {
      const info = inspectUrl(link);
      if (!info.valid) {
        err('INVALID_LINK_URL', 'link', `Invalid landing page URL "${link}": ${info.reason}`);
      } else if (!info.isHttps) {
        warn('NON_HTTPS_LINK', 'link', `Landing page URL "${link}" uses http://; serve over https://.`);
      }
    }

    // Image link
    const imageLink = values.image_link ?? '';
    if (!imageLink) {
      err('MISSING_IMAGE_LINK', 'image_link', 'Required "image_link" URL is empty.');
    } else {
      const info = inspectUrl(imageLink);
      if (!info.valid) {
        err('INVALID_IMAGE_URL', 'image_link', `Invalid image_link "${imageLink}": ${info.reason}`);
      } else if (info.isSvg) {
        err('SVG_IMAGE_NOT_ALLOWED', 'image_link', `SVG image "${imageLink}" is unsupported; provide a raster JPEG, PNG, GIF, or WebP image.`);
      } else if (!info.isHttps) {
        warn('NON_HTTPS_IMAGE_LINK', 'image_link', `image_link "${imageLink}" uses http://; prefer https://.`);
      }
    }

    // Price & sale_price
    const priceRaw = values.price ?? '';
    const priceParsed = parseFeedPrice(priceRaw);
    if (!priceParsed.ok) {
      err('INVALID_PRICE', 'price', priceParsed.reason);
    } else if (values.sale_price) {
      const saleParsed = parseFeedPrice(values.sale_price);
      if (!saleParsed.ok) {
        err('INVALID_SALE_PRICE', 'sale_price', saleParsed.reason);
      } else if (saleParsed.currency !== priceParsed.currency) {
        err('SALE_CURRENCY_MISMATCH', 'sale_price', `sale_price currency (${saleParsed.currency}) does not match price currency (${priceParsed.currency}).`);
      } else if (saleParsed.amount >= priceParsed.amount) {
        warn('SALE_PRICE_NOT_LOWER', 'sale_price', `sale_price (${saleParsed.amount}) should be strictly less than price (${priceParsed.amount}).`);
      }
    }

    // Availability
    const avail = (values.availability ?? '').toLowerCase().trim();
    if (!avail) {
      err('MISSING_AVAILABILITY', 'availability', 'Required "availability" value is empty.');
    } else {
      const gOk = !checkGoogle || GOOGLE_AVAILABILITY.has(avail);
      const mOk = !checkMeta || META_AVAILABILITY.has(avail);
      if (!gOk && !mOk) {
        err('INVALID_AVAILABILITY', 'availability', `Invalid availability "${values.availability}".`);
      } else if (!gOk) {
        err('INVALID_AVAILABILITY_GMC', 'availability', `Availability "${values.availability}" is not a canonical Google Merchant value (in_stock, out_of_stock, preorder, backorder).`);
      } else if (!mOk) {
        warn('AVAILABILITY_META_FORMAT', 'availability', `Meta Commerce expects space-separated availability (e.g. "in stock", "out of stock"), got "${values.availability}".`);
      }
    }

    // Condition
    const cond = (values.condition ?? '').toLowerCase().trim();
    if (!cond) {
      if (checkMeta) {
        err('MISSING_CONDITION_META', 'condition', 'Meta Commerce requires "condition" (new, refurbished, or used).');
      } else {
        warn('MISSING_CONDITION', 'condition', 'Recommended "condition" attribute is empty (defaults to new for new products only).');
      }
    } else if (!VALID_CONDITIONS.has(cond)) {
      err('INVALID_CONDITION', 'condition', `Invalid condition "${values.condition}" (expected new, refurbished, or used).`);
    }

    // Brand / GTIN / MPN / identifier_exists
    const idExistsFalse = isFalseFlag(values.identifier_exists);
    const brand = values.brand ?? '';
    const gtin = values.gtin ?? '';
    const mpn = values.mpn ?? '';

    if (gtin) {
      const gtinCheck = validateGtinCode(gtin, 'validate');
      if (!gtinCheck.valid) {
        err('INVALID_GTIN', 'gtin', `Invalid GTIN "${gtin}": ${gtinCheck.reason}`);
      } else if (gtinCheck.notes.length > 0 && gtinCheck.notes[0].includes('restricted circulation')) {
        warn('RESTRICTED_GTIN_PREFIX', 'gtin', `GTIN "${gtin}" uses a GS1 restricted circulation prefix.`);
      }
      if (idExistsFalse) {
        warn('IDENTIFIER_EXISTS_CONFLICT', 'identifier_exists', 'identifier_exists is set to false, but a GTIN is provided.');
      }
    }

    if (!brand) {
      if (checkMeta && !idExistsFalse) {
        err('MISSING_BRAND_META', 'brand', 'Meta Commerce requires "brand" (unless exempt custom/unbranded goods).');
      } else if (!idExistsFalse) {
        warn('MISSING_BRAND', 'brand', 'Missing "brand"; supply brand or set identifier_exists=false for custom goods.');
      }
    }

    if (!idExistsFalse && !gtin && !mpn) {
      warn('MISSING_UNIQUE_IDENTIFIERS', 'gtin', 'Neither "gtin" nor "mpn" is set (set identifier_exists=false only for custom/vintage goods without assigned identifiers).');
    }

    if (rowHasError) errorRows += 1;
    else if (rowHasWarning) warningRows += 1;
    else passedRows += 1;
  }

  const rowCount = parsed.rows.length;
  let approvalScore = 0;
  if (rowCount > 0) {
    const headerPenalty = Math.min(40, missingHeaders.length * 10);
    const errorRatioPenalty = (errorRows / rowCount) * 65;
    const warnRatioPenalty = (warningRows / rowCount) * 15;
    approvalScore = Math.max(0, Math.min(100, Math.round(100 - headerPenalty - errorRatioPenalty - warnRatioPenalty)));
  }

  return {
    platform,
    delimiter: parsed.delimiter === '\t' ? '\\t' : parsed.delimiter,
    byteLength: parsed.byteLength,
    headers: parsed.headers,
    missingHeaders,
    summary: {
      totalRows: rowCount,
      passedRows,
      warningRows,
      errorRows,
      totalErrors,
      totalWarnings,
      approvalScore,
      truncatedIssues: totalErrors + totalWarnings > issues.length,
    },
    ruleCounts: { ...ruleCounts },
    parseWarnings: parsed.parseWarnings.slice(0, 25),
    issues,
  };
}
