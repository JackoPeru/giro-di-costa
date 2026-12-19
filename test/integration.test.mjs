import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { get } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { installationTlsDirectory } from '../lan-tls.mjs';

const root = new URL('../', import.meta.url);

async function reservePort() {
  const server = createServer().listen(0, '0.0.0.0');
  await once(server, 'listening');
  const port = server.address().port;
  return { port, close: () => new Promise(resolve => server.close(resolve)) };
}

async function service(t, options = {}) {
  const sockets = new Set();
  const pc = await reservePort();
  const phone = await reservePort();
  await Promise.all([pc.close(), phone.close()]);
  const directory = await mkdtemp(join(tmpdir(), 'giro-test-'));
  const origin = 'http://127.0.0.1:' + pc.port;
  const process = spawn(globalThis.process.execPath, ['server.mjs', '--no-browser'], {
    cwd: fileURLToPath(root),
    env: { ...globalThis.process.env, GIRO_HTTP_PORT: String(pc.port), GIRO_HTTPS_PORT: String(phone.port),
      GIRO_TLS_DIR: directory, GIRO_TLS_MODE: 'local', ...options },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  let log = '';
  process.stdout.on('data', data => { log += data; });
  process.stderr.on('data', data => { log += data; });
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    if (process.exitCode === null && process.signalCode === null) {
      const exited = once(process, 'exit');
      process.kill();
      await exited;
    }
    await rm(join(directory, 'authority.json'), { force: true });
    await rmdir(directory);
  });
  let info;
  for (let attempt = 0; attempt < 50 && !info; attempt++) {
    try { info = await (await fetch(origin + '/info', { signal: AbortSignal.timeout(2000) })).json(); }
    catch { await delay(50); }
  }
  assert.ok(info, log);
  function connect(url, options) {
    const socket = new WebSocket(url, options);
    sockets.add(socket);
    const received = [];
    socket.on('message', raw => received.push(JSON.parse(raw)));
    socket.on('error', () => {});
    return {
      send(data) { socket.send(typeof data === 'string' ? data : JSON.stringify(data)); },
      async next(predicate) {
        for (let attempt = 0; attempt < 100; attempt++) {
          const index = received.findIndex(predicate);
          if (index >= 0) return received.splice(index, 1)[0];
          await delay(30);
        }
        assert.fail('Messaggio atteso. Ultimi messaggi: ' + JSON.stringify(received.slice(-4)));
      },
      async close() {
        const closed = once(socket, 'close');
        socket.close();
        await closed;
      }
    };
  }
  return { origin, info, connect,
    host() { return connect(origin.replace('http:', 'ws:') + '/host', { origin }); } };
}

const phase = (value, own) => event => event.type === 'phase' && event.phase === value && event.owned === own;
const reply = ok => event => event.type === 'race-start' && event.ok === ok;

function readHttps(url, ca) {
  return new Promise((resolve, reject) => {
    get(url, { ca, timeout: 2000 }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    }).on('error', reject).on('timeout', function() { this.destroy(new Error('Timeout HTTPS')); });
  });
}

test('tastiera e conferma della sala quando HTTPS è disattivato', async t => {
  const { info, origin, host } = await service(t, { GIRO_TLS_MODE: 'off' });
  assert.deepEqual(info.networks, []);
  assert.match(info.pairingError, /tastiera/i);
  assert.equal((await fetch(origin)).status, 200);
  assert.equal((await fetch(origin + '/giro-di-costa.cer')).status, 404);
  const desktop = host();
  await desktop.next(phase('lobby', false));
  desktop.send({ type: 'start', ids: [] });
  await desktop.next(phase('race', true));
  await desktop.next(reply(true));
  desktop.send('lobby');
  await desktop.next(phase('lobby', false));
});

test('certificato non disponibile, sala PC ancora attiva', async t => {
  const { info, origin } = await service(t, { GIRO_TLS_MODE: 'provided', GIRO_TLS_HOST: 'invalid' });
  assert.deepEqual(info.networks, []);
  assert.match(info.pairingError, /non disponibile/);
  assert.equal((await fetch(origin)).status, 200);
});

test('una porta HTTPS occupata non impedisce l’avvio della tastiera', async t => {
  const taken = await reservePort();
  t.after(() => taken.close());
  const { info, origin } = await service(t, { GIRO_HTTPS_PORT: String(taken.port) });
  assert.deepEqual(info.networks, []);
  assert.match(info.pairingError, /non disponibile/);
  assert.equal((await fetch(origin)).status, 200);
});

