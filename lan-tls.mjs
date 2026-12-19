import { createHash, createPrivateKey, generateKeyPairSync, randomBytes, randomUUID, X509Certificate } from 'node:crypto';
import { link, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import forge from 'node-forge';

const { pki, md } = forge;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  return { publicKey: pki.publicKeyFromPem(publicKey), privateKey };
}

function certificate(publicKey, name, days) {
  const cert = pki.createCertificate();
  cert.publicKey = publicKey;
  cert.serialNumber = '01' + randomBytes(15).toString('hex');
  cert.validity.notBefore = new Date(Date.now() - 300000);
  cert.validity.notAfter = new Date(Date.now() + days * 86400000);
  cert.setSubject([{ name: 'commonName', value: name }]);
  return cert;
}

function createAuthority() {
  const { publicKey, privateKey } = keyPair();
  const cert = certificate(publicKey, 'Giro di Costa ' + randomBytes(3).toString('hex').toUpperCase(), 1825);
  cert.setIssuer(cert.subject.attributes);
  cert.setExtensions([
    { name: 'basicConstraints', cA: true, critical: true, pathLenConstraint: 0 },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
    { name: 'subjectKeyIdentifier' }
  ]);
  cert.sign(pki.privateKeyFromPem(privateKey), md.sha256.create());
  return { cert: pki.certificateToPem(cert), key: privateKey, profileId: randomUUID(), certId: randomUUID() };
}

async function localAuthority(store) {
  const file = join(store, 'authority.json');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await mkdir(store, { recursive: true, mode: 0o700 });
  const candidate = createAuthority();
  const temporary = join(store, randomUUID() + '.tmp');
  try {
    await writeFile(temporary, JSON.stringify(candidate), { mode: 0o600, flag: 'wx' });
    await link(temporary, file);
    return candidate;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return JSON.parse(await readFile(file, 'utf8'));
  } finally {
    await rm(temporary, { force: true });
  }
}

function iosProfile(state, root, name) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadType</key><string>Configuration</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>local.girodicosta.${state.profileId}</string>
<key>PayloadUUID</key><string>${state.profileId}</string>
<key>PayloadDisplayName</key><string>${name}</string>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.security.root</string>
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>local.girodicosta.${state.certId}</string>
<key>PayloadUUID</key><string>${state.certId}</string>
<key>PayloadDisplayName</key><string>${name}</string>
<key>PayloadCertificateFileName</key><string>giro-di-costa.cer</string>
<key>PayloadContent</key><data>${root.raw.toString('base64')}</data>
</dict></array></dict></plist>`;
}

function validNow(cert) {
  const now = Date.now();
  return now >= Date.parse(cert.validFrom) && now < Date.parse(cert.validTo);
}

export function installationTlsDirectory(base, installation = import.meta.dirname) {
  const identity = process.platform === 'win32' ? installation.toLowerCase() : installation;
  const id = createHash('sha256').update(identity).digest('hex').slice(0, 24);
  return join(base, 'GiroDiCosta', 'tls', id);
}

async function localTls(addresses) {
  const base = process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  const state = await localAuthority(process.env.GIRO_TLS_DIR || installationTlsDirectory(base));
  const root = new X509Certificate(state.cert);
  const authority = pki.certificateFromPem(state.cert);
  const name = authority.subject.getField('CN')?.value || '';
  if (!/^Giro di Costa [0-9A-F]{6}$/.test(name) || !uuid.test(state.profileId) || !uuid.test(state.certId) ||
      !root.ca || !validNow(root) || !root.checkPrivateKey(createPrivateKey(state.key))) {
    throw new Error('Certificato locale non valido');
  }
  const { publicKey, privateKey } = keyPair();
  const leaf = certificate(publicKey, 'Volante Giro di Costa', 30);
  leaf.setIssuer(authority.subject.attributes);
  leaf.setExtensions([
    { name: 'basicConstraints', cA: false, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true },
    { name: 'subjectAltName', altNames: addresses.map(ip => ({ type: 7, ip })) }
  ]);
  leaf.sign(pki.privateKeyFromPem(state.key), md.sha256.create());
  return {
    cert: pki.certificateToPem(leaf),
    key: privateKey,
    ca: { der: root.raw, fingerprint: root.fingerprint256, profile: iosProfile(state, root, name) }
  };
}

async function providedTls() {
  const hostname = process.env.GIRO_TLS_HOST?.toLowerCase();
  if (!hostname || (!/^([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(hostname) &&
      isIP(hostname) !== 4)) throw new Error('GIRO_TLS_HOST non valido');
  const cert = await readFile(process.env.GIRO_TLS_CERT, 'utf8');
  const key = await readFile(process.env.GIRO_TLS_KEY, 'utf8');
  const leaf = new X509Certificate(cert);
  const matches = isIP(hostname) ? leaf.checkIP(hostname) : leaf.checkHost(hostname);
  if (!matches || !validNow(leaf) || !leaf.checkPrivateKey(createPrivateKey(key))) {
    throw new Error('Certificato, chiave o nome del volante non corrispondono');
  }
  return { cert, key, hostname };
}

export async function loadLanTls(addresses) {
  const mode = process.env.GIRO_TLS_MODE || 'local';
  if (mode === 'off') return null;
  if (mode === 'local') return localTls(addresses);
  if (mode === 'provided') return providedTls();
  throw new Error('GIRO_TLS_MODE non valido');
}
