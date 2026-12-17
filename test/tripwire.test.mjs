import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { install, tripwire, setPhase, arm, disarm, blocked, bypasses } from '../src/tripwire.mjs';

install();

function rawConnect(port, host) {
  return new Promise((resolve) => {
    const s = net.connect(port, host);
    s.on('error', (e) => resolve(e.code));
    s.on('connect', () => { s.destroy(); resolve('connected'); });
  });
}

test('armed tripwire refuses a clearnet fetch and records it', async () => {
  setPhase('setup');
  tripwire.tunnelHosts.add('validator.nymtech.net');
  arm();
  await assert.rejects(fetch('https://example.com'), (e) => e.cause?.code === 'ETATTLEBLOCKED');
  assert.ok(blocked().some((b) => b.host === 'example.com'));
});

test('armed tripwire refuses a raw socket', async () => {
  assert.equal(await rawConnect(443, 'api.coingecko.com'), 'ETATTLEBLOCKED');
});

test('tunnel hosts stay reachable while armed', async () => {
  const before = blocked().length;
  await rawConnect(443, 'validator.nymtech.net');
  assert.equal(blocked().length, before);
});

test('loopback is never blocked', async () => {
  const srv = net.createServer((c) => c.end()).listen(0, '127.0.0.1');
  await new Promise((r) => srv.on('listening', r));
  assert.equal(await rawConnect(srv.address().port, '127.0.0.1'), 'connected');
  srv.close();
});

test('baseline phase lets the direct measurements through', async () => {
  setPhase('baseline');
  assert.equal(await rawConnect(443, 'api.ipify.org'), 'connected');
  setPhase('app');
  assert.equal(await rawConnect(443, 'api.ipify.org'), 'ETATTLEBLOCKED');
});

test('a blocked attempt never reaches the diagnostics channel', () => {
  assert.equal(bypasses().filter((b) => b.host === 'example.com').length, 0);
});

test('disarmed tripwire lets connections through', async () => {
  disarm();
  assert.equal(await rawConnect(443, 'example.com'), 'connected');
});
