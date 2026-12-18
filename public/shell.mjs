const find = selector => document.querySelector(selector);
const lobby = find('#lobby');
const canvas = find('#world');
const hud = find('#hud');
const pause = find('#pause');
const results = find('#results');
const raceExit = find('#raceExit');
const race = find('#race');
const demo = find('#demo');
const count = find('#readyCount');
const slots = find('#slots');
const network = find('#network');
const manual = find('#manual');
const qr = find('#qr');
const quality = find('#quality');
const course = find('#course');
let courses = [];
const status = find('#lobbyStatus');
const drivers = find('#drivers');
const colors = ['#ffb34e', '#38dfdd', '#ff727d', '#a8ed71', '#af9bff', '#51aeff', '#f981c2', '#f6df69'];
const keyboardId = 'keyboard';
const keys = new Set();
const raceKeys = new Set(['ArrowUp', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyW', 'KeyA', 'KeyD', 'KeyE']);
let socket;
let roster = [];
let previousInputs = new Map();
let networkOptions = [];
let game;
let mode = 'lobby';
let demoMode = false;
let renderFailed = false;

const preferred = localStorage.getItem('giro-quality');
if (['auto', 'eco', 'balanced', 'high'].includes(preferred)) quality.value = preferred;

function applyQuality() {
  const automatic = Number(slots.value) >= 7 ? 'eco' : 'balanced';
  game?.setQuality(quality.value === 'auto' ? automatic : quality.value);
}

function send(text) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(text);
}

function connect() {
  socket = new WebSocket('ws://' + location.host + '/host');
  socket.addEventListener('open', drawLobby);
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.type === 'players') {
      roster = data.players;
      drawLobby();
    }
    if (data.type === 'input') {
      previousInputs.set(data.id, data.input);
      if (mode === 'race') game.setInput(data.id, data.input);
    }
  });
  socket.addEventListener('close', () => {
    for (const id of previousInputs.keys()) {
      if (mode === 'race') game.setInput(id, { steer: 0, gas: false, drift: false, connected: false });
    }
    previousInputs = new Map();
    roster = [];
    drawLobby();
    setTimeout(connect, 1000);
  });
}

function updateQR() {
  const target = networkOptions[Number(network.value)];
  if (!target) return;
  qr.src = '/qr?ip=' + encodeURIComponent(target.ip);
  manual.href = target.url;
  manual.textContent = target.ip + ':' + new URL(target.url).port;
  manual.hidden = false;
}

network.addEventListener('change', updateQR);

async function loadNetwork() {
  try {
    const data = await (await fetch('/info')).json();
    networkOptions = data.networks;
    network.replaceChildren(...networkOptions.map((entry, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = entry.name;
      return option;
    }));
    network.disabled = networkOptions.length < 2;
    find('#fingerprint').textContent = data.fingerprint;
    updateQR();
  } catch {
    status.textContent = 'QR non disponibile. Riapri Giro di Costa.';
  }
}

async function loadCourses() {
  if (!game.selectCourse) return;
  const { COURSES } = await import('./courses.mjs');
  courses = COURSES;
  const saved = localStorage.getItem('giro-course');
  course.replaceChildren(...courses.map((track, index) => {
    const option = document.createElement('option');
    option.value = track.id;
    option.textContent = String(index + 1).padStart(2, '0') + ' · ' + track.name;
    return option;
  }));
  if (courses.some(track => track.id === saved)) course.value = saved;
  applyCourse();
  find('#trackChoice').hidden = false;
}

function applyCourse() {
  const selected = courses.find(track => track.id === course.value);
  if (!selected || mode !== 'lobby') return;
  game.selectCourse(selected.id);
  game.preview();
  find('#trackTitle').textContent = selected.name.toLocaleUpperCase('it');
  find('#finishTrack').textContent = selected.name.toLocaleUpperCase('it');
  localStorage.setItem('giro-course', selected.id);
}

course.addEventListener('change', applyCourse);

function drawLobby() {
  const present = roster.filter(player => player.connected);
  const ready = present.filter(player => player.ready).length;
  if (present.length > Number(slots.value)) slots.value = present.length;
  applyQuality();
  for (const option of slots.options) option.disabled = Number(option.value) < present.length;
  count.textContent = ready + ' / ' + slots.value;
  race.disabled = !game || !ready || present.length !== ready;
  demo.disabled = !game;
  if (renderFailed) status.textContent = 'WebGL non disponibile. Attiva l’accelerazione grafica in Edge o Chrome e ricarica.';
  else if (!game) status.textContent = 'Caricamento del circuito…';
  else if (socket?.readyState !== WebSocket.OPEN) status.textContent = 'Connessione alla sala…';
  else if (present.length > ready) status.textContent = 'In attesa che tutti attivino il volante.';
  else if (networkOptions.length === 1) status.textContent = 'Collega il PC al Wi-Fi per aggiungere telefoni.';
  else status.textContent = ready ? 'I posti liberi vengono riempiti dalla CPU.' : 'Tastiera: ↑ accelera · ← / → sterzano · Spazio derapa · E oggetto.';
  drivers.replaceChildren(...Array.from({ length: Number(slots.value) }, (_, index) => {
    const player = present[index];
    const row = document.createElement('li');
    row.className = 'driver';
    row.dataset.ready = String(!!player?.ready);
    if (player) row.style.setProperty('--driver', player.color);
    const dot = document.createElement('b');
    const name = document.createElement('span');
    const state = document.createElement('small');
    name.textContent = player?.name ?? ('Posto ' + (index + 1));
    state.textContent = player ? (player.ready ? 'Pronto' : 'Attiva') : 'CPU';
    row.append(dot, name, state);
    return row;
  }));
}

