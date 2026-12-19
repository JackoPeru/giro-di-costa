import {CUPS, createGrandPrix, roundGrid, recordRound, grandPrixStandings} from './grand-prix.mjs';
import {VEHICLES, normalizeLoadout} from './garage.mjs';

const find = selector => document.querySelector(selector);
const lobby = find('#lobby');
const canvas = find('#world');
const hud = find('#hud');
const pause = find('#pause');
const results = find('#results');
const resultDialog = find('#resultDialog');
const raceExit = find('#raceExit');
const race = find('#race');
const raceLabel = find('#raceLabel');
const demo = find('#demo');
const count = find('#readyCount');
const network = find('#network');
const manual = find('#manual');
const qr = find('#qr');
const quality = find('#quality');
const course = find('#course');
const cup = find('#cup');
const cupChoice = find('#cupChoice');
const trackChoice = find('#trackChoice');
const format = find('#format');
const next = find('#next');
const again = find('#again');
const standings = find('#standings');
const finishTitle = find('#finishTitle');
const finishSub = find('#finishSub');
const gpOverall = find('#gpOverall');
const gpRound = find('#gpRound');
const gpRoundTitle = find('#gpRoundTitle');
const overallBody = find('#overallBody');
const roundBody = find('#roundBody');
const gpStatus = find('#gpStatus');
let courses = [];
const status = find('#lobbyStatus');
const drivers = find('#drivers');
const colors = ['#ffb34e', '#38dfdd', '#ff727d', '#a8ed71', '#af9bff', '#51aeff', '#f981c2', '#f6df69'];
const gridSize = 8;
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
let series = null;
let roundEntries = [];
let paused = false, resumeTimer = null;
const retired = new Set();
const retireChoice = find('#retireChoice');
const retireButton = find('#retire');
const endRound = find('#endRound');
const stay = find('#stay');
const pauseHint = find('#pauseHint');
let phase = null, owned = false, locked = false, pending = null, notice = '';

const isCup = () => format.value === 'gp';
cup.replaceChildren(...CUPS.map(entry => {
  const option = document.createElement('option');
  option.value = entry.id;
  option.textContent = entry.name;
  return option;
}));

const preferred = localStorage.getItem('giro-quality');
if (['auto', 'eco', 'balanced', 'high'].includes(preferred)) quality.value = preferred;

function applyQuality() {
  game?.setQuality(quality.value);
}

function send(text) {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(text);
  return true;
}

function connect() {
  socket = new WebSocket('ws://' + location.host + '/host');
  socket.addEventListener('open', drawLobby);
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.type === 'phase') {
      phase = data.phase; owned = !!data.owned; locked = !!data.locked;
      if ((mode === 'race' && (phase !== 'race' || !owned)) ||
        (mode === 'results' && series && series.rounds.length < series.cup.courses.length && !owned)) {
        notice = 'Sala disconnessa o occupata. Il Gran Premio o la gara sono stati interrotti.';
        enterLobby(false, false);
      }
      drawLobby();
    }
    if (data.type === 'race-start') {
      const request = pending;
      pending = null;
      if (!request) return;
      if (!data.ok || phase !== 'race' || !owned || !game) {
        if (data.ok && owned) send('lobby');
        notice = data.reason || 'Impossibile iniziare la gara. Controlla i volanti e riprova.';
        drawLobby();
        return;
      }
      series = request.series;
      roundEntries = request.entries;
      if (series) {
        const courseId = series.cup.courses[series.rounds.length];
        game.selectCourse(courseId);
        find('#finishTrack').textContent = courseName(courseId).toLocaleUpperCase('it');
      }
      enterRace(request.entries, request.demoRace);
    }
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
    const interrupted = mode === 'race' || (mode === 'results' && series &&
      series.rounds.length < series.cup.courses.length);
    const cancelled = !!pending;
    phase = null; owned = locked = false; pending = null;
    for (const id of previousInputs.keys()) {
      if (mode === 'race') game.setInput(id, { steer: 0, gas: false, drift: false, connected: false });
    }
    previousInputs = new Map();
    roster = [];
    if (interrupted) {
      notice = 'Connessione alla sala persa. Gara interrotta: torna alla sala per ricominciare.';
      enterLobby(false, false);
    } else if (cancelled) notice = 'Connessione persa. Avvio annullato.';
    drawLobby();
    setTimeout(connect, 1000);
  });
}

