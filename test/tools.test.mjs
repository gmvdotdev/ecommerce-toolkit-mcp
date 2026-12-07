import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { validateGtinCode, validateGtinBatch, computeGs1CheckDigit } from '../src/tools/gtin.mjs';
import { checkProductSchema } from '../src/tools/product-schema.mjs';
import { parseDelimited } from '../src/tools/delimited.mjs';
import { auditShoppingFeed } from '../src/tools/shopping-feed.mjs';
import { planInventoryAbc } from '../src/tools/inventory-abc.mjs';
import { getEcommerceCalendar, escapeIcsText, foldIcsLine, buildIcsCalendar } from '../src/tools/calendar.mjs';
import { getAdSafeZones } from '../src/tools/safe-zones.mjs';

describe('validate_gtin', () => {
  it('validates GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13), and GTIN-14 (ITF-14)', () => {
    assert.equal(validateGtinCode('96385074').valid, true);
    assert.equal(validateGtinCode('96385074').format, 'GTIN-8');

    assert.equal(validateGtinCode('036000-29145-2').valid, true);
    assert.equal(validateGtinCode('036000-29145-2').format, 'GTIN-12 (UPC-A)');

    assert.equal(validateGtinCode('0012345678905').valid, true);
    assert.equal(validateGtinCode('0012345678905').format, 'GTIN-13 (EAN-13)');

    assert.equal(validateGtinCode('10012345678902').valid, true);
    assert.equal(validateGtinCode('10012345678902').format, 'GTIN-14 (ITF-14)');
  });

  it('rejects all-zero placeholders with expectedCheckDigit: null', () => {
    for (const zero of ['00000000', '000000000000', '0000000000000', '00000000000000', '0000000']) {
      const res = validateGtinCode(zero);
      assert.equal(res.valid, false, `Expected ${zero} to be invalid`);
      assert.equal(res.expectedCheckDigit, null, `Expected null expectedCheckDigit for ${zero}`);
      assert.equal(res.correctedCode, null);
    }
  });

  it('detects bad check digits and suggests correctedCode', () => {
    const res = validateGtinCode('0012345678909');
    assert.equal(res.valid, false);
    assert.equal(res.actualCheckDigit, '9');
    assert.equal(res.expectedCheckDigit, '5');
    assert.equal(res.correctedCode, '0012345678905');
  });

  it('computes check digits for 7, 11, 12, and 13-digit payloads', () => {
    assert.equal(validateGtinCode('9638507').expectedCheckDigit, '4');
    assert.equal(validateGtinCode('03600029145').expectedCheckDigit, '2');
    assert.equal(validateGtinCode('001234567890', 'compute').expectedCheckDigit, '5');
    assert.equal(validateGtinCode('001234567890', 'compute').correctedCode, '0012345678905');
    assert.equal(validateGtinCode('1001234567890', 'compute').expectedCheckDigit, '2');
    assert.equal(computeGs1CheckDigit('400638133393'), '1');
  });

  it('flags GS1 restricted circulation prefixes and summarizes batches', () => {
    const restricted = validateGtinCode('200123456789' + computeGs1CheckDigit('200123456789'));
    assert.equal(restricted.valid, true);
    assert.ok(restricted.notes.some((n) => n.includes('restricted circulation')));

    const batch = validateGtinBatch(['0012345678905', '00000000', 'abc']);
    assert.equal(batch.total, 3);
    assert.equal(batch.validCount, 1);
    assert.equal(batch.invalidCount, 2);
  });
});

