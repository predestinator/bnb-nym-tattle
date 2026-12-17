#!/usr/bin/env node
import { writeFileSync, mkdirSync } from 'node:fs';
import { setupMixTunnel, getTunnelState } from '@nymproject/mix-fetch';
import { install, tripwire, setPhase, arm, disarm } from './tripwire.mjs';
import { flows, useRoute, shortError } from './net.mjs';
import { watch, price, pay, loadKey } from './agent.mjs';
import { firstEcho, directEchoSamples } from './echo.mjs';
import { floorFor } from './floor.mjs';
import { collect, latencyTable, renderMarkdown } from './report.mjs';
import { renderHtml } from './page.mjs';
import { RPC_URL, PRICE_URL } from './config.mjs';

install();

const args = process.argv.slice(2);
const cmd = args[0] ?? 'help';
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

const WATCH = opt('address', '0xf53aB702e6ebcd64543BBB2530C14CD5c5c61eC0');
const PAY_TO = opt('to', '0x000000000000000000000000000000000000dEaD');
const RUNS = Number(opt('runs', 3));
const ATTEMPTS = Number(opt('attempts', 2));

const tunnel = { ready: false, attempts: 0, setupMs: 0, error: null, gateway: null, setupConnections: [] };

async function connectTunnel() {
  setPhase('setup');
  const t0 = Date.now();
  for (let i = 1; i <= ATTEMPTS; i++) {
    tunnel.attempts = i;
    try {
      await setupMixTunnel();
      const state = await getTunnelState();
      tunnel.ready = state.state === 'ready';
      break;
    } catch (e) {
      tunnel.error = shortError(e).replace(/gateway client error \([1-9A-HJ-NP-Za-km-z]{32,44}\)/, 'gateway client error');
      console.log(`tunnel attempt ${i} failed: ${tunnel.error}`);
    }
  }
  tunnel.setupMs = Date.now() - t0;
  tunnel.setupConnections = tripwire.log
    .filter((e) => e.via === 'connect' && e.phase === 'setup')
    .map((e) => ({ host: e.host, port: e.port }));
  const gws = [...new Set(tunnel.setupConnections.filter((c) => c.port !== 443).map((c) => c.host))];
  tunnel.gateways = gws;
  tunnel.gateway = gws.join(', ') || null;
  console.log(tunnel.ready ? `tunnel ready in ${tunnel.setupMs} ms` : 'tunnel not available, app flows will fail closed');
}

async function runAgent() {
  const out = {};
  try {
    out.watch = await watch(WATCH);
    console.log('watch', JSON.stringify(out.watch));
  } catch (e) {
    console.log('watch failed:', shortError(e));
  }
  try {
    out.priceUsd = await price();
    console.log('price', out.priceUsd, 'USD');
  } catch (e) {
    console.log('price failed:', shortError(e));
  }
  if (cmd === 'report' || cmd === 'pay') {
    try {
      out.payment = await pay({ key: loadKey(), to: PAY_TO, amountBnb: opt('amount', '0.0001') });
      out.payment.route = tunnel.ready ? 'mixnet' : 'mixnet (tunnel down)';
      console.log('payment', out.payment.hash ?? out.payment.sendError);
    } catch (e) {
      out.payment = { from: '', to: PAY_TO, amountBnb: opt('amount', '0.0001'), route: tunnel.ready ? 'mixnet' : 'mixnet (tunnel down)', steps: [{ name: 'stopped', value: shortError(e) }] };
      console.log('payment stopped:', shortError(e));
    }
  }
  return out;
}

