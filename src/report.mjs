import { tripwire, bypasses, blocked } from './tripwire.mjs';
import { flows } from './net.mjs';

// Masked addresses get a letter so two different addresses that share a prefix
// still read as different in the report.
const labels = new Map();
const mask = (ip) => {
  if (!ip) return ip;
  if (!labels.has(ip)) labels.set(ip, String.fromCharCode(65 + labels.size));
  const tag = ` (address ${labels.get(ip)})`;
  if (ip.includes(':')) return ip.split(':').slice(0, 3).join(':') + ':...' + tag;
  return ip.split('.').slice(0, 3).join('.') + '.x' + tag;
};

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

export function latencyTable(samples) {
  const names = [...new Set(samples.map((s) => s.flow))];
  return names.map((flow) => {
    const pick = (route) => samples.filter((s) => s.flow === flow && s.route === route);
    const mix = pick('mixnet');
    const dir = pick('direct');
    return {
      flow,
      host: (mix[0] ?? dir[0]).host,
      mixnet: median(mix.filter((s) => s.ok).map((s) => s.ms)),
      mixnetRuns: mix.length,
      mixnetErrors: mix.filter((s) => !s.ok).map((s) => s.error),
      direct: median(dir.filter((s) => s.ok).map((s) => s.ms)),
      directRuns: dir.length,
    };
  });
}

export function flowTable(tunnel) {
  const rows = [];
  const seen = new Map();
  for (const f of flows) {
    const key = `${f.flow}|${f.route}`;
    if (!seen.has(key)) {
      seen.set(key, { flow: f.flow, host: f.host, route: f.route, calls: 0, failed: 0 });
      rows.push(seen.get(key));
    }
    const r = seen.get(key);
    r.calls++;
    if (!f.ok) r.failed++;
  }
  for (const r of rows) {
    r.reason = r.route === 'mixnet' ? '' : (tunnel.ready ? baselineReason(r.flow) : clearnetReason(r.flow));
  }
  rows.push({
    flow: 'nym-api topology and entry gateway list',
    host: 'validator.nymtech.net',
    route: 'clearnet',
    calls: tunnel.setupConnections.filter((c) => c.host === 'validator.nymtech.net').length,
    reason: 'The tunnel itself. The client needs the network topology before it can send a packet into the mixnet.',
  });
  rows.push({
    flow: 'entry gateway connection (WebSocket)',
    host: tunnel.gateway ?? '(gateway chosen by the client)',
    route: 'clearnet',
    calls: tunnel.setupConnections.filter((c) => c.host !== 'validator.nymtech.net').length,
    reason: 'The tunnel itself. This connection carries the mixnet packets. The gateway sees the client IP, not the destinations.',
  });
  rows.push({
    flow: 'operating system DNS lookups',
    host: 'local resolver, then the egress proxy',
    route: 'clearnet',
    calls: null,
    reason: 'Lookups for the nym-api and gateway names happen before any tunnel exists. Lookups for app destinations run inside the tunnel through DNS over HTTPS.',
  });
  return rows;
}

function clearnetReason(flow) {
  if (flow.startsWith('dns ') || flow.startsWith('geo ')) return 'Lookups for the light floor, run direct in the baseline phase because the tunnel was down.';
  if (/^(rpc|price|pay|echo)/.test(flow)) return 'Direct run of an app flow in the baseline phase, because the tunnel was down. Listed so the clearnet use is visible.';
  return 'Direct baseline for the latency comparison, run in the baseline phase after the app flows.';
}

function baselineReason(flow) {
  if (flow.startsWith('echo')) return 'Direct baseline for the source IP check.';
  return 'Direct baseline for the latency comparison, run in the baseline phase after the app flows.';
}

export function collect({ tunnel, echo, latency, floors, payment, watch, priceUsd, startedAt }) {
  const diag = tripwire.log.filter((e) => e.via === 'diagnostics');
  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    node: process.version,
    tunnel,
    flows: flowTable(tunnel),
    echo,
    latency,
    floors,
    payment,
    watch,
    priceUsd,
    tripwire: {
      tunnelHosts: [...tripwire.tunnelHosts],
      bypasses: bypasses(),
      blocked: blocked(),
      diagnostics: diag,
      udp: tripwire.log.filter((e) => e.via.startsWith('udp')),
    },
    rawFlows: flows,
  };
}