describe('check_product_schema', () => {
  it('passes a compliant Product JSON-LD object', () => {
    const res = checkProductSchema({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'SOLA Vitamin C Serum',
      description: 'Cold-pressed 15% L-ascorbic acid clinical brightening serum.',
      image: ['https://cdn.example.com/sola-serum.png'],
      brand: { '@type': 'Brand', name: 'SOLA' },
      sku: 'SOLA-01',
      gtin13: '0012345678905',
      offers: {
        '@type': 'Offer',
        url: 'https://example.com/products/sola-serum',
        priceCurrency: 'USD',
        price: '68.00',
        availability: 'https://schema.org/InStock',
        priceValidUntil: '2026-12-31',
      },
    });
    assert.equal(res.valid, true);
    assert.equal(res.eligibleForRichResults, true);
    assert.equal(res.eligibleForMerchantListing, true);
    assert.equal(res.score, 100);
  });

  it('extracts JSON-LD from HTML script tag and rejects SVG images, bad currency, and bad GTIN', () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Product',
          name: 'Broken Demo Item',
          image: 'https://example.com/logo.svg',
          gtin: '00000000',
          offers: {
            '@type': 'Offer',
            price: '$19.99',
            priceCurrency: 'ZZZ',
            availability: 'InStock',
          },
        },
      ],
    })}</script>`;
    const res = checkProductSchema(html);
    assert.equal(res.valid, false);
    assert.equal(res.eligibleForMerchantListing, false);
    const codes = new Set(res.errors.map((e) => e.code));
    assert.ok(codes.has('SVG_IMAGE_NOT_ALLOWED'));
    assert.ok(codes.has('INVALID_GTIN'));
    assert.ok(codes.has('INVALID_PRICE'));
    assert.ok(codes.has('INVALID_CURRENCY'));
    assert.ok(res.warnings.some((w) => w.code === 'NON_CANONICAL_AVAILABILITY'));
  });
});

describe('delimited & audit_shopping_feed', () => {
  it('is prototype-safe with constructor, __proto__, and prototype headers', () => {
    const csv = [
      'id,title,description,link,image_link,availability,price,condition,brand,gtin,constructor,__proto__,prototype',
      'SKU-1,Ceramic Bottle,"Triple-wall insulated 24oz ceramic-lined bottle for daily hydration.",https://example.com/p/1,https://example.com/i/1.png,in stock,44.00 USD,new,KINETIC,0012345678905,evil1,evil2,evil3',
    ].join('\n');

    const parsed = parseDelimited(csv);
    assert.equal(Object.getPrototypeOf(parsed.rows[0].values), null);
    assert.equal(parsed.rows[0].values.constructor, 'evil1');
    assert.equal(parsed.rows[0].values['__proto__'], 'evil2');
    assert.equal(parsed.rows[0].values.prototype, 'evil3');
    assert.equal(({}).evil2, undefined);

    const audit = auditShoppingFeed({ feedText: csv, platform: 'both' });
    assert.equal(audit.summary.totalRows, 1);
    assert.equal(audit.summary.errorRows, 0);
    assert.equal(audit.summary.approvalScore, 100);
  });

  it('auto-detects TSV and catches duplicate IDs, long title, promo caps, bad GTIN, and SVG image', () => {
    const longTitle = 'A'.repeat(160);
    const tsv = [
      'id\ttitle\tdescription\tlink\timage_link\tavailability\tprice\tcondition\tbrand\tgtin\tidentifier_exists',
      `DUP1\t${longTitle}\tShort desc\thttp://example.com/a\thttps://example.com/a.svg\tin stock\t25.00\tnew\tACME\t0012345678909\ttrue`,
      `DUP1\tFREE SHIPPING BEST SELLER\tValid detailed custom handmade item description here.\thttps://example.com/b\thttps://example.com/b.jpg\tin stock\t30.00 USD\tnew\t\t\tfalse`,
    ].join('\r\n');

    const res = auditShoppingFeed({ feedText: tsv, platform: 'google' });
    assert.equal(res.delimiter, '\\t');
    assert.ok(res.ruleCounts.DUPLICATE_ID === 1);
    assert.ok(res.ruleCounts.TITLE_TOO_LONG_GMC === 1);
    assert.ok(res.ruleCounts.SVG_IMAGE_NOT_ALLOWED === 1);
    assert.ok(res.ruleCounts.INVALID_GTIN === 1);
    assert.ok(res.ruleCounts.INVALID_PRICE === 1);
    assert.ok(res.ruleCounts.TITLE_ALL_CAPS >= 1);
    assert.ok(res.ruleCounts.TITLE_PROMO_TEXT === 1);
    assert.ok(!res.ruleCounts.MISSING_UNIQUE_IDENTIFIERS);
  });

  it('enforces maxBytes and maxRows bounds', () => {
    assert.throws(() => parseDelimited('a,b\n1,2', { maxBytes: 4 }), /maximum size/i);
    assert.throws(() => parseDelimited('a\n1\n2\n3', { maxRows: 2 }), /maximum allowed row count/i);
  });
});