async function bypassDemo() {
  console.log('bypass demo: calling the native fetch for the RPC, as a careless dependency would');
  try {
    await fetch(RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' });
    console.log('bypass demo: the request went out');
  } catch (e) {
    console.log('bypass demo:', shortError(e));
  }
  console.log('bypass demo: opening a raw socket to the price API host');
  const net = await import('node:net');
  await new Promise((done) => {
    const s = net.connect(443, 'api.coingecko.com');
    s.on('error', (e) => { console.log('bypass demo:', e.message); done(); });
    s.on('connect', () => { console.log('bypass demo: socket opened'); s.destroy(); done(); });
  });
}

const LATENCY_FLOWS = [
  ['rpc eth_blockNumber', async () => {
    const { rpc } = await import('./net.mjs');
    await rpc('rpc eth_blockNumber', 'eth_blockNumber');
  }],
  ['rpc eth_getBalance', async () => {
    const { rpc } = await import('./net.mjs');
    await rpc('rpc eth_getBalance', 'eth_getBalance', [WATCH, 'latest']);
  }],
  ['price CoinGecko BNB/USD', () => price()],
];

async function latency(route) {
  useRoute(route);
  const before = flows.length;
  for (let i = 0; i < RUNS; i++) {
    for (const [name, fn] of LATENCY_FLOWS) {
      try { await fn(); } catch { /* recorded by request() */ }
    }
  }
  // route stays as the caller set it
  return flows.slice(before).filter((f) => LATENCY_FLOWS.some(([n]) => n === f.flow));
}

async function main() {
  if (cmd === 'help') {
    console.log('usage: node src/cli.mjs <watch|pay|report|bypass> [--address 0x..] [--to 0x..] [--runs 3]');
    return 0;
  }
  const startedAt = new Date().toISOString();
  await connectTunnel();
  arm();

  if (cmd === 'bypass') {
    await bypassDemo();
    return tripwire.log.filter((e) => e.blocked).length >= 2 ? 0 : 1;
  }

  const agent = await runAgent();
  if (cmd !== 'report') return 0;

  // Source IP through the mixnet, while the tripwire is armed.
  // route stays as the caller set it
  const mixEcho = tunnel.ready ? await firstEcho('echo mixnet') : { attempts: [] };

  // Mixnet latency for the timed flows.
  const samples = [];
  if (tunnel.ready) samples.push(...await latency('mixnet'));
  else console.log('skipping mixnet latency: tunnel down');

  // Deliberate bypass attempts, which the tripwire should refuse.
  await bypassDemo();

  // Floors need DNS and geo lookups. They go through the mixnet when it is up.
  const floors = [];
  if (tunnel.ready) {
    for (const host of [new URL(RPC_URL).host, new URL(PRICE_URL).host]) floors.push(await floorFor(host));
  }

  // If the tunnel is down the payment never left the mixnet path. Run it on the
  // direct route afterwards so the chain side is still shown, labelled as such.
  let directAgent = null;
  if (!tunnel.ready && !agent.payment?.hash) directAgent = true;

  // Direct baselines run last, in their own phase, so they cannot hide a leak
  // on a kept-alive socket.
  disarm();
  setPhase('baseline');
  useRoute('direct');
  const dirEcho = await firstEcho('echo direct');
  const sampleService = dirEcho.url ?? 'https://api.ipify.org';
  const directSamples = await directEchoSamples(sampleService, 5);
  useRoute('direct');
  samples.push(...await latency('direct'));
  if (!floors.length) {
    for (const host of [new URL(RPC_URL).host, new URL(PRICE_URL).host]) floors.push(await floorFor(host));
  }
  if (directAgent) {
    const d = {};
    try { d.watch = await watch(WATCH); } catch (e) { console.log('direct watch failed:', shortError(e)); }
    try { d.priceUsd = await price(); } catch (e) { console.log('direct price failed:', shortError(e)); }
    try {
      d.payment = await pay({ key: loadKey(), to: PAY_TO, amountBnb: opt('amount', '0.0001') });
      d.payment.route = 'direct (tunnel down, baseline phase)';
      console.log('direct payment', d.payment.hash ?? d.payment.sendError);
    } catch (e) {
      console.log('direct payment stopped:', shortError(e));
    }
    Object.assign(agent, { watch: agent.watch ?? d.watch, priceUsd: agent.priceUsd ?? d.priceUsd, payment: d.payment ?? agent.payment });
  }
  // route stays as the caller set it

  let result = 'not-measured';
  let note = '';
  if (mixEcho.ip && dirEcho.ip) {
    result = mixEcho.ip !== dirEcho.ip ? 'pass' : 'fail';
  } else if (!tunnel.ready) {
    note = 'The mixnet path could not be measured because the tunnel did not come up, so there is no mixnet address to compare.';
  } else {
    note = 'No echo service answered on one of the paths.';
  }

  const report = collect({
    startedAt,
    tunnel,
    echo: { mixnet: mixEcho.attempts, direct: dirEcho.attempts, result, note, directSamples, sampleService },
    latency: latencyTable(samples),
    floors,
    ...agent,
  });

  mkdirSync('report', { recursive: true });
  writeFileSync('report/report.json', JSON.stringify(report, null, 2));
  writeFileSync('report/routing-report.md', renderMarkdown(report));
  writeFileSync('report/index.html', renderHtml(report));
  console.log('wrote report/report.json, report/routing-report.md, report/index.html');
  return 0;
}

main().then((code) => process.exit(code), (e) => { console.error(e); process.exit(1); });