function updateQR() {
  const target = network.value === '' ? null : networkOptions[Number(network.value)];
  if (!target?.url) {
    qr.hidden = manual.hidden = true;
    qr.removeAttribute('src');
    return;
  }
  find('.pairing').classList.remove('unavailable');
  qr.hidden = false;
  qr.src = '/qr?ip=' + encodeURIComponent(target.ip);
  manual.href = target.url;
  manual.textContent = new URL(target.url).host;
  manual.hidden = false;
}

network.addEventListener('change', updateQR);
qr.addEventListener('error', () => {
  qr.hidden = true;
  find('.pairing').classList.add('unavailable');
  find('#pairingStatus').textContent = 'QR non disponibile. Usa il link sul telefono.';
  find('#pairingStatus').hidden = false;
});
qr.addEventListener('load', () => {
  const message = find('#pairingStatus');
  if (message.textContent === 'QR non disponibile. Usa il link sul telefono.') message.hidden = true;
});

async function loadNetwork() {
  try {
    const data = await (await fetch('/info')).json();
    networkOptions = Array.isArray(data.networks) ? data.networks.filter(entry => entry?.url && entry?.ip) : [];
    network.replaceChildren(...networkOptions.map((entry, index) => {
      const option = document.createElement('option');
      option.value = index;
      option.textContent = entry.name;
      return option;
    }));
    network.disabled = networkOptions.length < 2;
    network.hidden = !networkOptions.length;
    find('#networkLabel').hidden = !networkOptions.length;
    find('.pairing').classList.toggle('unavailable', !networkOptions.length);
    const pairingStatus = find('#pairingStatus');
    pairingStatus.textContent = data.pairingError || (networkOptions.length ? '' : 'Nessuna rete locale disponibile. Puoi usare la tastiera.');
    pairingStatus.hidden = !pairingStatus.textContent;
    if (typeof data.caDownload === 'string' && data.caDownload) {
      const url = new URL(data.caDownload, location.origin);
      if (url.origin === location.origin) {
        find('#caDownload').href = url.href;
        find('#caFingerprint').textContent = data.caFingerprint || 'Impronta non disponibile';
        find('#caHelp').hidden = false;
        if (typeof data.caProfile === 'string' && data.caProfile) {
          const profile = new URL(data.caProfile, location.origin);
          if (profile.origin === location.origin) {
            find('#caProfile').href = profile.href;
            find('#caProfile').hidden = false;
          }
        }
      }
    }
    updateQR();
  } catch {
    networkOptions = [];
    find('.pairing').classList.add('unavailable');
    find('#networkLabel').hidden = true;
    network.hidden = true;
    find('#pairingStatus').textContent = 'Collegamento telefoni non disponibile. Puoi usare la tastiera.';
    find('#pairingStatus').hidden = false;
    updateQR();
  }
  if (!networkOptions.length) setTimeout(() => { void loadNetwork(); }, 10000);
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
  applyFormat();
}

function applyFormat() {
  const cupMode = isCup();
  cupChoice.hidden = !cupMode;
  trackChoice.hidden = cupMode || !courses.length;
  raceLabel.textContent = cupMode ? 'Inizia Gran Premio' : 'Inizia gara';
  if (mode === 'lobby') applyCourse();
}

function applyCourse() {
  const id = isCup() ? (CUPS.find(entry => entry.id === cup.value) || CUPS[0]).courses[0] : course.value;
  const selected = courses.find(track => track.id === id);
  if (!selected || mode !== 'lobby') return;
  game.selectCourse(selected.id);
  game.preview();
  find('#trackTitle').textContent = selected.name.toLocaleUpperCase('it');
  find('#finishTrack').textContent = selected.name.toLocaleUpperCase('it');
  if (!isCup()) localStorage.setItem('giro-course', selected.id);
}

course.addEventListener('change', applyCourse);
cup.addEventListener('change', () => { if (mode === 'lobby') applyCourse(); });
format.addEventListener('change', applyFormat);

