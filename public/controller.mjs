const setup = document.querySelector('#setup');
const controls = document.querySelector('#controls');
const activate = document.querySelector('#activate');
const nameInput = document.querySelector('#name');
const message = document.querySelector('#message');
const wheelStatus = document.querySelector('#wheelStatus');
const gas = document.querySelector('#gas');
const drift = document.querySelector('#drift');
const pairingKey = new URLSearchParams(location.search).get('k');
const sessionKey = 'giro-pad-' + pairingKey;
let id = sessionStorage.getItem(sessionKey);
let socket;
let active = false;
let calibrated = false;
let listening = false;
let neutralAngle = 0;
let wheelAngle = 0;
let steer = 0;
let lastSample = 0;
let calibrateTimeout;
let denied = false;
let reconnectMs = 250;
let keepAwake;
const pointers = new Map();
const degrees = angle => ((angle % 360) + 360) % 360;
function screenAngle() {
  // window.orientation uses the same sign on iOS and Android; Safari 16.4 reports screen.orientation.angle reversed.
  const angle = Number.isFinite(window.orientation) ? window.orientation : window.screen?.orientation?.angle;
  return Number.isFinite(angle) ? degrees(angle) : null;
}
function orientControls() {
  if (!calibrated) return;
  const current = screenAngle();
  const turn = current === null ? (innerWidth > innerHeight ? 0 : wheelAngle === 90 ? 90 : 270)
    : degrees(wheelAngle - current);
  controls.dataset.turn = String(turn);
  controls.style.setProperty('--turn', turn + 'deg');
}

function lockLandscape() {
  if (!calibrated || !window.screen?.orientation?.lock) return;
  const side = wheelAngle === 90 ? 'landscape-primary' : 'landscape-secondary';
  void screen.orientation.lock(side).catch(() => {});
}

function requestWheelFullscreen() {
  if (!window.screen?.orientation?.lock || !document.fullscreenEnabled || document.fullscreenElement) return;
  void document.documentElement.requestFullscreen?.().then(lockLandscape).catch(() => {});
}
function send(value) {
  if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 4096) {
    socket.send(JSON.stringify(value));
  }
}

function status(text) {
  if (message.textContent === text) return;
  message.textContent = text;
  wheelStatus.textContent = text;
  wheelStatus.hidden = !text;
}

function updateInput() {
  const hasSample = active && !document.hidden && performance.now() - lastSample < 500;
  send({
    type: 'input',
    steer: hasSample ? Math.round(steer * 1000) / 1000 : 0,
    gas: hasSample && gas.classList.contains('pressed'),
    drift: hasSample && drift.classList.contains('pressed')
  });
}

function releaseAll() {
  pointers.clear();
  gas.classList.remove('pressed');
  drift.classList.remove('pressed');
  updateInput();
}

function connect() {
  const endpoint = new URL('/pad', location.origin);
  endpoint.protocol = 'wss:';
  endpoint.searchParams.set('k', pairingKey);
  if (id) endpoint.searchParams.set('id', id);
  socket = new WebSocket(endpoint);
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.type === 'denied') {
      denied = true;
      status(data.reason + ' Ricarica la pagina per rientrare.');
      return;
    }
    if (data.type !== 'joined') return;
    id = data.player.id;
    sessionStorage.setItem(sessionKey, id);
    if (!nameInput.value) nameInput.value = sessionStorage.getItem('giro-name') || data.player.name;
    document.documentElement.style.setProperty('--accent', data.player.color);
    activate.disabled = false;
    reconnectMs = 250;
    status('');
    if (active) {
      send({ type: 'name', name: nameInput.value });
      send({ type: 'ready' });
      updateInput();
    }
  });
  socket.addEventListener('close', event => {
    releaseAll();
    activate.disabled = true;
    if (event.code === 4001) {
      denied = true;
      status('Il volante è aperto in un’altra scheda.');
    }
    if (denied) return;
    status('Connessione interrotta. Riconnessione…');
    setTimeout(connect, reconnectMs);
    reconnectMs = Math.min(3000, reconnectMs * 2);
  });
}