test('due installazioni generano identità differenti', async t => {
  const base = tmpdir();
  const firstPath = join(base, 'giro-a');
  assert.equal(installationTlsDirectory(base, firstPath), installationTlsDirectory(base, firstPath));
  assert.notEqual(installationTlsDirectory(base, firstPath), installationTlsDirectory(base, join(base, 'giro-b')));
  const first = await service(t);
  const second = await service(t);
  assert.match(first.info.caFingerprint, /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.match(second.info.caFingerprint, /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.notEqual(first.info.caFingerprint, second.info.caFingerprint);
});

test('TLS locale verificato, garage, proprietà, riconnessione e round successivo', async t => {
  const { info, origin, connect, host } = await service(t);
  const desk = host();
  const secondDesk = host();
  await desk.next(phase('lobby', false));
  await secondDesk.next(phase('lobby', false));

  assert.ok(info.networks.every(entry => entry.ip !== '127.0.0.1'));
  const controller = new URL(info.localController);
  const certificate = new X509Certificate(Buffer.from(await (await fetch(origin + info.caDownload)).arrayBuffer()));
  assert.equal(certificate.fingerprint256, info.caFingerprint);
  const ca = certificate.toString();
  const joinPage = new URL(controller);
  joinPage.pathname = '/join';
  assert.equal(await readHttps(joinPage, ca), 200);
  assert.equal(await readHttps(controller, ca), 200);
  assert.equal(await readHttps(new URL('/garage-data.js', controller), ca), 200);
  assert.equal((await fetch(origin + '/qr?ip=127.0.0.1')).status, 404);
  const profile = await (await fetch(origin + info.caProfile)).text();
  assert.match(profile, /com\.apple\.security\.root/);
  assert.doesNotMatch(profile, /PRIVATE KEY/);

  const endpoint = new URL(controller);
  const padOrigin = endpoint.origin;
  endpoint.pathname = '/pad';
  endpoint.protocol = 'wss:';
  const pad = connect(endpoint, { ca, origin: padOrigin });
  const { player } = await pad.next(event => event.type === 'joined');
  assert.equal(player.number, 1);
  desk.send({ type: 'start', ids: [player.id] });
  await desk.next(reply(false));
  const tuning = { vehicle: 'rally', engine: 'ripresa', tires: 'aderenza' };
  pad.send({ type: 'garage', loadout: tuning });
  assert.deepEqual((await pad.next(event => event.type === 'garage')).loadout, tuning);
  pad.send({ type: 'ready' });
  await desk.next(event => event.type === 'players' && event.players.some(p => p.id === player.id && p.ready));
  desk.send({ type: 'start', ids: [player.id] });
  await desk.next(reply(true));
  await pad.next(event => event.type === 'room' && event.phase === 'race' && event.playing);
  await secondDesk.next(phase('race', false));
  secondDesk.send({ type: 'start', ids: [] });
  await secondDesk.next(reply(false));

  desk.send('pause');
  await desk.next(event => phase('race', true)(event) && event.paused);
  await pad.next(event => event.type === 'room' && event.phase === 'race' && event.paused);
  pad.send({type:'input',steer:0.6,gas:true,drift:false});
  await delay(50);
  desk.send('resume');
  await desk.next(event => phase('race', true)(event) && !event.paused);
  await pad.next(event => event.type === 'room' && event.phase === 'race' && !event.paused);
  pad.send({type:'input',steer:0.2,gas:true,drift:false});
  const resumedInput=await desk.next(event => event.type === 'input' && event.id === player.id && event.input.gas);
  assert.equal(resumedInput.input.steer,0.2);

  desk.send('intermission');
  await pad.next(event => event.type === 'room' && event.phase === 'intermission');
  desk.send({ type: 'start', ids: [] });
  await desk.next(reply(false));
  desk.send({ type: 'start', ids: [player.id] });
  await desk.next(reply(true));
  await pad.next(event => event.type === 'room' && event.phase === 'race');

  desk.send('intermission');
  await pad.next(event => event.type === 'room' && event.phase === 'intermission');
  pad.send({type:'garage',loadout:{...tuning,tires:'derapata'}});
  await pad.next(event=>event.type==='garage' && event.loadout.tires==='derapata');
  desk.send({ type: 'start', ids: [player.id] });
  await desk.next(reply(false));
  pad.send({ type: 'ready' });
  await desk.next(event => event.type === 'players' && event.players.some(p => p.id === player.id && p.ready && p.loadout.tires === 'derapata'));
  desk.send({ type: 'start', ids: [player.id] });
  await desk.next(reply(true));
  await desk.close();
  await secondDesk.next(event => phase('lobby', false)(event) && !event.locked);
  await pad.next(event => event.type === 'room' && event.phase === 'lobby');
  secondDesk.send({type:'start',ids:[]});
  await secondDesk.next(reply(true));
  await pad.next(event=>event.type==='room' && event.phase==='race' && event.playing===false);
});
