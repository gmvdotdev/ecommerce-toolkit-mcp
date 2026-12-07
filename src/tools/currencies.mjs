/**
 * Active ISO-4217 currency codes for offline e-commerce schema & feed validation.
 */
export const ISO_4217_CURRENCIES = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BHD', 'BIF', 'BMD', 'BND', 'BOB', 'BRL',
  'BSD', 'BTN', 'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CLP', 'CNY',
  'COP', 'CRC', 'CUP', 'CVE', 'CZK', 'DJF', 'DKK', 'DOP', 'DZD', 'EGP',
  'ERN', 'ETB', 'EUR', 'FJD', 'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD',
  'GNF', 'GTQ', 'GYD', 'HKD', 'HNL', 'HTG', 'HUF', 'IDR', 'ILS', 'INR',
  'IQD', 'IRR', 'ISK', 'JMD', 'JOD', 'JPY', 'KES', 'KGS', 'KHR', 'KMF',
  'KPW', 'KRW', 'KWD', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL',
  'LYD', 'MAD', 'MDL', 'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR',
  'MVR', 'MWK', 'MXN', 'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR',
  'NZD', 'OMR', 'PAB', 'PEN', 'PGK', 'PHP', 'PKR', 'PLN', 'PYG', 'QAR',
  'RON', 'RSD', 'RUB', 'RWF', 'SAR', 'SBD', 'SCR', 'SDG', 'SEK', 'SGD',
  'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN', 'SVC', 'SYP', 'SZL', 'THB',
  'TJS', 'TMT', 'TND', 'TOP', 'TRY', 'TTD', 'TWD', 'TZS', 'UAH', 'UGX',
  'USD', 'UYU', 'UZS', 'VED', 'VES', 'VND', 'VUV', 'WST', 'XAF', 'XCD',
  'XCG', 'XOF', 'XPF', 'YER', 'ZAR', 'ZMW', 'ZWG', 'ZWL',
]);

/**
 * Inspect whether a URL string is valid HTTP(S), preferring HTTPS, and whether it points to SVG/data URI.
 * @param {string} raw
 */
export function inspectUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) {
    return { valid: false, isHttps: false, isSvg: false, isDataUri: false, reason: 'Empty URL.' };
  }
  if (/^data:/i.test(value)) {
    return {
      valid: false,
      isHttps: false,
      isSvg: /^data:image\/svg\+xml/i.test(value),
      isDataUri: true,
      reason: 'Inline data: URI is not supported; use a hosted HTTPS URL.',
    };
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { valid: false, isHttps: false, isSvg: false, isDataUri: false, reason: 'Malformed URL.' };
  }
  const isHttps = parsed.protocol === 'https:';
  const isHttp = parsed.protocol === 'http:';
  if (!isHttps && !isHttp) {
    return {
      valid: false,
      isHttps: false,
      isSvg: false,
      isDataUri: false,
      reason: `Unsupported URL protocol "${parsed.protocol}" (expected https:).`,
    };
  }
  const pathname = parsed.pathname.toLowerCase();
  const isSvg = pathname.endsWith('.svg') || pathname.endsWith('.svgz') || parsed.searchParams.get('format')?.toLowerCase() === 'svg';
  return {
    valid: true,
    isHttps,
    isSvg,
    isDataUri: false,
    hostname: parsed.hostname,
    reason: null,
  };
}
