import { readFileSync } from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { validateGtinBatch } from './tools/gtin.mjs';
import { checkProductSchema } from './tools/product-schema.mjs';
import { auditShoppingFeed } from './tools/shopping-feed.mjs';
import { planInventoryAbc } from './tools/inventory-abc.mjs';
import { getEcommerceCalendar } from './tools/calendar.mjs';
import { getAdSafeZones } from './tools/safe-zones.mjs';

export function readPackageVersion() {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.version === 'string' ? parsed.version : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

export const SERVER_NAME = 'gmv-ecommerce-toolkit-mcp';
export const SERVER_VERSION = readPackageVersion();

function jsonToolResult(data) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorToolResult(message) {
  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: JSON.stringify({ error: message }, null, 2),
      },
    ],
  };
}

function readOnlyAnnotations(title) {
  return {
    title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
}

/**
 * Create and configure the offline GMV E-Commerce Toolkit MCP server instance.
 * All 6 tools execute purely in-memory with zero outbound network calls.
 */
export function createEcommerceToolkitServer() {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  // 1. validate_gtin
  server.registerTool(
    'validate_gtin',
    {
      title: 'Validate GS1 GTIN Check Digits',
      description:
        'Validate single or bulk GS1 GTIN barcodes (GTIN-8, GTIN-12 UPC-A, GTIN-13 EAN-13, GTIN-14 ITF-14) offline using the Mod-10 check-digit algorithm, or compute the expected check digit for 7/11/12/13-digit payloads. Rejects all-zero placeholders and flags restricted circulation prefixes.',
      inputSchema: {
        code: z
          .string()
          .max(64)
          .optional()
          .describe('Single GTIN barcode or numeric payload (digits, spaces, or hyphens), e.g. "0012345678905". Provide either "code" or "codes".'),
        codes: z
          .array(z.string().max(64))
          .min(1)
          .max(1000)
          .optional()
          .describe('Batch of 1 to 1,000 GTIN barcodes or payloads to validate in one call.'),
        mode: z
          .enum(['auto', 'validate', 'compute'])
          .default('auto')
          .describe('"auto" validates 8/12/13/14-digit codes and computes check digits for 7/11-digit payloads; "validate" strictly validates full codes; "compute" computes the GS1 check digit for 7/11/12/13-digit payloads.'),
      },
      annotations: readOnlyAnnotations('Validate GS1 GTIN Check Digits'),
    },
    ({ code, codes, mode = 'auto' }) => {
      const list = [];
      if (code !== undefined) list.push(code);
      if (codes !== undefined) list.push(...codes);
      if (list.length === 0) {
        return errorToolResult('Provide either "code" (string) or "codes" (non-empty string array).');
      }
      if (list.length > 1000) {
        return errorToolResult('Combined batch exceeds maximum of 1,000 GTIN codes per request.');
      }
      return jsonToolResult(validateGtinBatch(list, mode));
    }
  );

  // 2. check_product_schema
  server.registerTool(
    'check_product_schema',
    {
      title: 'Check Schema.org Product JSON-LD',
      description:
        'Validate Schema.org Product and Offer JSON-LD (raw JSON string, HTML <script type="application/ld+json"> snippet, or JSON object) offline for Google Rich Results and Merchant Listing compliance, including price, ISO-4217 priceCurrency, canonical availability, GS1 GTIN check digits, HTTPS URLs, and non-SVG raster images.',
      inputSchema: {
        jsonLd: z
          .union([z.string().max(524288), z.record(z.string(), z.unknown()), z.array(z.unknown())])
          .describe('Schema.org Product JSON-LD as a JSON string (or HTML <script type="application/ld+json"> snippet), parsed object, or array (max 512 KB). Supports @graph and ProductGroup.hasVariant.'),
      },
      annotations: readOnlyAnnotations('Check Schema.org Product JSON-LD'),
    },
    ({ jsonLd }) => jsonToolResult(checkProductSchema(jsonLd))
  );

  // 3. audit_shopping_feed
  server.registerTool(
    'audit_shopping_feed',
    {
      title: 'Audit Google & Meta Shopping Feed',
      description:
        'Parse and audit an RFC-4180 CSV, TSV, or semicolon-delimited shopping feed offline (up to 5 MB / 10,000 rows, prototype-safe) against Google Merchant Center and/or Meta Commerce rules: required columns, duplicate IDs, title length caps (150 GMC / 200 Meta), ALL-CAPS and promo text, ISO-4217 prices, availability, HTTPS non-SVG image links, identifier_exists, and GS1 GTIN check digits. Returns an approval score (0-100) and structured issue list.',
      inputSchema: {
        feedText: z
          .string()
          .min(1)
          .describe('Raw UTF-8 CSV, TSV, or semicolon-separated shopping feed text including the header row (max 5 MB, max 10,000 data rows).'),
        platform: z
          .enum(['google', 'meta', 'both'])
          .default('both')
          .describe('Target commerce platform rule set: "google" (Merchant Center), "meta" (Commerce Manager), or "both".'),
        delimiter: z
          .enum(['auto', ',', '\t', ';'])
          .default('auto')
          .describe('Field delimiter override, or "auto" to detect comma, tab, or semicolon automatically.'),
        maxIssues: z
          .number()
          .int()
          .min(1)
          .max(500)
          .default(100)
          .describe('Maximum number of detailed row issues to include in the response (1-500, default 100); summary counts always cover all rows.'),
      },
      annotations: readOnlyAnnotations('Audit Google & Meta Shopping Feed'),
    },
    ({ feedText, platform = 'both', delimiter = 'auto', maxIssues = 100 }) => {
      try {
        return jsonToolResult(auditShoppingFeed({ feedText, platform, delimiter, maxIssues }));
      } catch (err) {
        return errorToolResult(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 4. plan_inventory_abc
  server.registerTool(
    'plan_inventory_abc',
    {
      title: 'Plan Inventory ABC & Reorder Points',
      description:
        'Classify SKUs into Pareto A/B/C tiers offline using the 80/95 pre-increment rule with exact BigInt integer-cent cross-multiplication (no floating-point drift), and compute safety stock (buffer days or Z-score service level 90/95/98/99%), reorder points, stockout risk, dead/overstock capital, and recommended PO quantities.',
      inputSchema: {
        items: z
          .array(
            z.object({
              sku: z.string().min(1).max(128).describe('Unique SKU identifier, e.g. "SOLA-SERUM-30ML".'),
              name: z.string().max(200).optional().describe('Optional human-readable product title.'),
              annualRevenueUsd: z.number().min(0).optional().describe('Explicit annual revenue in USD (takes precedence over unitPriceUsd * annualUnits).'),
              unitPriceUsd: z.number().min(0).optional().describe('Selling price per unit in USD (used if annualRevenueUsd is omitted).'),
              unitCostUsd: z.number().min(0).optional().describe('Landed unit COGS in USD (used to value dead stock, overstock, and recommended PO cost).'),
              annualUnits: z.number().min(0).optional().describe('Annual unit demand (used if dailyDemand is omitted: dailyDemand = annualUnits / 365).'),
              dailyDemand: z.number().min(0).optional().describe('Average daily unit demand (overrides annualUnits / 365).'),
              demandStdDev: z.number().min(0).optional().describe('Daily unit demand standard deviation (used when safetyStockMethod="z_score").'),
              leadTimeDays: z.number().min(0).max(365).optional().describe('Supplier replenishment lead time in days (defaults to defaultLeadTimeDays).'),
              onHandUnits: z.number().min(0).optional().describe('Current sellable on-hand inventory units (default 0).'),
              onOrderUnits: z.number().min(0).optional().describe('Open inbound purchase-order units (default 0).'),
              moq: z.number().int().min(1).optional().describe('Supplier minimum order quantity in units (default 1).'),
              bufferDays: z.number().min(0).max(365).optional().describe('Per-SKU safety buffer days override when using buffer_days method.'),
            })
          )
          .min(1)
          .max(5000)
          .describe('Array of 1 to 5,000 SKUs to classify and plan.'),
        aThresholdPct: z
          .number()
          .int()
          .min(1)
          .max(98)
          .default(80)
          .describe('Cumulative pre-increment revenue percentage cutoff for Class A (default 80).'),
        bThresholdPct: z
          .number()
          .int()
          .min(2)
          .max(99)
          .default(95)
          .describe('Cumulative pre-increment revenue percentage cutoff for Class B (default 95; remainder is Class C).'),
        safetyStockMethod: z
          .enum(['buffer_days', 'z_score'])
          .default('buffer_days')
          .describe('"buffer_days" uses ceil(dailyDemand * bufferDays); "z_score" uses ceil(z * demandStdDev * sqrt(leadTimeDays)) when demandStdDev is provided (falls back to buffer_days otherwise).'),
        serviceLevelPct: z
          .union([z.literal(90), z.literal(95), z.literal(98), z.literal(99)])
          .default(95)
          .describe('Cycle service level percentage for Z-score safety stock (90, 95, 98, or 99; default 95).'),
        defaultBufferDays: z
          .number()
          .min(0)
          .max(365)
          .default(7)
          .describe('Default safety buffer in days for SKUs without a per-SKU bufferDays value (default 7).'),
        defaultLeadTimeDays: z
          .number()
          .min(0)
          .max(365)
          .default(14)
          .describe('Default supplier lead time in days when omitted per SKU (default 14).'),
        targetCoverDays: z
          .number()
          .min(1)
          .max(365)
          .default(30)
          .describe('Desired post-receipt days of inventory cover used to size recommended POs (default 30).'),
        overstockDays: z
          .number()
          .min(1)
          .max(1825)
          .default(120)
          .describe('Days-of-supply threshold above which on-hand stock is valued as overstock capital (default 120).'),
      },
      annotations: readOnlyAnnotations('Plan Inventory ABC & Reorder Points'),
    },
    (args) => {
      try {
        return jsonToolResult(planInventoryAbc(args));
      } catch (err) {
        return errorToolResult(err instanceof Error ? err.message : String(err));
      }
    }
  );

  // 5. get_ecommerce_calendar
  server.registerTool(
    'get_ecommerce_calendar',
    {
      title: 'Get 2026-2027 E-Commerce Retail Calendar',
      description:
        'Retrieve verified 2026-2027 e-commerce seasonal peak dates offline (including exact floating US holidays such as Mother\'s Day, Memorial Day, Father\'s Day, Labor Day, Black Friday, and Cyber Monday) with creative kickoff lead dates, optional quarter/year/category filters, and optional RFC-5545 .ics export (CRLF, 75-octet UTF-8-safe folding, individually escaped CATEGORIES).',
      inputSchema: {
        year: z
          .union([z.literal(2026), z.literal(2027), z.literal('both')])
          .default('both')
          .describe('Filter by calendar year: 2026, 2027, or "both" (default "both").'),
        quarter: z
          .enum(['Q1', 'Q2', 'Q3', 'Q4'])
          .optional()
          .describe('Optional retail quarter filter (Q1, Q2, Q3, or Q4).'),
        category: z
          .string()
          .max(64)
          .optional()
          .describe('Optional case-insensitive category substring filter (e.g. "Gifting", "Flash Deals", "Wellness", "Shipping").'),
        priority: z
          .enum(['tier1', 'core', 'milestone'])
          .optional()
          .describe('Optional priority filter: "tier1" (top annual peaks), "core", or "milestone".'),
        leadDays: z
          .number()
          .int()
          .min(1)
          .max(90)
          .optional()
          .describe('Override creative production kickoff lead time in days before each peak date (1-90; defaults to each event\'s standard 14-30d lead time).'),
        includeIcs: z
          .boolean()
          .default(false)
          .describe('When true, includes an RFC-5545 .ics calendar payload in the "ics" response field.'),
        includeKickoffsInIcs: z
          .boolean()
          .default(true)
          .describe('When includeIcs is true, also emit all-day Creative Kickoff VEVENT entries ahead of each peak (default true).'),
      },
      annotations: readOnlyAnnotations('Get 2026-2027 E-Commerce Retail Calendar'),
    },
    (args) => jsonToolResult(getEcommerceCalendar(args))
  );

  // 6. get_ad_safe_zones
  server.registerTool(
    'get_ad_safe_zones',
    {
      title: 'Get Vertical Ad Safe-Zone Bounds',
      description:
        'Return deterministic pixel and ratio safe-zone bounds (canonical 1080x1920 9:16 canvas, scaled to any target resolution) for TikTok In-Feed Ad, TikTok Organic, Instagram Reels, and YouTube Shorts, plus optional overlap checking and shift suggestions for a CTA button or headline rectangle.',
      inputSchema: {
        preset: z
          .enum(['all', 'tiktok-ad', 'tiktok-organic', 'instagram-reels', 'youtube-shorts'])
          .default('all')
          .describe('Platform safe-zone preset to return, or "all" (which also returns the cross-platform universalSafeRect intersection).'),
        canvasWidth: z
          .number()
          .int()
          .min(100)
          .max(8192)
          .default(1080)
          .describe('Target canvas width in pixels (default 1080).'),
        canvasHeight: z
          .number()
          .int()
          .min(100)
          .max(8192)
          .default(1920)
          .describe('Target canvas height in pixels (default 1920).'),
        checkRect: z
          .object({
            x: z.number().describe('Left X coordinate of the element in pixels from canvas top-left.'),
            y: z.number().describe('Top Y coordinate of the element in pixels from canvas top-left.'),
            width: z.number().positive().describe('Element width in pixels.'),
            height: z.number().positive().describe('Element height in pixels.'),
            label: z.string().max(80).optional().describe('Optional element label, e.g. "Shop Now CTA".'),
          })
          .optional()
          .describe('Optional rectangle to test for canvas overflow, danger HUD overlap, or inner caution-zone encroachment.'),
      },
      annotations: readOnlyAnnotations('Get Vertical Ad Safe-Zone Bounds'),
    },
    (args) => jsonToolResult(getAdSafeZones(args))
  );

  return server;
}
