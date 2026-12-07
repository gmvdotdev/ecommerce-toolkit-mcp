/**
 * GS1 GTIN Mod-10 check-digit validation and calculation (offline, zero dependencies).
 * Supports GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13), GTIN-14 (ITF-14),
 * plus 7/11/12/13-digit payload check-digit computation.
 */

const FULL_FORMAT_BY_LENGTH = Object.freeze({
  8: 'GTIN-8',
  12: 'GTIN-12 (UPC-A)',
  13: 'GTIN-13 (EAN-13)',
  14: 'GTIN-14 (ITF-14)',
});

const PAYLOAD_FORMAT_BY_LENGTH = Object.freeze({
  7: 'GTIN-8',
  11: 'GTIN-12 (UPC-A)',
  12: 'GTIN-13 (EAN-13)',
  13: 'GTIN-14 (ITF-14)',
});

/**
 * Compute GS1 Mod-10 check digit for a numeric payload string (digits only).
 * Multiplies digits right-to-left by alternating weights 3, 1, 3, 1...
 * @param {string} payloadDigits
 * @returns {string} Single digit '0'..'9'
 */
export function computeGs1CheckDigit(payloadDigits) {
  let sum = 0;
  for (let i = payloadDigits.length - 1, pos = 0; i >= 0; i -= 1, pos += 1) {
    const digit = payloadDigits.charCodeAt(i) - 48;
    const weight = pos % 2 === 0 ? 3 : 1;
    sum += digit * weight;
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * Return informational GS1 prefix notes (restricted circulation / ISBN / ISSN / coupons).
 * @param {string} digits
 * @returns {string[]}
 */
function inspectGs1Prefix(digits) {
  const notes = [];
  const gtin13 = digits.length === 13 ? digits : digits.length === 14 ? digits.slice(1) : digits.length === 12 ? `0${digits}` : null;
  if (!gtin13) return notes;

  const prefix3 = Number(gtin13.slice(0, 3));
  if ((prefix3 >= 20 && prefix3 <= 29) || (prefix3 >= 40 && prefix3 <= 49) || (prefix3 >= 200 && prefix3 <= 299)) {
    notes.push('GS1 restricted circulation prefix (in-store / variable-measure / internal use only; generally rejected by Google Merchant Center).');
  } else if (prefix3 === 978 || prefix3 === 979) {
    notes.push('GS1 Bookland prefix (ISBN-13).');
  } else if (prefix3 === 977) {
    notes.push('GS1 serial publication prefix (ISSN).');
  } else if (prefix3 === 980 || (prefix3 >= 981 && prefix3 <= 984) || prefix3 === 990 || (prefix3 >= 991 && prefix3 <= 999)) {
    notes.push('GS1 coupon or refund receipt prefix.');
  }
  return notes;
}

/**
 * Validate or compute the GS1 check digit for a single candidate code.
 * @param {string} rawCode
 * @param {'auto'|'validate'|'compute'} [mode='auto']
 */
export function validateGtinCode(rawCode, mode = 'auto') {
  const input = String(rawCode ?? '');
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      input,
      normalized: '',
      valid: false,
      mode: mode === 'compute' ? 'compute' : 'validate',
      format: null,
      actualCheckDigit: null,
      expectedCheckDigit: null,
      correctedCode: null,
      reason: 'Empty input.',
      notes: [],
    };
  }

  const normalized = trimmed.replace(/[\s-]+/g, '');
  if (!/^\d+$/.test(normalized)) {
    return {
      input,
      normalized,
      valid: false,
      mode: mode === 'compute' ? 'compute' : 'validate',
      format: null,
      actualCheckDigit: null,
      expectedCheckDigit: null,
      correctedCode: null,
      reason: 'Contains non-digit characters (only digits, spaces, and hyphens are allowed).',
      notes: [],
    };
  }

  const len = normalized.length;
  const isCompute =
    mode === 'compute' ||
    (mode === 'auto' && (len === 7 || len === 11));

  // Reject all-zero placeholder codes before computing check digits.
  if (/^0+$/.test(normalized)) {
    const format = isCompute
      ? PAYLOAD_FORMAT_BY_LENGTH[len] ?? null
      : FULL_FORMAT_BY_LENGTH[len] ?? null;
    return {
      input,
      normalized,
      valid: false,
      mode: isCompute ? 'compute' : 'validate',
      format,
      actualCheckDigit: !isCompute && format ? normalized.slice(-1) : null,
      expectedCheckDigit: null,
      correctedCode: null,
      reason: 'All-zero placeholder codes are not valid GS1 GTINs.',
      notes: [],
    };
  }

  if (isCompute) {
    const targetFormat = PAYLOAD_FORMAT_BY_LENGTH[len];
    if (!targetFormat) {
      return {
        input,
        normalized,
        valid: false,
        mode: 'compute',
        format: null,
        actualCheckDigit: null,
        expectedCheckDigit: null,
        correctedCode: null,
        reason: `Unsupported payload length ${len}. Expected 7, 11, 12, or 13 digits for check-digit calculation.`,
        notes: [],
      };
    }
    const expectedCheckDigit = computeGs1CheckDigit(normalized);
    const completedCode = `${normalized}${expectedCheckDigit}`;
    return {
      input,
      normalized,
      valid: true,
      mode: 'compute',
      format: targetFormat,
      actualCheckDigit: null,
      expectedCheckDigit,
      correctedCode: completedCode,
      reason: `Computed GS1 Mod-10 check digit "${expectedCheckDigit}" for ${targetFormat}.`,
      notes: inspectGs1Prefix(completedCode),
    };
  }

  const format = FULL_FORMAT_BY_LENGTH[len];
  if (!format) {
    return {
      input,
      normalized,
      valid: false,
      mode: 'validate',
      format: null,
      actualCheckDigit: null,
      expectedCheckDigit: null,
      correctedCode: null,
      reason: `Unsupported GTIN length ${len}. Expected 8, 12, 13, or 14 digits (or use mode="compute" for 7/11/12/13-digit payloads).`,
      notes: [],
    };
  }

  const payload = normalized.slice(0, -1);
  const actualCheckDigit = normalized.slice(-1);
  const expectedCheckDigit = computeGs1CheckDigit(payload);
  const valid = actualCheckDigit === expectedCheckDigit;
  const correctedCode = valid ? normalized : `${payload}${expectedCheckDigit}`;

  return {
    input,
    normalized,
    valid,
    mode: 'validate',
    format,
    actualCheckDigit,
    expectedCheckDigit,
    correctedCode,
    reason: valid
      ? `Valid ${format} check digit.`
      : `Invalid check digit: got "${actualCheckDigit}", expected "${expectedCheckDigit}".`,
    notes: inspectGs1Prefix(correctedCode),
  };
}

/**
 * Validate a batch of GTIN strings.
 * @param {string[]} codes
 * @param {'auto'|'validate'|'compute'} [mode='auto']
 */
export function validateGtinBatch(codes, mode = 'auto') {
  const results = codes.map((c) => validateGtinCode(c, mode));
  const validCount = results.filter((r) => r.valid).length;
  const formatCounts = Object.create(null);
  for (const r of results) {
    const key = r.format ?? 'invalid';
    formatCounts[key] = (formatCounts[key] ?? 0) + 1;
  }
  return {
    total: results.length,
    validCount,
    invalidCount: results.length - validCount,
    formatCounts: { ...formatCounts },
    results,
  };
}