describe('plan_inventory_abc', () => {
  it('handles exact integer-cent Pareto boundary ($4.52 + $1.13 = $5.65)', () => {
    // In IEEE-754 float: 4.52 / 5.65 === 0.7999999999999999 (< 0.8), which wrongly classifies SKU-B as A.
    // With exact BigInt cents: 452 * 100 === 565 * 80 === 45200, so SKU-B starts at exactly 80% -> Class B.
    assert.ok(4.52 / 5.65 < 0.8, 'Sanity check IEEE-754 trap');
    const res = planInventoryAbc({
      items: [
        { sku: 'SKU-A', annualRevenueUsd: 4.52, dailyDemand: 1, onHandUnits: 50, unitCostUsd: 1 },
        { sku: 'SKU-B', annualRevenueUsd: 1.13, dailyDemand: 1, onHandUnits: 50, unitCostUsd: 1 },
      ],
    });
    const bySku = Object.fromEntries(res.items.map((i) => [i.sku, i]));
    assert.equal(bySku['SKU-A'].abcClass, 'A');
    assert.equal(bySku['SKU-B'].abcClass, 'B');
    assert.equal(res.summary.totalAnnualRevenueUsd, 5.65);
  });

  it('calculates z-score safety stock, stockout risk, MOQ POs, dead stock, and overstock capital', () => {
    const res = planInventoryAbc({
      safetyStockMethod: 'z_score',
      serviceLevelPct: 95,
      defaultLeadTimeDays: 16,
      targetCoverDays: 30,
      overstockDays: 100,
      items: [
        {
          sku: 'FAST-1',
          annualRevenueUsd: 100000,
          dailyDemand: 10,
          demandStdDev: 3,
          leadTimeDays: 16,
          onHandUnits: 50,
          onOrderUnits: 0,
          unitCostUsd: 12.5,
          moq: 500,
        },
        {
          sku: 'OVER-1',
          annualRevenueUsd: 5000,
          dailyDemand: 1,
          onHandUnits: 150,
          unitCostUsd: 10,
        },
        {
          sku: 'DEAD-1',
          annualRevenueUsd: 0,
          dailyDemand: 0,
          onHandUnits: 40,
          unitCostUsd: 8.25,
        },
      ],
    });
    const bySku = Object.fromEntries(res.items.map((i) => [i.sku, i]));
    // z=1.6449, stdDev=3, sqrt(16)=4 => 19.7388 => ceil = 20; ROP = 160 + 20 = 180
    assert.equal(bySku['FAST-1'].safetyStockUnits, 20);
    assert.equal(bySku['FAST-1'].reorderPointUnits, 180);
    assert.equal(bySku['FAST-1'].stockoutRisk, 'critical');
    // target = 10*(16+30)+20 = 480; deficit = 430 -> rounded up to MOQ 500
    assert.equal(bySku['FAST-1'].recommendedPoUnits, 500);
    assert.equal(bySku['FAST-1'].recommendedPoCostUsd, 6250);

    assert.equal(bySku['OVER-1'].overstockUnits, 50);
    assert.equal(bySku['OVER-1'].overstockCapitalUsd, 500);

    assert.equal(bySku['DEAD-1'].abcClass, 'C');
    assert.equal(bySku['DEAD-1'].stockoutRisk, 'no_demand');
    assert.equal(bySku['DEAD-1'].deadStockCapitalUsd, 330);
  });
});

