import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';
import { normalizeLoadout } from './public/garage.mjs';
import { loadLanTls } from './lan-tls.mjs';

function port(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error('Porta non valida');
  return value;
}

const httpPort = port('GIRO_HTTP_PORT', 8765);
let tlsPort;
const lobby = 'http://127.0.0.1:' + httpPort;
const secret = randomBytes(16).toString('hex');
const colors = ['#ffb34e', '#38dfdd', '#ff727d', '#a8ed71', '#af9bff', '#51aeff', '#f981c2', '#f6df69'];
const decks = Object.entries(networkInterfaces())
  .filter(([name]) => !/tailscale|vethernet|virtualbox|hyper-v|vmware|docker|zerotier|vpn|loopback/i.test(name))
  .flatMap(([name, interfaces]) =>
  interfaces.filter(info => info.family === 'IPv4' && !info.internal)
    .map(info => ({ name, ip: info.address })));
decks.sort((a, b) => Number(/wi.fi|wlan|wireless/i.test(b.name)) -
  Number(/wi.fi|wlan|wireless/i.test(a.name)));
const addresses = ['127.0.0.1', ...new Set(decks.map(deck => deck.ip))];
const web = new URL('./public/', import.meta.url);

let pairingError = 'Abbinamento telefoni in preparazione…';
let tls;
let mobileSetup;

const paths = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/shell.mjs', ['shell.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/game.mjs', ['game.mjs', 'text/javascript; charset=utf-8']],
  ['/track.mjs', ['track.mjs', 'text/javascript; charset=utf-8']],
  ['/courses.mjs', ['courses.mjs', 'text/javascript; charset=utf-8']],
  ['/grand-prix.mjs', ['grand-prix.mjs', 'text/javascript; charset=utf-8']],
  ['/garage.mjs', ['garage.mjs', 'text/javascript; charset=utf-8']],
  ['/garage-data.js', ['garage-data.js', 'text/javascript; charset=utf-8']],
  ['/render.mjs', ['render.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/three.module.js', ['vendor/three.module.js', 'text/javascript; charset=utf-8']],
  ['/vendor/three.core.js', ['vendor/three.core.js', 'text/javascript; charset=utf-8']]
]);
const handsetPaths = new Map([
  ['/controller', ['controller.html', 'text/html; charset=utf-8']],
  ['/controller.mjs', ['controller.mjs', 'text/javascript; charset=utf-8']],
  ['/garage-data.js', ['garage-data.js', 'text/javascript; charset=utf-8']],
  ['/garage.mjs', ['garage.mjs', 'text/javascript; charset=utf-8']],
  ['/controller.css', ['controller.css', 'text/css; charset=utf-8']]
]);
const qrCodes = new Map();

function urlFor(ip, secure = false) {
  const host = tls.hostname || ip;
  return 'https://' + host + ':' + tlsPort + (secure ? '/controller?k=' : '/join?k=') + secret;
}

function reply(res, status, type, body) {
  res.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'"
  });
  res.end(body);
}
const plain = (res, code, body) => reply(res, code, 'text/plain; charset=utf-8', body);
const isHost = req => req.socket.remoteAddress === '127.0.0.1' ||
  req.socket.remoteAddress === '::ffff:127.0.0.1';

function hostAddress(req, secure) {
  const suffix = ':' + (secure ? tlsPort : httpPort);
  const host = req.headers.host ?? '';
  if (!host.endsWith(suffix)) return null;
  const hostname = host.slice(0, -suffix.length);
  if (!secure) return hostname === '127.0.0.1' ? hostname : null;
  if (tls?.hostname) return hostname === tls.hostname ? hostname : null;
  return addresses.includes(hostname) ? hostname : null;
}

