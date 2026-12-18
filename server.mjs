import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer as http } from 'node:http';
import { createServer as https } from 'node:https';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';
import forge from 'node-forge';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';

function port(name, fallback) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) throw new Error('Porta non valida');
  return value;
}

const httpPort = port('GIRO_HTTP_PORT', 8765);
const tlsPort = port('GIRO_HTTPS_PORT', 8766);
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

const paths = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/shell.mjs', ['shell.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/game.mjs', ['game.mjs', 'text/javascript; charset=utf-8']],
  ['/track.mjs', ['track.mjs', 'text/javascript; charset=utf-8']],
  ['/courses.mjs', ['courses.mjs', 'text/javascript; charset=utf-8']],
  ['/render.mjs', ['render.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/three.module.js', ['vendor/three.module.js', 'text/javascript; charset=utf-8']],
  ['/vendor/three.core.js', ['vendor/three.core.js', 'text/javascript; charset=utf-8']]
]);
const handsetPaths = new Map([
  ['/controller', ['controller.html', 'text/html; charset=utf-8']],
  ['/controller.mjs', ['controller.mjs', 'text/javascript; charset=utf-8']],
  ['/controller.css', ['controller.css', 'text/css; charset=utf-8']]
]);
const profiles = await makeCertificates();
const qrCodes = new Map();