function fillGrid(demoRace) {
  const grid = demoRace ? [{ id: keyboardId, name: 'Tu', color: colors[0], bot: false }] :
    roster.filter(player => player.connected && player.ready).map(player => ({ ...player, bot: false }));
  const aiNames = ['Ginepro', 'Menta', 'Tramonto', 'Marea', 'Limone', 'Cobalto', 'Corallo', 'Libeccio'];
  while (grid.length < Number(slots.value)) {
    const index = grid.length;
    const color = colors.find(candidate => !grid.some(player => player.color === candidate));
    grid.push({ id: 'bot-' + index, name: aiNames[index], color, bot: true });
  }
  return grid;
}

function start(demoRace) {
  const entries = fillGrid(demoRace);
  mode = 'race';
  demoMode = demoRace;
  keys.clear();
  lobby.hidden = true;
  results.hidden = true;
  pause.hidden = true;
  raceExit.hidden = false;
  hud.hidden = false;
  send('race');
  game.start(entries);
  if (demoRace) keyboard();
  else {
    for (const player of entries) {
      if (!player.bot && previousInputs.has(player.id)) game.setInput(player.id, previousInputs.get(player.id));
    }
  }
}

function enterLobby() {
  mode = 'lobby';
  keys.clear();
  send('lobby');
  game.preview();
  pause.hidden = true;
  results.hidden = true;
  raceExit.hidden = true;
  hud.hidden = true;
  lobby.hidden = false;
  drawLobby();
  demo.focus();
}

function clock(seconds) {
  if (seconds == null) return 'Ritirato';
  const ms = Math.max(0, Math.round(seconds * 1000));
  return Math.floor(ms / 60000) + ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
}

function finish(order) {
  if (mode !== 'race') return;
  mode = 'results';
  send('lobby');
  raceExit.hidden = true;
  hud.hidden = true;
  pause.hidden = true;
  results.hidden = false;
  find('#standings').replaceChildren(...order.map(player => {
    const row = document.createElement('li');
    row.style.setProperty('--driver', player.color);
    const dot = document.createElement('b');
    const title = document.createElement('span');
    const duration = document.createElement('time');
    title.textContent = player.name;
    duration.textContent = clock(player.time);
    row.append(dot, title, duration);
    return row;
  }));
  find('#again').focus();
}

function keyboard() {
  if (mode !== 'race' || !demoMode) return;
  game.setInput(keyboardId, {
    connected: true,
    steer: Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA')),
    gas: keys.has('ArrowUp') || keys.has('KeyW'),
    drift: keys.has('Space'),
    item: keys.has('KeyE')
  });
}

function toggleRaceMenu() {
  if (mode !== 'race') return;
  pause.hidden = !pause.hidden;
  if (pause.hidden) raceExit.focus();
  else {
    keys.clear();
    keyboard();
    find('#stay').focus();
  }
}

window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && mode === 'race') {
    event.preventDefault();
    if (!event.repeat) toggleRaceMenu();
  }
  if (mode !== 'race' || !demoMode || !pause.hidden || !raceKeys.has(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  keyboard();
});
window.addEventListener('keyup', event => {
  if (keys.delete(event.code)) keyboard();
});
window.addEventListener('blur', () => {
  keys.clear();
  keyboard();
});
race.addEventListener('click', () => start(false));
demo.addEventListener('click', () => start(true));
raceExit.addEventListener('click', toggleRaceMenu);
find('#stay').addEventListener('click', toggleRaceMenu);
find('#leave').addEventListener('click', enterLobby);
find('#again').addEventListener('click', enterLobby);
slots.addEventListener('change', drawLobby);
quality.addEventListener('change', () => {
  applyQuality();
  localStorage.setItem('giro-quality', quality.value);
});
const fullscreen = find('#fullscreen');
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    status.textContent = 'Usa F11 per lo schermo intero.';
  }
});
document.addEventListener('fullscreenchange', () => {
  fullscreen.textContent = document.fullscreenElement ? 'Esci da schermo intero' : 'Schermo intero';
});
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  if (mode !== 'lobby') enterLobby();
  game.stop();
  game = undefined;
  renderFailed = true;
  drawLobby();
});
canvas.addEventListener('webglcontextrestored', () => location.reload());

void loadNetwork().then(drawLobby);
connect();
try {
  const { createGame } = await import('./game.mjs');
  game = createGame({ canvas, hud, onFinish: finish });
  applyQuality();
  await loadCourses();
  game.preview();
  hud.hidden = true;
} catch (error) {
  console.error(error);
  canvas.classList.add('no-webgl');
  renderFailed = true;
}
drawLobby();