async function serve(req, res, secure) {
  try {
    const ip = hostAddress(req, secure);
    if (!ip || req.method !== 'GET') return plain(res, 404, 'Pagina non disponibile');
    const url = new URL(req.url, lobby);
    const route = url.pathname;
    if (secure && route === '/join') {
      if (url.searchParams.get('k') !== secret) return plain(res, 403, 'Inquadra di nuovo il QR dal PC.');
      const page = await readFile(new URL('join.html', web), 'utf8');
      return reply(res, 200, 'text/html; charset=utf-8', page.replaceAll('{{controller}}', urlFor(ip, true)));
    }
    if (secure) {
      if (route === '/controller' && url.searchParams.get('k') !== secret) {
        return plain(res, 403, 'Inquadra di nuovo il QR dal PC.');
      }
      return staticFile(res, handsetPaths.get(route));
    }
    if (!isHost(req) || ip !== '127.0.0.1') return plain(res, 404, 'Inquadra il QR sul portatile.');
    if (route === '/giro-di-costa.cer' && tls?.ca) {
      return reply(res, 200, 'application/x-x509-ca-cert', tls.ca.der);
    }
    if (route === '/giro-di-costa.mobileconfig' && tls?.ca) {
      return reply(res, 200, 'application/x-apple-aspen-config', tls.ca.profile);
    }
    if (route === '/info') {
      await mobileSetup;
      const networks = !tls ? [] : tls.hostname ? [{ name: tls.hostname, ip: '127.0.0.1' }] : decks;
      return reply(res, 200, 'application/json', JSON.stringify({
        networks: networks.map(deck => ({ ...deck, url: urlFor(deck.ip), controller: urlFor(deck.ip, true) })),
        pairingError: pairingError || (!networks.length ? 'Nessuna rete locale disponibile. Puoi usare la tastiera.' : undefined),
        localController: tls?.ca ? urlFor('127.0.0.1', true) : undefined,
        caFingerprint: tls?.ca?.fingerprint,
        caDownload: tls?.ca ? '/giro-di-costa.cer' : undefined,
        caProfile: tls?.ca ? '/giro-di-costa.mobileconfig' : undefined
      }));
    }
    if (route === '/qr') {
      const target = url.searchParams.get('ip');
      if (!tls || (tls.hostname ? target !== '127.0.0.1' : !decks.some(deck => deck.ip === target))) {
        return plain(res, 404, 'Indirizzo sconosciuto');
      }
      if (!qrCodes.has(target)) {
        qrCodes.set(target, await QRCode.toBuffer(urlFor(target), {
          type: 'png', width: 280, margin: 3, errorCorrectionLevel: 'M'
        }));
      }
      return reply(res, 200, 'image/png', qrCodes.get(target));
    }
    return staticFile(res, paths.get(route));
  } catch (error) {
    console.error(error.message);
    plain(res, 500, 'Errore locale.');
  }
}

async function staticFile(res, entry) {
  if (!entry) return plain(res, 404, 'Pagina non disponibile');
  const [file, type] = entry;
  try {
    reply(res, 200, type, await readFile(new URL(file, web)));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(error.message);
    plain(res, 404, 'File non disponibile');
  }
}

const server = http((req, res) => void serve(req, res, false));
const sockets = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
const hosts = new Set();
const players = new Map();
let lockOwner;
let phase = 'lobby';
let paused = false;
let cupParticipants = new Set();
let raceParticipants = new Set();

function send(socket, value) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 32768) {
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(value));
}

const publicPlayer = player => ({
  id: player.id, number: player.slot + 1, name: player.name, color: colors[player.slot],
  connected: !!player.socket, ready: player.ready,
  loadout: player.loadout
});

function setPhase(value) {
  if (value === phase) return;
  phase = value;
  paused = false;
  if (phase !== 'race') {
    raceParticipants.clear();
    for (const player of players.values()) {
      if (phase === 'lobby') player.ready = false;
      if (player.active) deactivate(player, !!player.socket);
    }
    roster();
  }
  broadcastRoom();
}

function broadcastRoom() {
  for (const player of players.values()) {
    if (player.socket) send(player.socket, { type: 'room', ...padPhase(player) });
  }
  for (const host of hosts) sendPhase(host);
}

function padPhase(player) {
  return { phase, paused, playing: phase === 'race' && raceParticipants.has(player.id) };
}

function sendPhase(socket) {
  send(socket, { type: 'phase', phase, paused, owned: lockOwner === socket, locked: !!lockOwner });
}

function setRoomPaused(value) {
  if (paused === value) return;
  paused = value;
  if (paused) {
    for (const player of players.values()) {
      if (player.active) deactivate(player, !!player.socket);
    }
  }
  broadcastRoom();
}

