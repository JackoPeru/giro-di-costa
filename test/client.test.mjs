import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {test} from 'node:test';

const root = path.resolve(import.meta.dirname, '../public');
const read = name => readFile(path.join(root, name), 'utf8');
const load = name => import(pathToFileURL(path.join(root, name)));
const gp = await load('grand-prix.mjs');
const garage = await load('garage.mjs');
const track = await load('track.mjs');
const courses = await load('courses.mjs');

class Events {
  listeners = {};
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn); }
  emit(type, data = {}) { for (const fn of [...(this.listeners[type] || [])]) fn({type, ...data}); }
}
class Element extends Events {
  constructor(tag = 'div') {
    super();
    this.tag = tag; this.children = []; this.dataset = {}; this.value = ''; this.textContent = '';
    this.hidden = false; this.disabled = false;
    this.style = {setProperty(k, v) { this[k] = v; }};
    const classes = new Set();
    this.classList = {
      add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
      toggle: (c, on) => on ? classes.add(c) : classes.delete(c)
    };
  }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); }
  replaceChildren(...nodes) { this.children = nodes; if (nodes[0]?.tag === 'option') this.value = nodes[0].value; }
  setAttribute(k, v) { this[k] = v; }
  removeAttribute(k) { delete this[k]; }
  focus() {}
  scrollIntoView() {}
}
function environment() {
  const nodes = new Map(), document = new Events(), window = new Events();
  document.querySelector = selector => {
    if (!nodes.has(selector)) nodes.set(selector, new Element());
    return nodes.get(selector);
  };
  document.createElement = tag => new Element(tag);
  document.body = new Element(); document.documentElement = new Element();
  const find = id => document.querySelector('#' + id);
  const storage = () => {
    const data = new Map();
    return {getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v))};
  };
  const sockets = [], timers = [];
  class Socket extends Events {
    static OPEN = 1;
    constructor(url) { super(); this.url = url; this.readyState = 0; this.sent = []; this.bufferedAmount = 0; sockets.push(this); }
    open() { this.readyState = 1; this.emit('open'); }
    receive(data) { this.emit('message', {data: JSON.stringify(data)}); }
    send(data) { assert.equal(this.readyState, 1); this.sent.push(data); }
    close() { this.readyState = 3; this.emit('close', {code: 1006}); }
  }
  const globals = {
    document, window, WebSocket: Socket, localStorage: storage(), sessionStorage: storage(),
    location: {host: '127.0.0.1:1234', origin: 'http://127.0.0.1:1234', protocol: 'https:', search: '?k=test'},
    navigator: {userAgent: 'test'}, performance: {now: () => 1000}, URL, URLSearchParams, console,
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
    setInterval: fn => { timers.push(fn); return timers.length; },
    fetch: async () => ({json: async () => ({networks: [], pairingError: 'Rete assente'})})
  };
  window.addEventListener = window.addEventListener.bind(window);
  window.removeEventListener = window.removeEventListener.bind(window);
  return {globals, document, window, find, sockets, timers};
}
const messages = socket => socket.sent.filter(s => s.startsWith('{')).map(s => JSON.parse(s));
const players = [
  {id: 'a', number:1, name: 'Ada', color: '#ffb34e', connected: true, ready: true, loadout: garage.normalizeLoadout()},
  {id: 'b', number:2, name: 'Bruno', color: '#38dfdd', connected: true, ready: true, loadout: garage.normalizeLoadout()}
];
async function shellCheck() {
  const e = environment(), {globals, find, sockets} = e;
  find('format').value = 'single'; find('quality').value = 'auto'; find('course').value = '1';
  find('qr').hidden = true;
  const starts = [], qualities = [];
  let finish;
  const game = {
    selectCourse() {}, preview() {}, stop() {}, setInput() {}, setPaused() {},
    setQuality: q => qualities.push(q), start: grid => starts.push(grid)
  };
  const deps = {...gp, ...garage, ...courses, createGame: options => { finish = options.onFinish; return game; }};
  let code = await read('shell.mjs');
  code = code.replace(/^import .*;\r?\n/gm, '').replace("await import('./game.mjs')", 'deps')
    .replace("await import('./courses.mjs')", 'deps');
  await vm.runInNewContext('(async () => { const {CUPS,createGrandPrix,roundGrid,recordRound,grandPrixStandings,VEHICLES,normalizeLoadout}=deps;\n' + code + '\n})()', {...globals, deps});
  await new Promise(resolve => setImmediate(resolve));
  const ws = sockets[0];
  ws.open();
  const phase = (phase, owned, locked) => ws.receive({type: 'phase', phase, owned, locked});
  const roster = list => ws.receive({type: 'players', players: list});
  const click = id => find(id).emit('click');
  const ack = () => { phase('race', true, true); ws.receive({type: 'race-start', ok: true}); };
  const order = grid => grid.map((p, i) => ({id: p.id, name: p.name, color: p.color, time: 20 + i, bestLap: 6 + i}));
  phase('race', false, true); roster(players);
  assert.equal(find('demo').disabled, true);
  phase('lobby', false, false);
  click('race'); click('race');
  assert.equal(messages(ws).filter(m => m.type === 'start').length, 1);
  assert.equal(find('lobby').hidden, false);
  ws.receive({type: 'race-start', ok: false, reason: 'Pilota cambiato'});
  assert.equal(find('lobbyStatus').textContent, 'Pilota cambiato');
  assert.equal(starts.length, 0);
  click('race'); ack();
  assert.equal(starts[0].length, 8);
  assert.equal(find('lobby').hidden, true);
  finish(order(starts[0])); phase('lobby', false, false); click('again');
  find('format').value = 'gp'; find('format').emit('change');
  click('race'); ack(); finish(order(starts[1]));
  roster(players.map(p => ({...p, ready: false}))); phase('intermission', true, true);
  assert.equal(find('overallBody').children.length, 8);
  assert.equal(find('roundBody').children.length, 8);
  assert.equal(find('next').disabled, true);
  roster([]);
  assert.match(find('gpStatus').textContent, /almeno un pilota/);
  roster([{...players[1], ready: false}]);
  assert.equal(find('next').disabled, true);
  roster([players[1]]);
  assert.equal(find('next').disabled, false);
  click('next'); click('next');
  assert.deepEqual(messages(ws).at(-1).ids, ['b']);
  ack();
  assert.equal(starts[2].length, 8);
  assert.equal(starts[2][0].id, 'reserve-0');
  assert.equal(starts[2][0].bot, true);
  const second = order(starts[2]);
  finish(second);
  roster(players); phase('intermission', true, true);
  assert.equal(find('roundBody').children[0].children[2].textContent, '0 pt');
  assert.equal(find('roundBody').children[1].children[2].textContent, '12 pt');
  assert.equal(find('overallBody').children.length, 8);
  click('next');
  assert.deepEqual(messages(ws).at(-1).ids, ['a', 'b']);
  ack();
  assert.equal(starts[3][0].id, 'a');
  ws.close();
  assert.equal(find('lobby').hidden, false);
  assert.match(find('lobbyStatus').textContent, /Connessione/);
  assert.equal(qualities.at(-1), 'auto');
  find('quality').value = 'high'; find('quality').emit('change');
  assert.equal(qualities.at(-1), 'high');
  e.timers.findLast(fn => fn.name === 'connect')();
  const ws2 = sockets.at(-1); ws2.open();
  ws2.receive({type: 'phase', phase: 'lobby', owned: false, locked: false});
  assert.equal(messages(ws2).length, 0);
  assert.equal(find('demo').disabled, false);
  assert.equal(find('qr').hidden, true);
  click('demo');
  assert.deepEqual(messages(ws2).at(-1).ids, []);
  ws2.receive({type: 'phase', phase: 'race', owned: true, locked: true});
  ws2.receive({type: 'race-start', ok: true});
  finish(order(starts[4]));
  ws2.receive({type: 'phase', phase: 'lobby', owned: false, locked: false});
  click('again');
  ws2.receive({type: 'players', players});
  click('race');
  ws2.receive({type: 'phase', phase: 'race', owned: true, locked: true});
  ws2.receive({type: 'race-start', ok: true});
  finish(order(starts[5]));
  ws2.receive({type: 'phase', phase: 'intermission', owned: true, locked: true});
  ws2.close();
  assert.equal(find('lobby').hidden, false);
  assert.equal(find('results').hidden, true);
}
async function gameCheck() {
  const e = environment(), {globals, document} = e;
  let now = 1000, sequence = 0, race, result;
  const frames = new Map(), qualities = [];
  const requestAnimationFrame = fn => { const id = ++sequence; frames.set(id, fn); return id; };
  const cancelAnimationFrame = id => frames.delete(id);
  const tick = ms => {
    now += ms;
    const current = [...frames.values()]; frames.clear();
    for (const fn of current) fn(now);
  };
  const deps = {
    ...track, createRace: slots => (race = track.createRace(slots)),
    createRenderer: () => ({draw() {}, setQuality: q => qualities.push(q), rebuildCourse() {}}),
    viewLayout: n => Array.from({length: n}, (_, i) => ({col: i + 1, span: 1, row: 1, rows: 1}))
  };
  let code = await read('game.mjs');
  code = code.replace(/import \{createRenderer, viewLayout\} from '.\/render.mjs';/, '')
    .replace(/import \{createRace,[\s\S]*?from '.\/track.mjs';/, '')
    .replace('export function createGame', 'function createGame');
  const createGame = vm.runInNewContext(
    'const {createRace,stepRace,standings,raceResults,useItem,retireRacer,IDLE_RETIRE_AFTER,TRACK_LENGTH,LAPS,CURRENT_COURSE,selectCourse:selectTrack,createRenderer,viewLayout}=deps;\n' +
    code + '\ncreateGame',
    {...globals, deps, requestAnimationFrame, cancelAnimationFrame, performance: {now: () => now}}
  );
  const hud = new Element(), game = createGame({canvas: new Element(), hud, onFinish: value => { result = value; }});
  const grid = n => Array.from({length: n}, (_, i) => ({id: 'p' + i, name: 'P' + i, bot: false}));
  game.start(grid(1));
  game.setInput('p0', {connected:true,gas:true});
  for (let i = 0; i < 245; i++) tick(17);
  const beforePause = {time:race.elapsed,s:race.humans[0].s};
  game.setPaused(true);
  for (let i = 0; i < 100; i++) {
    game.setInput('p0', {connected:true,gas:true});
    tick(100);
  }
  assert.equal(race.elapsed, beforePause.time);
  assert.equal(race.humans[0].s, beforePause.s);
  game.setPaused(false);
  tick(17);
  assert.equal(race.elapsed, beforePause.time);
  game.setInput('p0', {connected:true,gas:true});
  for (let i = 0; i < 80; i++) tick(40);
  assert.ok(race.elapsed > beforePause.time);
  assert.equal(qualities.at(-1), 'eco');
  game.setQuality('high');
  for (let i = 0; i < 80; i++) tick(40);
  assert.equal(qualities.at(-1), 'high');
  game.setQuality('auto'); game.start(grid(7));
  assert.equal(qualities.at(-1), 'eco');
  game.start(grid(2));
  game.setPaused(true);
  assert.equal(game.retire('p1'), true);
  assert.equal(game.retire('p1'), false);
  assert.equal(game.retire('missing'), false);
  assert.equal(race.humans[1].retired, true);
  race.humans[0].finishTime=20;
  assert.equal(game.finishRace(), true);
  assert.equal(game.finishRace(), false);
  for (let i = 0; i < 100; i++) tick(100);
  assert.equal(result[0].time, 20);
  assert.equal(result[1].time, null);
  game.start([{id: 'bot1', name: 'Uno', bot: true}, {id: 'bot2', name: 'Due', bot: true}]);
  race.countdown = 0; race.elapsed = 10000; race.racers[0].finishTime = 20;
  tick(17); tick(17);
  assert.equal(race.done, true);
  race.racers[1].finishTime = 999;
  for (let i = 0; i < 100; i++) tick(100);
  assert.equal(result[1].time, null);
}
async function phoneCheck() {
  const e = environment(), {globals, window, document, find, sockets, timers} = e;
  Object.assign(window, globals, {isSecureContext: true, screen: {}, orientation: 90});
  globals.window = window; globals.globalThis = globals;
  globals.DeviceOrientationEvent = window.DeviceOrientationEvent = function () {};
  globals.setInterval = fn => { timers.push(fn); };
  const ctx = vm.createContext(globals);
  vm.runInContext(await read('garage-data.js'), ctx);
  window.GIRO_GARAGE_DATA = globals.GIRO_GARAGE_DATA;
  vm.runInContext(await read('controller.mjs'), ctx);
  const ws = sockets[0];
  ws.open();
  ws.receive({type: 'joined', player: {...players[0],ready:false}, phase: 'lobby'});
  find('engineChoice').value = 'ripresa'; find('engineChoice').emit('change');
  const first = messages(ws).at(-1).loadout;
  assert.equal(first.engine, 'ripresa');
  find('tireChoice').value = 'derapata'; find('tireChoice').emit('change');
  ws.receive({type: 'garage', loadout: first});
  const second = messages(ws).at(-1).loadout;
  assert.equal(second.tires, 'derapata'); assert.equal(second.engine, 'ripresa');
  ws.receive({type: 'garage', loadout: second});
  assert.equal(find('activate').disabled, false);
  find('activate').emit('click');
  window.emit('deviceorientation', {beta: 0, gamma: 90});
  assert.equal(messages(ws).at(-1).type, 'ready');
  assert.equal(find('steeringPreview').hidden, false);
  assert.match(find('padIdentity').textContent, /1/);
  assert.equal(find('controls').hidden, true);
  ws.receive({type:'room',phase:'race',paused:false});
  assert.equal(find('controls').hidden, false);
  ws.receive({type:'room',phase:'race',paused:true});
  assert.match(find('wheelStatus').textContent, /pausa/i);
  const before = messages(ws).length;
  find('gas').emit('touchstart',{changedTouches:[{identifier:1}]});
  assert.equal(messages(ws).length,before);
  assert.equal(find('gas').classList.contains('pressed'),false);
  ws.receive({type:'room',phase:'race',paused:false});
  ws.receive({type: 'room', phase: 'intermission'});
  assert.equal(find('setup').hidden, false);
  assert.equal(find('steeringPreview').hidden, false);
  assert.equal(messages(ws).some(m => m.type === 'not-ready'), false);
  ws.receive({type:'room',phase:'race',paused:false});
  assert.equal(find('controls').hidden,false);
  assert.equal(messages(ws).filter(m=>m.type==='ready').length,1);
  ws.receive({type: 'room', phase: 'intermission'});
  find('engineChoice').value = 'allungo';
  find('engineChoice').emit('change');
  assert.equal(messages(ws).some(m => m.type === 'not-ready'), true);
  const modified = messages(ws).at(-1).loadout;
  ws.receive({type:'garage',loadout:modified});
  assert.equal(find('activate').disabled,false);
  find('activate').emit('click');
  assert.equal(messages(ws).filter(m=>m.type==='ready').length,2);
  ws.close();
  timers.at(-1)();
  const reconnect = sockets.at(-1); reconnect.open();
  reconnect.receive({type: 'joined', player: {...players[0], ready:false, loadout:modified}, phase: 'intermission'});
  assert.equal(find('engineChoice').value, 'allungo');
  assert.equal(find('tireChoice').value, 'derapata');
  assert.equal(find('activate').disabled,false);
  find('activate').emit('click');
  reconnect.receive({type:'room',phase:'race',paused:false,playing:false});
  assert.equal(find('controls').hidden,true);
  assert.equal(find('activate').disabled,true);
  assert.match(find('message').textContent,/Gara in corso/);
}
test('lobby e GP seguono la conferma della sala, le riserve e la riconnessione', shellCheck);
test('la grafica automatica scende a Leggera e il risultato resta fermo dopo il timeout', gameCheck);
test('il volante sincronizza motore e gomme durante le modifiche e dopo la riconnessione', phoneCheck);
