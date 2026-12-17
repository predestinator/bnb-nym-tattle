import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceKm, rttFloorMs } from '../src/floor.mjs';
import { latencyTable, renderMarkdown } from '../src/report.mjs';
import { renderHtml } from '../src/page.mjs';
import { privateKeyToAccount } from 'viem/accounts';
import { pay } from '../src/agent.mjs';

test('distance from Goa to San Francisco is about 13,800 km', () => {
  const km = distanceKm({ lat: 15.5915, lon: 73.809 }, { lat: 37.7621, lon: -122.3971 });
  assert.ok(km > 13500 && km < 14100, `got ${km}`);
});

test('round trip floor grows with distance', () => {
  assert.equal(Math.round(rttFloorMs(0)), 0);
  assert.ok(rttFloorMs(1000) > 9 && rttFloorMs(1000) < 10.5);
});

test('latency table takes the median of successful runs', () => {
  const s = [
    { flow: 'a', host: 'h', route: 'direct', ok: true, ms: 30 },
    { flow: 'a', host: 'h', route: 'direct', ok: true, ms: 10 },
    { flow: 'a', host: 'h', route: 'direct', ok: true, ms: 20 },
    { flow: 'a', host: 'h', route: 'mixnet', ok: false, ms: 5, error: 'down' },
  ];
  const [row] = latencyTable(s);
  assert.equal(row.direct, 20);
  assert.equal(row.mixnet, null);
  assert.deepEqual(row.mixnetErrors, ['down']);
});

const sample = {
  startedAt: 't0', finishedAt: 't1', node: 'v24',
  tunnel: { ready: false, attempts: 2, setupMs: 2500, error: 'gateway closed', gateway: 'gw.example', setupConnections: [] },
  flows: [{ flow: 'rpc eth_blockNumber', host: 'rpc.example', route: 'mixnet', calls: 1, failed: 1, reason: '' }],
  echo: { mixnet: [], direct: [{ url: 'https://api.ipify.org', ip: '104.28.218.9' }], result: 'not-measured', note: 'tunnel down' },
  latency: [{ flow: 'rpc eth_blockNumber', host: 'rpc.example', mixnet: null, mixnetRuns: 0, direct: 25, directRuns: 3 }],
  floors: [],
  tripwire: { tunnelHosts: [], bypasses: [], blocked: [{ host: 'rpc.example', port: 443, phase: 'app' }], diagnostics: [], udp: [] },
  payment: null,
};

test('markdown masks the direct IP and says the mixnet IP was not measured', () => {
  const md = renderMarkdown(sample);
  assert.ok(md.includes('104.28.218.x'));
  assert.ok(!md.includes('104.28.218.9'));
  assert.ok(md.includes('NOT MEASURED'));
  assert.ok(!md.includes('\u2014'));
});

test('page renders the report and the latency chart', () => {
  const html = renderHtml(sample);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('tunnel down'));
  assert.ok(html.includes('<svg'));
  assert.ok(!html.includes('104.28.218.9'));
});

test('payment signs locally and sends only through the routed RPC', async () => {
  const { install, tripwire, setPhase } = await import('../src/tripwire.mjs');
  const { useRoute } = await import('../src/net.mjs');
  install();
  setPhase('baseline');
  useRoute('direct');
  const before = tripwire.log.length;
  const key = '0x' + '11'.repeat(32);
  const r = await pay({ key, to: '0x000000000000000000000000000000000000dEaD', amountBnb: '0.0001' });
  assert.equal(r.from, privateKeyToAccount(key).address);
  assert.equal(r.steps.find((s) => s.name === 'chain id').value, 97);
  const hosts = new Set(tripwire.log.slice(before).map((e) => e.host));
  assert.deepEqual([...hosts], ['bsc-testnet-rpc.publicnode.com']);
  // The demo wallet holds no tBNB, so the node refuses the broadcast.
  assert.match(r.sendError ?? '', /insufficient funds/);
});