function requestRace(socket, ids) {
  if ((lockOwner && lockOwner !== socket) || phase === 'race') {
    return 'Una gara è già in corso.';
  }
  if (!Array.isArray(ids) || ids.length > colors.length || ids.some(id => typeof id !== 'string') ||
      new Set(ids).size !== ids.length) {
    return 'La griglia non è valida.';
  }
  const firstRound = phase === 'lobby';
  const connected = [...players.values()].filter(player =>
    player.socket && (firstRound || cupParticipants.has(player.id)));
  if (!ids.length ? !firstRound : connected.length !== ids.length ||
      connected.some(player => !player.ready || !ids.includes(player.id))) {
    return 'I piloti sono cambiati. Controlla chi è pronto e riprova.';
  }
  if (firstRound) cupParticipants = new Set(ids);
  raceParticipants = new Set(ids);
  lockOwner = socket;
  setPhase('race');
  return '';
}

function releaseRoom() {
  lockOwner = undefined;
  cupParticipants.clear();
  setPhase('lobby');
}

function toHosts(value) {
  for (const host of hosts) send(host, value);
}

function roster() {
  toHosts({ type: 'players', players: [...players.values()].sort((a, b) => a.slot - b.slot).map(publicPlayer) });
}

const neutral = { steer: 0, gas: false, drift: false };

function deactivate(player, connected) {
  if (!player.active && connected) return;
  player.active = false;
  toHosts({ type: 'input', id: player.id, input: { ...neutral, connected } });
}

function accept(req, transport, head, secure) {
  const ip = hostAddress(req, secure);
  if (!ip || !req.url?.startsWith('/')) return transport.destroy();
  const url = URL.parse(req.url, lobby);
  if (!url) return transport.destroy();
  const suffix = ':' + (secure ? tlsPort : httpPort);
  const host = req.headers.host ?? '';
  const hostname = host.endsWith(suffix) ? host.slice(0, -suffix.length) : '';
  const origin = req.headers.origin;
  const localHost = !secure && ip === '127.0.0.1' && isHost(req) &&
    origin === lobby && url.pathname === '/host';
  const remote = secure && origin === 'https://' + hostname + ':' + tlsPort &&
    url.pathname === '/pad' && url.searchParams.get('k') === secret;
  if (!localHost && !remote) return transport.destroy();
  sockets.handleUpgrade(req, transport, head, socket => {
    socket.alive = true;
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.alive = true; });
    if (localHost) {
      hosts.add(socket);
      sendPhase(socket);
      roster();
      socket.on('message', data => {
        const command = data.toString();
        if (command.startsWith('{')) {
          let value;
          try { value = JSON.parse(command); } catch { return; }
          if (value?.type === 'start') {
            const reason = requestRace(socket, value.ids);
            send(socket, { type: 'race-start', ok: !reason, reason: reason || undefined });
            return;
          }
          if (value?.type === 'kick' && !lockOwner && typeof value.id === 'string') {
            const player = players.get(value.id);
            if (!player) return;
            deactivate(player, false);
            players.delete(value.id);
            player.ready = false;
            if (player.socket) {
              send(player.socket, { type: 'kicked', reason: 'Il PC ti ha rimosso dalla sala.' });
              const pad = player.socket;
              player.socket = undefined;
              pad.close(4004, 'kicked');
            }
            roster();
          }
          return;
        }
        if (command === 'intermission' && lockOwner === socket && phase === 'race' && cupParticipants.size)
          setPhase('intermission');
        if (command === 'lobby' && lockOwner === socket) releaseRoom();
        if (lockOwner === socket && phase === 'race' && (command === 'pause' || command === 'resume')) {
          setRoomPaused(command === 'pause');
        }
      });
      socket.on('close', () => {
        hosts.delete(socket);
        if (lockOwner === socket) releaseRoom();
      });
      return;
    }
    connectPad(socket, url.searchParams.get('id'));
  });
}