function urlFor(ip, secure = false) {
  return (secure ? 'https://' : 'http://') + ip + ':' + (secure ? tlsPort : httpPort) +
    (secure ? '/controller?k=' : '/join?k=') + secret;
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

function requestAddress(req, secure) {
  const suffix = ':' + (secure ? tlsPort : httpPort);
  const host = req.headers.host ?? '';
  const address = host.slice(0, -suffix.length);
  return host.endsWith(suffix) && addresses.includes(address) ? address : null;
}

async function serve(req, res, secure) {
  try {
    const ip = requestAddress(req, secure);
    if (!ip || req.method !== 'GET') return plain(res, 404, 'Pagina non disponibile');
    const url = new URL(req.url, lobby);
    const route = url.pathname;
    if (secure) {
      if (route === '/controller' && url.searchParams.get('k') !== secret) {
        return plain(res, 403, 'Inquadra di nuovo il QR dal PC.');
      }
      return staticFile(res, handsetPaths.get(route));
    }
    if (route === '/controller.css') return staticFile(res, handsetPaths.get(route));
    if (route === '/join' || route === '/giro-di-costa.cer' || route === '/giro-di-costa.mobileconfig') {
      if (url.searchParams.get('k') !== secret) return plain(res, 403, 'Inquadra di nuovo il QR dal PC.');
      if (route.endsWith('.cer')) {
        return reply(res, 200, 'application/x-x509-ca-cert', profiles.der);
      }
      if (route.endsWith('.mobileconfig')) {
        return reply(res, 200, 'application/x-apple-aspen-config', profiles.mobile);
      }
      const page = await readFile(new URL('join.html', web), 'utf8');
      return reply(res, 200, 'text/html; charset=utf-8', page
        .replaceAll('{{key}}', secret).replaceAll('{{controller}}', urlFor(ip, true))
        .replaceAll('{{fingerprint}}', profiles.fingerprint));
    }
    if (!isHost(req) || ip !== '127.0.0.1') return plain(res, 404, 'Inquadra il QR sul portatile.');
    if (route === '/info') {
      const networks = [...decks, { name: 'Solo questo PC', ip: '127.0.0.1' }];
      return reply(res, 200, 'application/json', JSON.stringify({
        networks: networks.map(deck => ({ ...deck, url: urlFor(deck.ip), controller: urlFor(deck.ip, true) })),
        fingerprint: profiles.fingerprint
      }));
    }
    if (route === '/qr') {
      const target = url.searchParams.get('ip');
      if (!addresses.includes(target)) return plain(res, 404, 'Indirizzo sconosciuto');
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
const mobile = https(profiles.tls, (req, res) => void serve(req, res, true));
const sockets = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
const hosts = new Set();
const players = new Map();
let lockOwner;

function send(socket, value) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 32768) {
    socket.terminate();
    return;
  }
  socket.send(JSON.stringify(value));
}

const publicPlayer = player => ({
  id: player.id, name: player.name, color: colors[player.slot], connected: !!player.socket, ready: player.ready
});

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
  const ip = requestAddress(req, secure);
  if (!ip || !req.url?.startsWith('/')) return transport.destroy();
  const url = URL.parse(req.url, lobby);
  if (!url) return transport.destroy();
  const origin = req.headers.origin;
  const localHost = !secure && ip === '127.0.0.1' && isHost(req) &&
    origin === lobby && url.pathname === '/host';
  const remote = secure && ip && origin === 'https://' + ip + ':' + tlsPort &&
    url.pathname === '/pad' && url.searchParams.get('k') === secret;
  if (!localHost && !remote) return transport.destroy();
  sockets.handleUpgrade(req, transport, head, socket => {
    socket.alive = true;
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.alive = true; });
    if (localHost) {
      hosts.add(socket);
      roster();
      socket.on('message', data => {
        if (data.toString() === 'race' && !lockOwner) lockOwner = socket;
        if (data.toString() === 'lobby' && lockOwner === socket) lockOwner = undefined;
      });
      socket.on('close', () => {
        hosts.delete(socket);
        if (lockOwner === socket) lockOwner = undefined;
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
    player = { slot, id: randomBytes(16).toString('hex'), name: 'Pilota ' + (slot + 1), active: false, ready: false };
    players.set(player.id, player);
  }
  if (player.socket) player.socket.close(4001);
  deactivate(player, false);
  player.socket = socket;
  player.ready = false;
  send(socket, { type: 'joined', player: publicPlayer(player) });
  roster();
  socket.on('message', data => {
    if (player.socket !== socket) return;
    let value;
    try { value = JSON.parse(data); } catch { return; }
    if (!value || Array.isArray(value)) return;
    if (value.type === 'name' && typeof value.name === 'string') {
      player.name = value.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 16) ||
        'Pilota ' + (player.slot + 1);
      roster();
      return;
    }
    if (value.type === 'ready' && !player.ready) {
      player.ready = true;
      roster();
      return;
    }
    if (!player.ready || value.type !== 'input' || !Number.isFinite(value.steer) ||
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
mobile.on('upgrade', (req, socket, head) => accept(req, socket, head, true));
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

try {
  await Promise.all([[server, httpPort], [mobile, tlsPort]].map(([listener, listenPort]) =>
    new Promise((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(listenPort, '0.0.0.0', resolve);
    })));
} catch (error) {
  console.error('Avvio fallito. Controlla che Giro di Costa non sia già aperto.', error.message);
  process.exit(1);
}
console.log('Giro di Costa aperto su ' + lobby);
console.log('Chiudi questa finestra per chiudere la sala.');
if (process.platform === 'win32' && !process.env.GIRO_NO_BROWSER && !process.argv.includes('--no-browser')) {
  spawn('cmd.exe', ['/d', '/c', 'start', '""', lobby], { windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' }).unref();
}

async function makeCertificates() {
  const store = new URL('./.lan/', import.meta.url);
  await mkdir(store, { recursive: true });
  const { pki, asn1, util } = forge;
  const certFile = new URL('ca-combined.pem', store);
  const make = ({ name, keys, issuer, signer, days, extensions }) => {
    const cert = pki.createCertificate();
    cert.publicKey = keys.publicKey;
    cert.serialNumber = '01' + randomBytes(15).toString('hex');
    cert.validity.notBefore = new Date(Date.now() - 86400000);
    cert.validity.notAfter = new Date(Date.now() + days * 86400000);
    cert.setSubject([{ name: 'commonName', value: name }]);
    cert.setIssuer(issuer?.subject.attributes ?? cert.subject.attributes);
    cert.setExtensions(extensions);
    cert.sign(signer ?? keys.privateKey, forge.md.sha256.create());
    return cert;
  };
  let root, rootKey;
  try {
    const pem = await readFile(certFile, 'utf8');
    root = pki.certificateFromPem(pem);
    rootKey = pki.privateKeyFromPem(pem.slice(pem.indexOf('-----BEGIN RSA PRIVATE KEY-----')));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const keys = pki.rsa.generateKeyPair(2048);
    root = make({
      name: 'Giro di Costa LAN ' + randomBytes(3).toString('hex').toUpperCase(), keys, days: 1825,
      extensions: [
        { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
        { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
        { name: 'subjectKeyIdentifier' }
      ]
    });
    rootKey = keys.privateKey;
    await writeFile(certFile, pki.certificateToPem(root) + pki.privateKeyToPem(rootKey), { mode: 0o600, flag: 'wx' });
  }
  const keys = pki.rsa.generateKeyPair(2048);
  const leaf = make({
    name: 'Giro di Costa Volante', keys, issuer: root, signer: rootKey, days: 30,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: addresses.map(ip => ({ type: 7, ip })) }
    ]
  });
  const der = Buffer.from(asn1.toDer(pki.certificateToAsn1(root)).getBytes(), 'binary');
  const fingerprint = forge.md.sha256.create().update(der.toString('binary')).digest().toHex()
    .match(/../g).join(' ').toUpperCase();
  const id = root.serialNumber;
  const uuid = (prefix) => prefix + '-' + id.slice(0, 4) + '-4' + id.slice(4, 7) + '-8' +
    id.slice(7, 10) + '-' + id.slice(10, 22);
  const mobileconfig = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadType</key><string>Configuration</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>local.giro-di-costa.${id}</string>
<key>PayloadUUID</key><string>${uuid('a04d5252')}</string>
<key>PayloadDisplayName</key><string>${root.subject.getField('CN').value}</string>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.security.root</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>local.giro-di-costa.${id}.root</string>
<key>PayloadUUID</key><string>${uuid('53d2ea0d')}</string>
<key>PayloadDisplayName</key><string>${root.subject.getField('CN').value}</string>
<key>PayloadCertificateFileName</key><string>giro-di-costa.cer</string>
<key>PayloadContent</key><data>${der.toString('base64')}</data>
</dict></array></dict></plist>`;
  return {
    der, mobile: mobileconfig, fingerprint,
    tls: { key: pki.privateKeyToPem(keys.privateKey), cert: pki.certificateToPem(leaf) }
  };
}






