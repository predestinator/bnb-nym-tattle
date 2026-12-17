// Tripwire: records every outbound TCP connection the process attempts and,
// once armed, refuses any connection that is not going to the Nym tunnel.
//
// Two views of the same traffic:
// - net.Socket.prototype.connect is wrapped, so a bypass can be stopped before
//   the SYN leaves. Node's fetch, http, https and WebSocket all connect through it.
// - the net.client.socket diagnostics channel (Nym's documented Node check) logs
//   attempts independently, which catches anything that skipped the wrapper.
import dc from 'node:diagnostics_channel';
import net from 'node:net';
import dgram from 'node:dgram';

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1']);

export const tripwire = {
  installed: false,
  armed: false,
  phase: 'boot',
  tunnelHosts: new Set(),
  log: [],
};

function targetOf(args) {
  let a = args[0];
  if (Array.isArray(a)) a = a[0];
  if (a && typeof a === 'object') {
    if (a.path) return { path: a.path };
    return { host: a.host ?? 'localhost', port: Number(a.port) };
  }
  if (typeof a === 'string' && !/^\d+$/.test(a)) return { path: a };
  const host = typeof args[1] === 'string' ? args[1] : 'localhost';
  return { host, port: Number(a) };
}

function allowed(t) {
  if (t.path) return true;
  if (LOOPBACK.has(t.host)) return true;
  return tripwire.tunnelHosts.has(t.host);
}

export function setPhase(phase) {
  tripwire.phase = phase;
}

export function arm() {
  tripwire.armed = true;
  tripwire.phase = 'app';
}

export function disarm() {
  tripwire.armed = false;
}

export function install() {
  if (tripwire.installed) return tripwire;
  tripwire.installed = true;

  const origConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const t = targetOf(args);
    const phase = tripwire.phase;
    if (phase === 'setup' && t.host) tripwire.tunnelHosts.add(t.host);
    const block = tripwire.armed && phase !== 'baseline' && !allowed(t);
    tripwire.log.push({
      at: new Date().toISOString(),
      phase,
      host: t.host ?? t.path,
      port: t.port ?? null,
      via: 'connect',
      blocked: block,
    });
    if (block) {
      const err = Object.assign(
        new Error(`tattle tripwire: blocked clearnet connection to ${t.host}:${t.port}`),
        { code: 'ETATTLEBLOCKED' },
      );
      process.nextTick(() => this.destroy(err));
      return this;
    }
    return origConnect.apply(this, args);
  };

  // The agent never uses UDP. Log it so a dgram leak still shows up.
  for (const fn of ['send', 'connect']) {
    const orig = dgram.Socket.prototype[fn];
    dgram.Socket.prototype[fn] = function (...args) {
      tripwire.log.push({ at: new Date().toISOString(), phase: tripwire.phase, via: `udp.${fn}`, host: null, port: null, blocked: false });
      return orig.apply(this, args);
    };
  }

  dc.subscribe('net.client.socket', ({ socket }) => {
    const phase = tripwire.phase;
    let host;
    let seen = false;
    socket.once('lookup', (_e, _a, _f, name) => { host = name; });
    socket.on('connectionAttempt', (ip, port) => {
      if (seen) return;
      seen = true;
      tripwire.log.push({ at: new Date().toISOString(), phase, host: host ?? ip, ip, port, via: 'diagnostics', blocked: false });
    });
  });
  return tripwire;
}

// Connections the diagnostics channel saw after arming, to hosts that are not
// the tunnel's own (nym-api, entry gateway) and not loopback.
export function bypasses() {
  return tripwire.log.filter((e) =>
    e.via === 'diagnostics' &&
    e.phase === 'app' &&
    !tripwire.tunnelHosts.has(e.host) &&
    !LOOPBACK.has(e.host));
}

export function blocked() {
  return tripwire.log.filter((e) => e.blocked);
}