function connectPad(socket, oldId) {
  let player = players.get(oldId);
  if (!player) {
    const slot = colors.findIndex((_, index) =>
      ![...players.values()].some(entry => entry.slot === index));
    if (lockOwner || slot < 0) {
      send(socket, { type: 'denied', reason: lockOwner ? 'Gara in corso. Riprova dalla lobby.' : 'Sala piena.' });
      socket.close(4003);
      return;
    }
    player = {
      slot, id: randomBytes(16).toString('hex'), name: 'Pilota ' + (slot + 1),
      active: false, ready: false, loadout: normalizeLoadout()
    };
    players.set(player.id, player);
  }
  if (player.socket) player.socket.close(4001);
  deactivate(player, false);
  player.socket = socket;
  player.ready = false;
  send(socket, { type: 'joined', player: publicPlayer(player), ...padPhase(player) });
  roster();
  socket.on('message', data => {
    if (player.socket !== socket) return;
    let value;
    try { value = JSON.parse(data); } catch { return; }
    if (!value || Array.isArray(value)) return;
    if (value.type === 'name' && phase === 'lobby' && typeof value.name === 'string') {
      const clean = value.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim();
      player.name = Array.from(clean).slice(0, 16).join('') || 'Pilota ' + (player.slot + 1);
      roster();
      return;
    }
    if (value.type === 'garage') {
      if (phase !== 'race') {
        const choice = normalizeLoadout(value.loadout);
        if (choice.vehicle !== player.loadout.vehicle || choice.engine !== player.loadout.engine ||
          choice.tires !== player.loadout.tires) {
          player.loadout = choice;
          if (phase === 'intermission' && player.ready) {
            player.ready = false;
            deactivate(player, !!player.socket);
          }
          roster();
        }
      }
      send(socket, { type: 'garage', loadout: player.loadout });
      return;
    }
    if (value.type === 'not-ready' && phase !== 'race' && player.ready) {
      player.ready = false;
      deactivate(player, false);
      roster();
      return;
    }
    if (value.type === 'ready' && !player.ready) {
      if (phase === 'race' && !raceParticipants.has(player.id)) return;
      player.ready = true;
      roster();
      return;
    }
    if (paused || (phase === 'race' && !raceParticipants.has(player.id)) ||
      !player.ready || value.type !== 'input' || !Number.isFinite(value.steer) ||
      typeof value.gas !== 'boolean' || typeof value.drift !== 'boolean') return;
    const now = Date.now();
    if (now - (player.lastInput ?? 0) < 12 && (value.gas || value.drift)) return;
    player.lastInput = now;
    player.active = true;
    toHosts({ type: 'input', id: player.id, input: {
      steer: Math.max(-1, Math.min(1, value.steer)), gas: value.gas, drift: value.drift, connected: true
    } });
  });
  socket.on('close', () => {
    if (player.socket !== socket) return;
    player.socket = undefined;
    player.ready = false;
    player.disconnected = Date.now();
    deactivate(player, false);
    roster();
  });
}

server.on('upgrade', (req, socket, head) => accept(req, socket, head, false));
setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const [id, player] of players) {
    if (player.active && now - player.lastInput > 450) deactivate(player, true);
    if (!lockOwner && !player.socket && now - player.disconnected > 12000) {
      players.delete(id);
      changed = true;
    }
  }
  if (changed) roster();
}, 125).unref();
setInterval(() => {
  for (const socket of sockets.clients) {
    if (!socket.alive) socket.terminate();
    else {
      socket.alive = false;
      socket.ping();
    }
  }
}, 5000).unref();

function listen(listener, listenPort, address) {
  return new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(listenPort, address, () => {
      listener.off('error', reject);
      resolve();
    });
  });
}

async function setupMobile() {
  try {
    const candidate = await loadLanTls(addresses);
    if (!candidate) {
      pairingError = 'Abbinamento telefoni disattivato. Puoi usare la tastiera.';
      return;
    }
    tlsPort = port('GIRO_HTTPS_PORT', 8766);
    const mobile = https({ key: candidate.key, cert: candidate.cert }, (req, res) => void serve(req, res, true));
    mobile.on('upgrade', (req, socket, head) => accept(req, socket, head, true));
    await listen(mobile, tlsPort, '0.0.0.0');
    tls = candidate;
    pairingError = undefined;
  } catch (error) {
    pairingError = 'Volante HTTPS non disponibile. Controlla la configurazione sul PC oppure usa la tastiera.';
    console.warn(pairingError, error.code || error.message);
  }
}

try {
  await listen(server, httpPort, '127.0.0.1');
} catch (error) {
  console.error('Avvio fallito. Controlla che Giro di Costa non sia già aperto.', error.message);
  process.exit(1);
}
mobileSetup = setupMobile();
console.log('Giro di Costa aperto su ' + lobby);
console.log('Chiudi questa finestra per chiudere la sala.');
if (process.platform === 'win32' && !process.env.GIRO_NO_BROWSER && !process.argv.includes('--no-browser')) {
  spawn('cmd.exe', ['/d', '/c', 'start', '""', lobby], { windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' }).unref();
}
