# GMV E-Commerce Toolkit MCP Server (Offline)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/gmvdotdev/ecommerce-toolkit-mcp/blob/main/LICENSE)
[![gmvdotdev/ecommerce-toolkit-mcp MCP server](https://glama.ai/mcp/servers/gmvdotdev/ecommerce-toolkit-mcp/badges/score.svg)](https://glama.ai/mcp/servers/gmvdotdev/ecommerce-toolkit-mcp)
[![Network: Zero / Offline](https://img.shields.io/badge/Network-100%25_Offline-10B981.svg)](#offline--security-guarantees)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org/)
[![MCP: stdio](https://img.shields.io/badge/MCP-Stdio_Local_Server-111827.svg)](#quick-start)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-gmvdotdev-ecommerce-toolkit-mcp-41f0f711/badge.svg)](https://www.tensorblock.co/mcp/servers/github-gmvdotdev-ecommerce-toolkit-mcp-41f0f711)


A **100% local, offline, zero-network** MIT-licensed [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server implementing **6 deterministic e-commerce utilities** directly from source — built with the official `@modelcontextprotocol/sdk` and `zod` over `StdioServerTransport`.

- **Runs 100% from source — zero remote forwarding:** Every tool executes purely in local memory with zero `fetch()` calls, zero HTTP/socket imports, zero API keys, and zero external requests (verified in CI with `docker run --network=none`).
- **Strictly read-only & idempotent:** All 6 tools declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`.
- **Interactive web versions:** Prefer a browser UI? Try the interactive calculators at **[gmv.dev/free-tools](https://gmv.dev/free-tools)**.

[Interactive Free Tools (`gmv.dev/free-tools`)](https://gmv.dev/free-tools) · [Hosted Catalog MCP (`gmv.dev/mcp`)](https://gmv.dev/mcp) · [Open Agent Skills (`gmvdotdev/skills`)](https://github.com/gmvdotdev/skills)

---

## Tools (6 Local, Offline, Read-Only)

| Tool | Purpose | Key Inputs | Key Outputs |
| --- | --- | --- | --- |
| **`validate_gtin`** | Single or bulk GS1 Mod-10 check-digit verification (`GTIN-8`, `GTIN-12` UPC-A, `GTIN-13` EAN-13, `GTIN-14` ITF-14) or payload check-digit calculation (`7/11/12/13` digits). Rejects all-zero placeholders (`expectedCheckDigit: null`) and flags GS1 restricted-circulation prefixes. | `code` or `codes` (up to 1,000), `mode` (`"auto"` \| `"validate"` \| `"compute"`) | `validCount`, `invalidCount`, `formatCounts`, per-code `valid`, `format`, `actualCheckDigit`, `expectedCheckDigit`, `correctedCode`, `notes` |
| **`check_product_schema`** | Validates Schema.org `Product` / `Offer` / `AggregateOffer` JSON-LD (raw JSON string, `<script type="application/ld+json">` HTML snippet, or object; supports `@graph` & `ProductGroup.hasVariant`) for Google Rich Results & Merchant Listings. | `jsonLd` (string ≤ 512 KB, object, or array) | `valid`, `eligibleForRichResults`, `eligibleForMerchantListing`, `score` (`0–100`), `errors`, `warnings`, `passes` |
| **`audit_shopping_feed`** | Parses RFC-4180 CSV/TSV/semicolon feeds (`Object.create(null)` prototype-safe, max `5 MB` / `10,000` rows) and audits against Google Merchant Center and/or Meta Commerce rules (required columns, duplicate IDs, `150`/`200` title caps, ALL-CAPS/promo text, ISO-4217 price, canonical availability, HTTPS non-SVG images, `identifier_exists`, bulk GS1 GTIN check). | `feedText`, `platform` (`"google"` \| `"meta"` \| `"both"`), `delimiter` (`"auto"` \| `","` \| `"\t"` \| `";"`), `maxIssues` (`1–500`) | `approvalScore` (`0–100`), `missingHeaders`, `summary`, `ruleCounts`, `issues` |
| **`plan_inventory_abc`** | Deterministic Pareto ABC classification (`80/95` pre-increment rule using **exact `BigInt` integer-cent cross-multiplication**, avoiding floating-point boundary bugs such as `$4.52 + $1.13 = $5.65`) plus safety stock (`buffer_days` or Z-score `90/95/98/99%`), reorder points, stockout risk, dead/overstock capital, and MOQ-aware PO quantities. | `items` (`1–5,000` SKUs), `aThresholdPct`, `bThresholdPct`, `safetyStockMethod`, `serviceLevelPct`, `defaultLeadTimeDays`, `targetCoverDays`, `overstockDays` | `summary` (class counts/revenue shares, risk counts, dead/overstock capital, PO cost), per-SKU `abcClass`, `safetyStockUnits`, `reorderPointUnits`, `stockoutRisk`, `recommendedPoUnits` |
| **`get_ecommerce_calendar`** | Verified **2026–2027** e-commerce seasonal peak dates (including exact floating US holidays: Mother's Day, Memorial Day, Father's Day, Labor Day, Black Friday, Cyber Monday, plus Prime Day, 11.11, Valentine's, Halloween, Q4 Shipping Cutoff), creative kickoff dates, and optional **RFC-5545 `.ics`** export (CRLF, UTF-8-safe 75-octet folding, individually escaped `CATEGORIES`). | `year` (`2026` \| `2027` \| `"both"`), `quarter`, `category`, `priority`, `leadDays` (`1–90`), `includeIcs`, `includeKickoffsInIcs` | `count`, `events[]` (with `peakDate` & `creativeKickoffDate`), optional RFC-5545 `ics` string |
| **`get_ad_safe_zones`** | Pixel and ratio safe-zone bounds (`1080×1920` reference canvas, scalable to any resolution) for **TikTok In-Feed Ad**, **TikTok Organic**, **Instagram Reels**, and **YouTube Shorts**, cross-platform `universalSafeRect` intersection, and optional CTA/overlay rectangle overlap check. | `preset`, `canvasWidth`, `canvasHeight`, optional `checkRect` (`{ x, y, width, height, label? }`) | `presets[]` (`marginsPx`, `marginsRatio`, `safeRect`, `cautionRect`, `hudNotes`, `rectCheck` with `status`, `dangerOverlapPx`, `suggestedShiftPx`), `universalSafeRect` |

---

## Quick Start

### Run locally from source (Node.js >= 20)

```bash
git clone https://github.com/gmvdotdev/ecommerce-toolkit-mcp.git
cd ecommerce-toolkit-mcp
npm ci --omit=dev

# Verify CLI & version
node bin/ecommerce-toolkit-mcp.mjs --version
node bin/ecommerce-toolkit-mcp.mjs --help
```

### Run offline in Docker (`--network=none`)

```bash
docker build -t gmv-ecommerce-toolkit-mcp .

printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke","version":"1.0.0"}}}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n' \
  | docker run --rm -i --network=none gmv-ecommerce-toolkit-mcp
```

---

## Client Configuration

Replace `/path/to/ecommerce-toolkit-mcp` with your cloned folder path.

### Claude Code

```bash
claude mcp add --transport stdio --scope user ecommerce-toolkit -- node /path/to/ecommerce-toolkit-mcp/bin/ecommerce-toolkit-mcp.mjs
```

### Claude Desktop (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "ecommerce-toolkit": {
      "command": "node",
      "args": ["/path/to/ecommerce-toolkit-mcp/bin/ecommerce-toolkit-mcp.mjs"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "ecommerce-toolkit": {
      "command": "node",
      "args": ["/path/to/ecommerce-toolkit-mcp/bin/ecommerce-toolkit-mcp.mjs"]
    }
  }
}
```

### VS Code (`.vscode/mcp.json`)

```json
{
  "servers": {
    "ecommerce-toolkit": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/ecommerce-toolkit-mcp/bin/ecommerce-toolkit-mcp.mjs"]
    }
  }
}
```

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.ecommerce-toolkit]
command = "node"
args = ["/path/to/ecommerce-toolkit-mcp/bin/ecommerce-toolkit-mcp.mjs"]
```

### Docker (`stdio` with network disabled)

```json
{
  "mcpServers": {
    "ecommerce-toolkit": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "--network=none", "gmv-ecommerce-toolkit-mcp"]
    }
  }
}
```

---

## Example Tool Calls

### `validate_gtin`

```json
{
  "codes": ["0012345678905", "00000000", "9638507"]
}
```

Returns `valid: true` for `0012345678905` (`GTIN-13`), `valid: false` with `expectedCheckDigit: null` for `00000000`, and computed check digit `"4"` (`96385074`, `GTIN-8`) for payload `9638507`.

### `plan_inventory_abc`

```json
{
  "items": [
    { "sku": "SKU-A", "annualRevenueUsd": 4.52, "dailyDemand": 1, "onHandUnits": 50, "unitCostUsd": 1 },
    { "sku": "SKU-B", "annualRevenueUsd": 1.13, "dailyDemand": 1, "onHandUnits": 50, "unitCostUsd": 1 }
  ]
}
```

Returns `SKU-A` as Class `A` and `SKU-B` as Class `B` (using exact `BigInt` integer-cent comparison `452 * 100 === 565 * 80`, immune to `4.52 / 5.65 = 0.7999999999999999` float drift).

### `get_ad_safe_zones`

```json
{
  "preset": "tiktok-ad",
  "checkRect": { "x": 200, "y": 1400, "width": 760, "height": 120, "label": "Shop Now CTA" }
}
```

Returns `status: "danger"`, `dangerOverlapPx: { top: 0, bottom: 60, left: 0, right: 40 }`, and `suggestedShiftPx: { dx: -40, dy: -60 }`.

---

## Offline & Security Guarantees

- **Zero network access:** Source files never import `node:http`, `node:https`, `node:net`, `node:tls`, `node:dns`, `node:dgram`, or `node:child_process`, and never call `fetch()`. Enforced automatically on every push in `.github/workflows/ci.yml`.
- **Prototype-safe CSV/TSV parser:** Every parsed feed row is stored on `Object.create(null)` using `Object.defineProperty`, preventing prototype pollution from headers like `constructor`, `__proto__`, or `prototype`.
- **Strict input caps:** Shopping feeds capped at `5 MB` / `10,000` rows; JSON-LD capped at `512 KB`; GTIN batches capped at `1,000` codes; inventory ABC batches capped at `5,000` SKUs.
- **Hardened container:** `Dockerfile` runs on `node:22-alpine` as non-root `USER node` with `npm ci --omit=dev --ignore-scripts`.

---

## Development & Testing

```bash
npm ci --ignore-scripts
npm run check
npm test
```

Runs Node's built-in test runner (`node --test`) across unit tests (`test/tools.test.mjs`) and a full spawned stdio MCP JSON-RPC integration suite (`test/stdio-integration.test.mjs`).

---

## Inspect on Glama

You can inspect and try **`gmvdotdev/ecommerce-toolkit-mcp`** on its [Glama MCP server listing](https://glama.ai/mcp/servers/gmvdotdev/ecommerce-toolkit-mcp) before installing it locally:

- browse all 6 tool definitions and check the live quality and maintenance score
- test the containerized server online using [MCP Inspector](https://glama.ai/mcp/inspector)

---

## Related Open-Source Resources from GMV

- **[gmv.dev/free-tools](https://gmv.dev/free-tools)** — Interactive browser UIs for these e-commerce utilities
- **[gmv.dev/mcp](https://gmv.dev/mcp)** — Free hosted remote MCP server (`https://mcp.gmv.dev`, `dev.gmv/gmv-mcp`) for querying 373+ verified e-commerce AI tools & pricing
- **[github.com/gmvdotdev/skills](https://github.com/gmvdotdev/skills)** — 28 MIT-licensed, read-only e-commerce Agent Skills
- **[github.com/gmvdotdev/dtc-product-pack](https://github.com/gmvdotdev/dtc-product-pack)** — 12 CC0-1.0 transparent `1200×1200` RGBA product cutout PNGs

---

## License

[MIT](LICENSE) © 2026 GMV (gmv.dev)