describe('get_ecommerce_calendar', () => {
  it('contains exact verified floating US retail dates for 2026 and 2027', () => {
    const cal = getEcommerceCalendar({ year: 'both' });
    const find = (id, year) => cal.events.find((e) => e.id === id && e.year === year)?.peakDate;

    assert.equal(find('mothers-day', 2026), '2026-05-10'); // 2nd Sun May
    assert.equal(find('mothers-day', 2027), '2027-05-09');
    assert.equal(find('memorial-day', 2026), '2026-05-25'); // last Mon May
    assert.equal(find('memorial-day', 2027), '2027-05-31');
    assert.equal(find('fathers-day', 2026), '2026-06-21'); // 3rd Sun Jun
    assert.equal(find('fathers-day', 2027), '2027-06-20');
    assert.equal(find('labor-day', 2026), '2026-09-07'); // 1st Mon Sep
    assert.equal(find('labor-day', 2027), '2027-09-06');
    assert.equal(find('black-friday', 2026), '2026-11-27'); // Fri after 4th Thu Nov
    assert.equal(find('black-friday', 2027), '2027-11-26');
    assert.equal(find('cyber-monday', 2026), '2026-11-30');
    assert.equal(find('cyber-monday', 2027), '2027-11-29');

    // Cross-verify weekdays independently
    assert.equal(new Date('2026-06-21T00:00:00Z').getUTCDay(), 0); // Sunday
    assert.equal(new Date('2026-09-07T00:00:00Z').getUTCDay(), 1); // Monday
    assert.equal(new Date('2026-11-27T00:00:00Z').getUTCDay(), 5); // Friday
  });

  it('exports valid RFC-5545 .ics with CRLF, <=75-octet UTF-8-safe folding, and individually escaped CATEGORIES', () => {
    const res = getEcommerceCalendar({ year: 2026, quarter: 'Q4', leadDays: 21, includeIcs: true });
    assert.ok(typeof res.ics === 'string');
    assert.ok(res.ics.endsWith('\r\n'));
    // Every LF must be preceded by CR
    assert.equal(/(?<!\r)\n/.test(res.ics), false);

    const physicalLines = res.ics.split('\r\n');
    for (const line of physicalLines) {
      assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `Line exceeded 75 octets: ${line}`);
    }

    // Verify multi-byte UTF-8 folding does not corrupt characters
    const multiByteLine = 'SUMMARY:' + '🛍️—中文测试'.repeat(12);
    const folded = foldIcsLine(multiByteLine);
    for (const seg of folded.split('\r\n')) {
      assert.ok(Buffer.byteLength(seg, 'utf8') <= 75);
    }
    const unfolded = folded.replace(/\r\n /g, '');
    assert.equal(unfolded, multiByteLine);

    // Verify CATEGORIES escapes commas inside values while leaving separators unescaped
    const customIcs = buildIcsCalendar(
      [
        {
          id: 'test-cat',
          year: 2026,
          quarter: 'Q2',
          name: 'Test; Peak, Drop',
          category: 'Gifts, Beauty; Home',
          peakDate: '2026-06-21',
          creativeKickoffDate: '2026-05-31',
          leadDays: 21,
          dateType: 'fixed',
          channels: ['Paid Social'],
          hook: 'Line1\nLine2',
        },
      ],
      false
    );
    const unfoldedCustom = customIcs.replace(/\r\n /g, '');
    assert.ok(unfoldedCustom.includes('CATEGORIES:E-Commerce,Q2,Gifts\\, Beauty\\; Home\r\n'));
    assert.equal(escapeIcsText('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  });
});

describe('get_ad_safe_zones', () => {
  it('returns exact 1080x1920 presets and universal intersection', () => {
    const res = getAdSafeZones({ preset: 'all' });
    assert.equal(res.presets.length, 4);
    const tiktokAd = res.presets.find((p) => p.id === 'tiktok-ad');
    assert.deepEqual(tiktokAd.marginsPx, { top: 150, bottom: 460, left: 64, right: 160 });
    assert.deepEqual(tiktokAd.safeRect, { x: 64, y: 150, width: 856, height: 1310 });
    // Universal intersection uses strictest edge across all 4 presets: top 220 (IG), bottom 460 (TT Ad), left 64 (TT), right 160 (TT)
    assert.deepEqual(res.universalSafeRect, {
      x: 64,
      y: 220,
      width: 856,
      height: 1240,
      marginsPx: { top: 220, bottom: 460, left: 64, right: 160 },
    });
  });

  it('detects CTA danger overlap and computes suggestedShiftPx', () => {
    // Bottom safe edge on tiktok-ad is 1920 - 460 = 1460; right edge is 1080 - 160 = 920
    const danger = getAdSafeZones({
      preset: 'tiktok-ad',
      checkRect: { x: 200, y: 1400, width: 760, height: 120, label: 'Shop Now CTA' },
    });
    const check = danger.presets[0].rectCheck;
    assert.equal(check.status, 'danger');
    assert.equal(check.safe, false);
    assert.deepEqual(check.overlappingDangerEdges.sort(), ['bottom', 'right']);
    assert.equal(check.dangerOverlapPx.bottom, 60);
    assert.equal(check.dangerOverlapPx.right, 40);
    assert.deepEqual(check.suggestedShiftPx, { dx: -40, dy: -60 });

    const safe = getAdSafeZones({
      preset: 'tiktok-ad',
      checkRect: { x: 140, y: 400, width: 600, height: 120, label: 'Headline' },
    });
    assert.equal(safe.presets[0].rectCheck.status, 'safe');
    assert.equal(safe.presets[0].rectCheck.strictlyInsideCaution, true);
  });
});
