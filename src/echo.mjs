import { request, shortError } from './net.mjs';
import { ECHO_URLS } from './config.mjs';

const IP_RE = /^(\d{1,3}\.){3}\d{1,3}$|^[0-9a-f]*:[0-9a-f:.]+$/i;

export async function echoIp(url, label) {
  try {
    const { body } = await request(`${label} ${new URL(url).host}`, url);
    const ip = body.trim();
    if (!IP_RE.test(ip)) return { url, error: `not an IP: ${ip.slice(0, 60)}` };
    return { url, ip };
  } catch (e) {
    return { url, error: shortError(e) };
  }
}

// Ask each echo service until one answers. Returns every attempt so the
// report can show which services were tried.
export async function firstEcho(label) {
  const attempts = [];
  for (const url of ECHO_URLS) {
    const r = await echoIp(url, label);
    attempts.push(r);
    if (r.ip) return { ...r, attempts };
  }
  return { attempts };
}

// Direct echo repeated, to see whether the clearnet address is even stable.
export async function directEchoSamples(url, n) {
  const ips = [];
  for (let i = 0; i < n; i++) {
    const r = await echoIp(url, 'echo direct');
    ips.push(r.ip ?? `error: ${r.error}`);
  }
  return ips;
}