function drawLobby() {
  const present = roster.filter(player => player.connected);
  const ready = present.filter(player => player.ready).length;
  count.textContent = ready + ' / ' + gridSize;
  const canStart = !!game && socket?.readyState === WebSocket.OPEN && phase === 'lobby' && !locked && !pending;
  race.disabled = !canStart || !ready || present.length !== ready;
  demo.disabled = !canStart;
  for (const select of [course, cup, format]) select.disabled = !!pending;
  if (renderFailed) status.textContent = 'WebGL non disponibile. Attiva l’accelerazione grafica in Edge o Chrome e ricarica.';
  else if (!game) status.textContent = 'Caricamento del circuito…';
  else if (socket?.readyState !== WebSocket.OPEN) status.textContent = 'Connessione alla sala…';
  else if (locked && !owned) status.textContent = 'Sala occupata da un’altra scheda.';
  else if (pending) status.textContent = 'Avvio della gara…';
  else if (notice) status.textContent = notice;
  else if (present.length > ready) status.textContent = 'In attesa che tutti attivino il volante.';
  else status.textContent = ready ? 'I posti liberi vengono riempiti dalla CPU.' : 'Tastiera: ↑ accelera · ← / → sterzano · Spazio derapa · E oggetto.';
  drivers.replaceChildren(...Array.from({ length: gridSize }, (_, index) => {
    const player = present.find(entry => entry.number === index + 1);
    const row = document.createElement('li');
    row.className = 'driver';
    row.dataset.ready = String(!!player?.ready);
    row.style.setProperty('--driver', player?.color ?? colors[index]);
    const dot = document.createElement('b');
    dot.className = 'driver-number';
    dot.textContent = String(index + 1);
    const name = document.createElement('span');
    const state = document.createElement('small');
    name.textContent = player?.name ?? ('Posto ' + (index + 1));
    state.textContent = player ? (player.ready ? 'Pronto' : 'Attiva') : 'CPU';
    row.append(dot, name, state);
    if (player) {
      row.classList.add('removable');
      const kick = document.createElement('button');
      kick.type = 'button';
      kick.className = 'kick';
      kick.textContent = '×';
      kick.title = 'Rimuovi ' + player.name;
      kick.setAttribute('aria-label', 'Rimuovi ' + player.name);
      kick.disabled = locked || !!pending;
      kick.addEventListener('click', () => send(JSON.stringify({ type: 'kick', id: player.id })));
      row.append(kick);
    }
    return row;
  }));
  refreshIntermission();
}

function botLoadout(index) {
  return { vehicle: VEHICLES[index % VEHICLES.length].id, engine: 'serie', tires: 'serie' };
}

function fillGrid(demoRace) {
  const grid = demoRace ?
    [{ id: keyboardId, number: 1, name: 'Tu', color: colors[0], bot: false, loadout: normalizeLoadout() }] :
    roster.filter(player => player.connected && player.ready).map(player =>
      ({ ...player, bot: false, loadout: normalizeLoadout(player.loadout) }));
  const aiNames = ['Ginepro', 'Menta', 'Tramonto', 'Marea', 'Limone', 'Cobalto', 'Corallo', 'Libeccio'];
  while (grid.length < gridSize) {
    const index = grid.length;
    const color = colors.find(candidate => !grid.some(player => player.color === candidate));
    const number = colors.indexOf(color) + 1;
    grid.push({ id: 'bot-' + index, number, name: aiNames[index], color, bot: true, loadout: botLoadout(index) });
  }
  return grid;
}

function enterRace(entries, demoRace) {
  resetPause();
  retired.clear();
  mode = 'race';
  applyQuality();
  demoMode = demoRace;
  keys.clear();
  lobby.hidden = true;
  results.hidden = true;
  pause.hidden = true;
  raceExit.hidden = false;
  hud.hidden = false;
  game.start(entries);
  if (demoRace) keyboard();
  else {
    for (const player of entries) {
      if (!player.bot && previousInputs.has(player.id)) game.setInput(player.id, previousInputs.get(player.id));
    }
  }
}

function requestStart(entries, demoRace, nextSeries = null) {
  if (pending || !game || socket?.readyState !== WebSocket.OPEN) return;
  notice = '';
  pending = { entries, demoRace, series: nextSeries };
  const ids = entries.filter(player => !player.bot && player.id !== keyboardId).map(player => player.id);
  if (!send(JSON.stringify({ type: 'start', ids }))) pending = null;
  drawLobby();
}

function startRound() {
  if (!series || mode !== 'results' || next.disabled || pending ||
    phase !== 'intermission' || !owned) return;
  const grid = roundGrid(series, roster).map((entry, index) => ({ ...entry, number: series.grid[index].number }));
  requestStart(grid, false, series);
}

function enterLobby(release = true, focus = true) {
  resetPause();
  retired.clear();
  mode = 'lobby';
  pending = null;
  applyQuality();
  series = null;
  roundEntries = [];
  keys.clear();
  if (release && owned) send('lobby');
  pause.hidden = true;
  results.hidden = true;
  raceExit.hidden = true;
  hud.hidden = true;
  lobby.hidden = false;
  if (game) applyCourse();
  drawLobby();
  if (focus) demo.focus();
}

function clock(seconds) {
  if (seconds == null) return 'Ritirato';
  const ms = Math.max(0, Math.round(seconds * 1000));
  return Math.floor(ms / 60000) + ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0');
}

function courseName(id) {
  return courses.find(track => track.id === String(id))?.name || 'Gara ' + id;
}

