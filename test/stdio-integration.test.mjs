import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const BIN_PATH = resolve(__dirname, '../bin/ecommerce-toolkit-mcp.mjs');

function runMcpSession(messages) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [BIN_PATH], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`MCP server timed out. stderr: ${stderr}`));
    }, 10_000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`MCP server exited with code ${code}. stderr: ${stderr}`));
        return;
      }
      const parsed = stdout
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      resolvePromise({ responses: parsed, stderr });
    });

    for (const msg of messages) {
      child.stdin.write(`${JSON.stringify(msg)}\n`);
    }
    child.stdin.end();
  });
}

describe('MCP CLI & stdio JSON-RPC integration', () => {
  it('supports --version, --help, and rejects unknown flags', () => {
    const ver = spawnSync(process.execPath, [BIN_PATH, '--version'], { encoding: 'utf8' });
    assert.equal(ver.status, 0);
    assert.match(ver.stdout, /gmv-ecommerce-toolkit-mcp v\d+\.\d+\.\d+/);

    const help = spawnSync(process.execPath, [BIN_PATH, '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.match(help.stdout, /validate_gtin/);

    const bad = spawnSync(process.execPath, [BIN_PATH, '--invalid-flag'], { encoding: 'utf8' });
    assert.equal(bad.status, 2);
  });

  it('completes initialize, tools/list, and tools/call for all 6 tools over stdio', async () => {
    const { responses } = await runMcpSession([
      {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'integration-test', version: '1.0.0' },
        },
      },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'validate_gtin', arguments: { codes: ['0012345678905', '00000000'] } },
      },
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'check_product_schema',
          arguments: {
            jsonLd: {
              '@context': 'https://schema.org',
              '@type': 'Product',
              name: 'Demo Mug',
              image: 'https://example.com/mug.png',
              offers: {
                '@type': 'Offer',
                price: 18,
                priceCurrency: 'USD',
                availability: 'https://schema.org/InStock',
              },
            },
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'audit_shopping_feed',
          arguments: {
            platform: 'both',
            feedText:
              'id,title,description,link,image_link,availability,price,condition,brand,gtin\n' +
              'MUG-1,Insulated Mug,Double-wall stainless steel insulated coffee mug 12oz.,https://example.com/mug,https://example.com/mug.jpg,in stock,18.00 USD,new,DEMO,0012345678905\n',
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 6,
        method: 'tools/call',
        params: {
          name: 'plan_inventory_abc',
          arguments: {
            items: [
              { sku: 'A1', annualRevenueUsd: 4.52, dailyDemand: 2, onHandUnits: 20, unitCostUsd: 1 },
              { sku: 'B1', annualRevenueUsd: 1.13, dailyDemand: 1, onHandUnits: 20, unitCostUsd: 1 },
            ],
          },
        },
      },
      {
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/call',
        params: {
          name: 'get_ecommerce_calendar',
          arguments: { year: 2026, quarter: 'Q2', includeIcs: true },
        },
      },
      {
        jsonrpc: '2.0',
        id: 8,
        method: 'tools/call',
        params: {
          name: 'get_ad_safe_zones',
          arguments: {
            preset: 'tiktok-ad',
            checkRect: { x: 100, y: 1500, width: 400, height: 100, label: 'CTA' },
          },
        },
      },
    ]);

    const byId = new Map(responses.map((r) => [r.id, r]));
    assert.equal(responses.length, 8);

    // 1. initialize
    assert.equal(byId.get(1).result.serverInfo.name, 'gmv-ecommerce-toolkit-mcp');

    // 2. tools/list + annotations
    const tools = byId.get(2).result.tools;
    assert.equal(tools.length, 6);
    for (const tool of tools) {
      assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} readOnlyHint`);
      assert.equal(tool.annotations?.destructiveHint, false, `${tool.name} destructiveHint`);
      assert.equal(tool.annotations?.idempotentHint, true, `${tool.name} idempotentHint`);
      assert.equal(tool.annotations?.openWorldHint, false, `${tool.name} openWorldHint`);
    }

    // 3..8 tools/call outputs
    const gtin = JSON.parse(byId.get(3).result.content[0].text);
    assert.equal(gtin.validCount, 1);
    assert.equal(gtin.results[1].expectedCheckDigit, null);

    const schema = JSON.parse(byId.get(4).result.content[0].text);
    assert.equal(schema.valid, true);
    assert.equal(schema.eligibleForMerchantListing, true);

    const feed = JSON.parse(byId.get(5).result.content[0].text);
    assert.equal(feed.summary.approvalScore, 100);

    const abc = JSON.parse(byId.get(6).result.content[0].text);
    assert.equal(abc.items[0].abcClass, 'A');
    assert.equal(abc.items[1].abcClass, 'B');

    const cal = JSON.parse(byId.get(7).result.content[0].text);
    assert.ok(cal.events.some((e) => e.id === 'fathers-day' && e.peakDate === '2026-06-21'));
    assert.ok(cal.ics.includes('BEGIN:VCALENDAR\r\n'));

    const zones = JSON.parse(byId.get(8).result.content[0].text);
    assert.equal(zones.presets[0].rectCheck.status, 'danger');
  });
});