function onOrientation(event) {
  if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
  const beta = event.beta * Math.PI / 180;
  const gamma = event.gamma * Math.PI / 180;
  const right = Math.sin(gamma) * Math.cos(beta);
  const top = Math.sin(beta);
  const gravity = Math.hypot(right, top);
  if (gravity < .24) return;
  const roll = Math.atan2(right, top);
  if (!calibrated) {
    if (gravity < .60 || Math.abs(Math.abs(roll) - Math.PI / 2) > .32) {
      status('Metti il telefono in orizzontale, con un lato lungo in alto.');
      return;
    }
    neutralAngle = roll;
    // Screen Orientation reports a clockwise physical turn as 270°, opposite to roll.
    wheelAngle = roll > 0 ? 270 : 90;
    calibrated = true;
    steer = 0;
    clearTimeout(calibrateTimeout);
    active = true;
    setup.hidden = true;
    controls.hidden = false;
    document.body.classList.add('driving');
    orientControls();
    lockLandscape();
    status('');
    send({ type: 'ready' });
    void preventSleep();
  }
  lastSample = performance.now();
  const difference = roll - neutralAngle;
  const angle = Math.atan2(Math.sin(difference), Math.cos(difference));
  const demand = Math.sign(angle) * Math.min(1, Math.max(0, (Math.abs(angle) - .04) / .55));
  steer += (demand - steer) * .36;
}

async function preventSleep() {
  try {
    if (!keepAwake || keepAwake.released) keepAwake = await navigator.wakeLock?.request('screen');
  } catch {
    // Wake lock is optional on low battery or unsupported phones.
  }
}

activate.addEventListener('click', async () => {
  if (!window.isSecureContext || !window.DeviceOrientationEvent) {
    status('Sensore non disponibile. Apri il volante da Safari o Chrome dopo la configurazione HTTPS.');
    return;
  }
  activate.disabled = true;
  try {
    if (typeof DeviceOrientationEvent.requestPermission === 'function' &&
      await DeviceOrientationEvent.requestPermission() !== 'granted') throw new Error('permission');
  } catch {
    activate.disabled = false;
    status('Consenti l’accesso al movimento nel browser, poi riprova.');
    return;
  }
  requestWheelFullscreen();
  sessionStorage.setItem('giro-name', nameInput.value);
  send({ type: 'name', name: nameInput.value });
  status('Tieni il telefono orizzontale, con lo schermo verso di te…');
  if (!listening) {
    listening = true;
    window.addEventListener('deviceorientation', onOrientation);
  }
  clearTimeout(calibrateTimeout);
  calibrateTimeout = setTimeout(() => {
    activate.disabled = false;
    status('Sterzo non rilevato. Tieni il telefono orizzontale e inclinato verso di te, poi riprova.');
    window.removeEventListener('deviceorientation', onOrientation);
    listening = false;
  }, 10000);
});

window.addEventListener('resize', orientControls);
window.addEventListener('orientationchange', orientControls);
window.screen?.orientation?.addEventListener?.('change', orientControls);

for (const pedal of [gas, drift]) {
  pedal.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !active) return;
    event.preventDefault();
    pointers.set(event.pointerId, pedal);
    pedal.setPointerCapture(event.pointerId);
    pedal.classList.add('pressed');
    updateInput();
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pedal.addEventListener(eventName, event => {
      if (!pointers.delete(event.pointerId)) return;
      if (![...pointers.values()].includes(pedal)) pedal.classList.remove('pressed');
      updateInput();
    });
  }
  pedal.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    pedal.classList.add('pressed');
    updateInput();
  });
  pedal.addEventListener('keyup', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    pedal.classList.remove('pressed');
    updateInput();
  });
  pedal.addEventListener('contextmenu', event => event.preventDefault());
}
window.addEventListener('blur', releaseAll);
window.addEventListener('pagehide', releaseAll);
document.addEventListener('visibilitychange', () => {
  if (!active) return;
  releaseAll();
  if (!document.hidden) void preventSleep();
});
setInterval(() => {
  if (!active) return;
  if (socket?.readyState === WebSocket.OPEN && !denied) {
    const stale = performance.now() - lastSample > 500;
    if (stale) releaseAll();
    status(stale ? 'Tieni il telefono inclinato verso di te.' : '');
  }
  updateInput();
}, 34);
connect();

