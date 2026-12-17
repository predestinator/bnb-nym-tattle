// Speed-of-light floor from Goa to each destination, after profile idea 19
// (cable-aware traceroute). The box resolves every name to its egress proxy
// (198.18.0.0/15), so the real address comes from DNS over HTTPS, and that
// lookup is itself a listed flow.
import { request } from './net.mjs';
import { ORIGIN } from './config.mjs';

const FIBRE_KM_PER_MS = 299.792458 / 1.4682; // light in glass, n = 1.4682

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Round trip on the great circle, straight through the fibre.
export function rttFloorMs(km) {
  return (2 * km) / FIBRE_KM_PER_MS;
}

export async function resolveReal(host) {
  const { body } = await request(`dns lookup ${host}`, `https://dns.google/resolve?name=${host}&type=A`);
  const answers = JSON.parse(body).Answer ?? [];
  const a = answers.filter((x) => x.type === 1).map((x) => x.data);
  return a[0] ?? null;
}

export async function locate(ip) {
  let body;
  try {
    ({ body } = await request(`geo lookup ${ip}`, `https://ipinfo.io/${ip}/json`));
  } catch {
    ({ body } = await request(`geo lookup ${ip} (retry)`, `https://ipinfo.io/${ip}/json`));
  }
  const d = JSON.parse(body);
  if (!d.loc) return null;
  const [lat, lon] = d.loc.split(',').map(Number);
  return { ip, city: d.city, region: d.region, country: d.country, org: d.org, lat, lon };
}

export async function floorFor(host) {
  try {
    const ip = await resolveReal(host);
    if (!ip) return { host, error: 'no A record' };
    const place = await locate(ip);
    if (!place) return { host, ip, error: 'no location' };
    const km = distanceKm(ORIGIN, place);
    return { host, ...place, km: Math.round(km), floorMs: Math.round(rttFloorMs(km) * 10) / 10 };
  } catch (e) {
    return { host, error: e.message };
  }
}
