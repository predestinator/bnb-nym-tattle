// Every outbound request of the agent goes through here, and here it goes
// through mixFetch. There is no fallback to the native fetch: if the tunnel is
// down the call fails, and the tripwire would stop a fallback anyway.
import { mixFetch } from '@nymproject/mix-fetch';

export const flows = [];

let route = 'mixnet';
export function useRoute(r) { route = r; }

export async function request(flow, url, init = {}, { timeoutMs = 45000 } = {}) {
  const fetchFn = route === 'mixnet' ? mixFetch : fetch;
  const t0 = performance.now();
  const rec = { flow, url: redact(url), host: new URL(url).host, route, at: new Date().toISOString() };
  try {
    const res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const body = await res.text();
    rec.status = res.status;
    rec.ms = Math.round(performance.now() - t0);
    rec.ok = res.ok;
    flows.push(rec);
    return { status: res.status, body, ms: rec.ms };
  } catch (e) {
    rec.ms = Math.round(performance.now() - t0);
    rec.ok = false;
    rec.error = shortError(e);
    flows.push(rec);
    throw e;
  }
}

export function shortError(e) {
  const cause = e?.cause?.code ?? e?.cause?.message;
  return [e?.message ?? String(e), cause].filter(Boolean).join(': ').slice(0, 240);
}

function redact(url) {
  return url.replace(/([?&](apikey|api_key|key)=)[^&]+/gi, '$1...');
}

export async function rpc(flow, method, params = []) {
  const { RPC_URL } = await import('./config.mjs');
  const { status, body } = await request(flow, RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = JSON.parse(body);
  if (json.error) throw new Error(`rpc ${method} failed (${status}): ${json.error.message}`);
  return json.result;
}
