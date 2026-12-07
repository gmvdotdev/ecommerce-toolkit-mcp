#!/usr/bin/env node

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createEcommerceToolkitServer, SERVER_NAME, SERVER_VERSION } from '../src/server.mjs';

function printHelp() {
  process.stdout.write(`${SERVER_NAME} v${SERVER_VERSION} — Offline, zero-network e-commerce MCP server (stdio)

Usage:
  gmv-ecommerce-toolkit-mcp            Start MCP server over stdio (reads stdin, writes stdout)
  gmv-ecommerce-toolkit-mcp --version  Print version and exit
  gmv-ecommerce-toolkit-mcp --help     Show this help message and exit

Tools (6 local, read-only, deterministic, zero network calls):
  - validate_gtin            Single or bulk GS1 Mod-10 GTIN check-digit validation/calculation
  - check_product_schema     Schema.org Product / Offer JSON-LD validator
  - audit_shopping_feed      Google Merchant Center & Meta Commerce CSV/TSV feed auditor
  - plan_inventory_abc       Exact integer-cent Pareto ABC + safety stock & reorder planner
  - get_ecommerce_calendar   2026-2027 retail peak calendar + RFC-5545 (.ics) generator
  - get_ad_safe_zones        9:16 vertical ad safe-zone bounds & CTA overlap checker

Interactive web versions: https://gmv.dev/free-tools
Repository:               https://github.com/gmvdotdev/ecommerce-toolkit-mcp
`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && (args[0] === '-h' || args[0] === '--help')) {
    printHelp();
    return;
  }
  if (args.length === 1 && (args[0] === '-v' || args[0] === '--version')) {
    process.stdout.write(`${SERVER_NAME} v${SERVER_VERSION}\n`);
    return;
  }
  if (args.length > 0) {
    process.stderr.write(`Unknown argument(s): ${args.join(' ')}\nRun "${SERVER_NAME} --help" for usage.\n`);
    process.exit(2);
  }

  process.stdout.on('error', (err) => {
    if (err && err.code === 'EPIPE') {
      process.exit(0);
    }
  });

  const server = createEcommerceToolkitServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);

  const shutdown = async () => {
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`[${SERVER_NAME}] Fatal error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