export function renderMarkdown(r, { redactIps = true } = {}) {
  const ip = (x) => (redactIps ? mask(x) : x);
  const L = [];
  const t = r.tunnel;
  L.push('# Tattle routing report', '');
  L.push(`Run started ${r.startedAt}, finished ${r.finishedAt}. Node ${r.node}.`, '');
  if (t.ready) {
    L.push(`The Nym tunnel came up in ${t.setupMs} ms through gateway ${t.gateway}.`);
  } else {
    L.push(`The Nym tunnel did not come up. Setup failed after ${t.setupMs} ms: ${t.error}`);
    L.push('', `Attempts: ${t.attempts}. Each attempt reached the nym-api and opened a WebSocket to an entry gateway, and each gateway closed it during registration.`);
  }
  L.push('');

  L.push('## 1. Outbound flows', '');
  L.push('| Flow | Host | Route | Calls | Failed | Reason for clearnet |');
  L.push('|---|---|---|---|---|---|');
  for (const f of r.flows) {
    L.push(`| ${f.flow} | ${f.host} | ${f.route} | ${f.calls ?? ''} | ${f.failed ?? ''} | ${f.reason ?? ''} |`);
  }
  L.push('');

  L.push('## 2. Source IP seen by an echo service', '');
  L.push('| Echo service | Mixnet | Direct |', '|---|---|---|');
  const services = new Set([...r.echo.mixnet.map((a) => a.url), ...r.echo.direct.map((a) => a.url)]);
  for (const url of services) {
    const m = r.echo.mixnet.find((a) => a.url === url);
    const d = r.echo.direct.find((a) => a.url === url);
    L.push(`| ${url} | ${m ? (m.ip ? ip(m.ip) : `failed: ${m.error}`) : 'not tried'} | ${d ? (d.ip ? ip(d.ip) : `failed: ${d.error}`) : 'not tried'} |`);
  }
  L.push('');
  if (r.echo.result === 'pass') L.push('Result: PASS, the mixnet address differs from the direct address.');
  else if (r.echo.result === 'fail') L.push('Result: FAIL, the echo service saw the same address on both paths.');
  else L.push(`Result: NOT MEASURED. ${r.echo.note}`);
  if (r.echo.directSamples?.length) {
    const uniq = [...new Set(r.echo.directSamples)];
    L.push('', `Direct echo repeated ${r.echo.directSamples.length} times against ${r.echo.sampleService}: ${uniq.length} different addresses (${uniq.map(ip).join(', ')}).`);
  }
  if (redactIps) L.push('', 'Direct addresses are masked to the first three octets or groups, and each distinct address gets a letter.');
  L.push('');

  L.push('## 3. Bypass check', '');
  L.push('Mechanism: Tattle tripwire. It wraps `net.Socket.prototype.connect` to refuse clearnet connections once armed, and subscribes to the `net.client.socket` diagnostics channel, the check Nym documents for Node.js, to log attempts on its own.', '');
  L.push('| Host | Port | Phase | Seen by | Result |', '|---|---|---|---|---|');
  const rows = new Map();
  for (const e of r.tripwire.diagnostics) {
    const k = `${e.host}|${e.port}|${e.phase}`;
    rows.set(k, { ...e, n: (rows.get(k)?.n ?? 0) + 1 });
  }
  for (const e of rows.values()) {
    const tunnelHost = r.tripwire.tunnelHosts.includes(e.host);
    const result = e.phase === 'setup' ? 'tunnel setup' : e.phase === 'baseline' ? 'declared baseline' : tunnelHost ? 'tunnel host' : 'bypass';
    L.push(`| ${e.host} | ${e.port} | ${e.phase} | diagnostics | ${result}, ${e.n} |`);
  }
  for (const e of r.tripwire.blocked) {
    L.push(`| ${e.host} | ${e.port} | ${e.phase} | connect wrapper | blocked |`);
  }
  L.push('');
  const bp = r.tripwire.bypasses.length;
  L.push(bp === 0
    ? 'Result: PASS, no app-phase TCP connection went to a host other than the tunnel hosts.'
    : `Result: FAIL, ${bp} app-phase connection(s) went around the mixnet.`);
  L.push('', `Deliberate bypass attempts blocked by the tripwire: ${r.tripwire.blocked.length}.`);
  if (r.tripwire.udp.length) L.push(`UDP sends logged: ${r.tripwire.udp.length}.`);
  L.push('', 'Limits: the diagnostics channel sees new TCP connections only, so a request on a reused socket, UDP and other threads do not show. Tunnel hosts stay allowed after setup. The connect wrapper stops a bypass from this process, but a child process would need the tripwire loaded too. DNS lookups by the operating system are not sockets of this process.', '');

  L.push('## 4. Latency', '');
  L.push(`Tunnel setup: ${t.ready ? `${t.setupMs} ms` : `failed after ${t.setupMs} ms`}.`, '');
  L.push('| Flow | Host | Mixnet median ms | Direct median ms | Runs (mixnet/direct) | Light floor ms | Direct / floor |');
  L.push('|---|---|---|---|---|---|---|');
  for (const l of r.latency) {
    const f = r.floors.find((x) => x.host === l.host);
    const floor = f?.floorMs ?? null;
    const ratio = floor && l.direct ? (l.direct / floor).toFixed(1) : '';
    const mix = l.mixnet ?? (l.mixnetRuns ? 'failed' : 'not run');
    L.push(`| ${l.flow} | ${l.host} | ${mix} | ${l.direct ?? 'failed'} | ${l.mixnetRuns}/${l.directRuns} | ${floor ?? ''} | ${ratio} |`);
  }
  L.push('');
  L.push('The light floor is the round trip on the great circle from Goa at the speed of light in fibre (about 204,000 km/s). Destinations are located from the address a DNS over HTTPS lookup returns, and ipinfo places both Cloudflare addresses in San Francisco.', '');
  const below = r.latency.filter((l) => {
    const f = r.floors.find((x) => x.host === l.host);
    return f?.floorMs && l.direct && l.direct < f.floorMs;
  });
  if (below.length) {
    L.push(`The direct medians come in under that floor (${below.map((l) => `${l.flow} ${l.direct} ms`).join(', ')}). Light cannot do that, so the requests are not travelling to San Francisco. This box sends all outbound traffic through an egress proxy, and the proxy most likely answers from a cache or keeps warm connections to the CDN, or the anycast address is served from somewhere much closer to Goa. Treat the floor as a reference line for the mixnet comparison, and treat these direct numbers as the time to the proxy's answer.`, '');
  }
  L.push('| Host | Address | Location | Network | Distance km | Floor ms |', '|---|---|---|---|---|---|');
  for (const f of r.floors) {
    if (f.error) L.push(`| ${f.host} | ${f.ip ?? ''} | ${f.error} | | | |`);
    else L.push(`| ${f.host} | ${f.ip} | ${[f.city, f.country].filter(Boolean).join(', ')} | ${f.org ?? ''} | ${f.km} | ${f.floorMs} |`);
  }
  L.push('');

  L.push('## 5. One payment, step by step', '');
  if (r.watch) L.push(`Watched ${r.watch.address} at block ${r.watch.block}: balance ${r.watch.balanceBnb} tBNB, nonce ${r.watch.nonce}. BNB price: ${r.priceUsd ? r.priceUsd + ' USD' : 'unavailable'}.`, '');
  if (r.payment) {
    L.push(`Payment of ${r.payment.amountBnb} tBNB from ${r.payment.from} to ${r.payment.to}, route ${r.payment.route}.`, '');
    L.push('| Step | Value |', '|---|---|');
    for (const s of r.payment.steps) L.push(`| ${s.name} | ${s.value} |`);
    L.push('');
  }
  return L.join('\n');
}