function gpRow(place, name, color, points, time, bestLap, bestCourse) {
  const row = document.createElement('tr');
  row.style.setProperty('--driver', color);
  const pos = document.createElement('td');
  pos.className = 'pos';
  pos.textContent = place == null ? '—' : String(place);
  const driver = document.createElement('td');
  driver.className = 'driver-cell';
  const dot = document.createElement('b');
  dot.className = 'dot';
  const label = document.createElement('span');
  label.textContent = name;
  driver.append(dot, label);
  const pts = document.createElement('td');
  pts.className = 'pts';
  pts.textContent = points + ' pt';
  const duration = document.createElement('td');
  duration.className = 'time';
  duration.textContent = clock(time);
  const lap = document.createElement('td');
  lap.className = 'lap';
  lap.textContent = bestLap == null ? '—' : clock(bestLap);
  if (bestLap != null && bestCourse != null) {
    const small = document.createElement('small');
    small.textContent = courseName(bestCourse);
    lap.append(small);
  }
  row.append(pos, driver, pts, duration, lap);
  return row;
}

function overview(winner, label, score, nextCourse = '') {
  find('#roundWinner').textContent = winner?.name || 'Nessun arrivo';
  find('#scoreLabel').textContent = label;
  find('#winnerScore').textContent = winner ? score : '—';
  find('#nextInfo').hidden = !nextCourse;
  find('#nextCourse').textContent = nextCourse;
}

function renderSingleResults(order) {
  const winner = order.find(player => player.time != null);
  overview(winner, 'Tempo', winner ? clock(winner.time) : '');
  finishTitle.textContent = 'Gara conclusa';
  finishSub.hidden = true;
  finishSub.textContent = '';
  gpOverall.hidden = true;
  gpRound.hidden = true;
  gpStatus.hidden = true;
  standings.hidden = false;
  resultDialog.classList.remove('wide');
  next.hidden = true;
  again.hidden = false;
  again.className = 'primary';
  standings.replaceChildren(...order.map(player => {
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
  again.focus({ preventScroll: true });
}

function renderGrandPrix(order) {
  const round = recordRound(series, order, roundEntries);
  const total = series.cup.courses.length;
  const roundNumber = series.rounds.length;
  const finished = roundNumber >= total;
  const table = grandPrixStandings(series);
  const cupWinner = table[0]?.points ? table[0] : null;
  const winner = finished ? cupWinner : round.results.find(entry => entry.place === 1);
  overview(winner, finished ? 'Punti totali' : 'Punti della manche', winner ? winner.points + ' pt' : '',
    finished ? '' : courseName(series.cup.courses[roundNumber]));
  finishTitle.textContent = finished ? 'Gran Premio concluso' : 'Gara ' + roundNumber + ' di ' + total;
  finishSub.hidden = false;
  finishSub.textContent = finished
    ? series.cup.name
    : series.cup.name + ' · ' + roundNumber + ' di ' + total + ' gare';
  resultDialog.classList.add('wide');
  standings.hidden = true;
  gpOverall.hidden = false;
  gpRound.hidden = false;
  gpRoundTitle.textContent = 'Gara ' + roundNumber + ' · ' + courseName(round.courseId);
  overallBody.replaceChildren(...table.map((score, index) =>
    gpRow(index + 1, score.name, score.color, score.points, score.time, score.bestLap, score.bestCourse)));
  roundBody.replaceChildren(...round.results.map(entry =>
    gpRow(entry.place, entry.name, entry.color, entry.points, entry.time, entry.bestLap)));
  again.hidden = false;
  if (finished) {
    send('lobby');
    next.hidden = true;
    again.className = 'primary';
    gpStatus.hidden = true;
    again.focus({ preventScroll: true });
  } else {
    send('intermission');
    next.hidden = false;
    again.className = 'ghost';
    refreshIntermission();
    if (!next.disabled) next.focus({ preventScroll: true }); else again.focus({ preventScroll: true });
  }
}

function refreshIntermission() {
  if (mode !== 'results' || !series || series.rounds.length >= series.cup.courses.length) return;
  const drivers = series.grid.filter(entry => !entry.bot);
  const present = drivers.filter(entry => roster.some(player => player.id === entry.id && player.connected));
  const waiting = present.filter(entry => !roster.find(player => player.id === entry.id)?.ready);
  const readyLabel = (present.length - waiting.length) + ' / ' + drivers.length + ' pronti.';
  const online = socket?.readyState === WebSocket.OPEN && phase === 'intermission' && owned;
  next.disabled = !game || !online || !present.length || waiting.length > 0 || !!pending;
  again.disabled = !!pending;
  gpStatus.hidden = false;
  if (!game) gpStatus.textContent = 'WebGL non disponibile.';
  else if (!online) gpStatus.textContent = 'Connessione alla sala…';
  else if (pending) gpStatus.textContent = 'Avvio della prossima gara…';
  else if (notice) gpStatus.textContent = notice;
  else if (!present.length) gpStatus.textContent = 'In attesa che torni almeno un pilota del Gran Premio.';
  else if (waiting.length) gpStatus.textContent = readyLabel + ' In attesa di ' + waiting.map(entry => entry.name).join(', ') + '.';
  else if (present.length < drivers.length) gpStatus.textContent = readyLabel + ' CPU di riserva per i posti liberi.';
  else gpStatus.textContent = readyLabel;
}

function finish(order) {
  if (mode !== 'race') return;
  resetPause();
  find('#resultDetails').open = false;
  resultDialog.scrollTop = 0;
  find('#results').scrollTop = 0;
  mode = 'results';
  again.disabled = false;
  raceExit.hidden = true;
  hud.hidden = true;
  pause.hidden = true;
  results.hidden = false;
  keys.clear();
  if (series) renderGrandPrix(order);
  else {
    send('lobby');
    renderSingleResults(order);
  }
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

function resetPause(notify = false) {
  if (resumeTimer !== null) clearInterval(resumeTimer);
  resumeTimer = null;
  if (paused) {
    paused = false;
    game?.setPaused(false);
    if (notify) send('resume');
  }
  pause.hidden = true;
}

function updateRetireChoices() {
  const humans = roundEntries.filter(entry => !entry.bot && !retired.has(entry.id));
  retireChoice.replaceChildren(...humans.map(entry => {
    const option = document.createElement('option');
    option.value = entry.id;
    option.textContent = (entry.number ? entry.number + ' · ' : '') + entry.name;
    return option;
  }));
  retireButton.disabled = !humans.length;
  retireChoice.disabled = !humans.length;
}

function toggleRaceMenu() {
  if (mode !== 'race' || resumeTimer !== null) return;
  if (!paused) {
    if (!owned || !send('pause')) return;
    paused = true;
    game.setPaused(true);
    keys.clear();
    pause.hidden = false;
    pauseHint.textContent = 'La gara è ferma per tutti.';
    stay.disabled = endRound.disabled = false;
    updateRetireChoices();
    stay.focus({ preventScroll: true });
    return;
  }
  const until = Date.now() + 3000;
  stay.disabled = retireButton.disabled = retireChoice.disabled = endRound.disabled = true;
  pauseHint.textContent = 'Ripresa tra 3…';
  resumeTimer = setInterval(() => {
    const seconds = Math.ceil((until - Date.now()) / 1000);
    if (seconds > 0) {
      pauseHint.textContent = 'Ripresa tra ' + seconds + '…';
      return;
    }
    resetPause(true);
    raceExit.focus({ preventScroll: true });
  }, 100);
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
race.addEventListener('click', () => {
  if (mode !== 'lobby' || race.disabled || pending) return;
  const entries = fillGrid(false);
  requestStart(entries, false, isCup() ? createGrandPrix(cup.value, entries) : null);
});
demo.addEventListener('click', () => {
  if (mode === 'lobby' && !demo.disabled && !pending) requestStart(fillGrid(true), true);
});
next.addEventListener('click', startRound);
raceExit.addEventListener('click', toggleRaceMenu);
stay.addEventListener('click', toggleRaceMenu);
retireButton.addEventListener('click', () => {
  const entry = roundEntries.find(player => player.id === retireChoice.value && !player.bot);
  if (!paused || resumeTimer !== null || !entry || !window.confirm('Ritirare ' + entry.name + ' dalla gara?')) return;
  if (game.retire(entry.id)) {
    retired.add(entry.id);
    updateRetireChoices();
    pauseHint.textContent = entry.name + ' si è ritirato.';
  } else pauseHint.textContent = 'Il pilota non può essere ritirato.';
});
endRound.addEventListener('click', () => {
  if (!paused || resumeTimer !== null || !window.confirm('Terminare la gara? I piloti ancora in pista risulteranno ritirati.')) return;
  if (game.finishRace()) resetPause(true);
});
find('#leave').addEventListener('click', () => enterLobby());
again.addEventListener('click', () => { if (!pending) enterLobby(); });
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
  if (pending) send('lobby');
  if (game) game.stop();
  game = undefined;
  renderFailed = true;
  if (mode !== 'lobby' || pending) enterLobby(true, false);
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
