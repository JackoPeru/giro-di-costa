// Closed coastal road, sampled by distance so physics and rendering share one line.
import {COURSES,sampleCourse} from './courses.mjs';
import {normalizeLoadout, vehicleStats} from './garage.mjs';

export const COUNTDOWN = 3;
export const IDLE_RETIRE_AFTER = 45;
export let HALF_WIDTH, LAPS, TRACK_LENGTH, CURRENT_COURSE;
const N = 2048;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = (x, n) => ((x % n) + n) % n;
let points, spacing;

export function selectCourse(id) {
  const course = COURSES.find(c => c.id === String(id));
  if (!course) throw new RangeError('Pista sconosciuta');
  if (course === CURRENT_COURSE) return course;
  const sampled = sampleCourse(course, N);
  points = sampled.points;
  spacing = sampled.spacing;
  TRACK_LENGTH = sampled.length;
  HALF_WIDTH = course.halfWidth;
  LAPS = course.laps;
  CURRENT_COURSE = course;
  return course;
}
selectCourse(COURSES[0].id);
// Pass an output object in hot loops to avoid allocations.
export function trackAt(s, out = {}) {
  const u = wrap(s, TRACK_LENGTH) / spacing, i = Math.floor(u) % N, f = u - Math.floor(u);
  const a = points[i], b = points[(i + 1) % N];
  out.x = a.x + (b.x - a.x) * f;
  out.y = a.y + (b.y - a.y) * f;
  out.z = a.z + (b.z - a.z) * f;
  out.lift = a.lift + (b.lift - a.lift) * f;
  out.tx = a.tx + (b.tx - a.tx) * f;
  out.tz = a.tz + (b.tz - a.tz) * f;
  const inv = 1 / Math.hypot(out.tx, out.tz);
  out.tx *= inv; out.tz *= inv;
  out.rx = -out.tz; out.rz = out.tx;
  out.curvature = a.curvature + (b.curvature - a.curvature) * f;
  return out;
}

const road = {}, ahead = {}, farther = {};
const CORNER_FORCE = 0.30;
const CURVE_ASSIST = .05, CRUISE = 38, BOOST_DECAY = 9;
// Turbo: il Razzo di serie (velocità 1,025) arriva a 200 km/h; gli altri restano sotto.
const BOOST_SPEED = 200 / (3.6 * 1.025);
export const EDGE_MARGIN = .55;
const MAX_TURN_RATIO = .84;
const DRIFT_BASE = .34, DRIFT_GAIN = .66, DRIFT_AUTHORITY = 1.18, DRIFT_RESPONSE = 5.6;
const DRIFT_BLEND_IN = 6.5, DRIFT_BLEND_OUT = 8.5, DRIFT_ENTRY = .16;
const DRIFT_SLIP_BASE = .28, DRIFT_SLIP_GAIN = .22, DRIFT_SLIP_RESPONSE = 5.5;
const DRIFT_MAX = 1.6, DRIFT_MIN = .5, DRIFT_RATE = .8, BOOST_MIN = .5, BOOST_GAIN = .8;
function authority(speed) {
  return (6 + speed * 0.16) * Math.max(.001, Math.min(1, speed / 6));
}
// Cap the outward push to what a full steering lock can hold, so speed stays in the player's hands.
function turnForce(curvature, speed) {
  const max = MAX_TURN_RATIO * authority(speed);
  return clamp(curvature * speed * speed * CORNER_FORCE * (1 - CURVE_ASSIST), -max, max);
}
function driftSteer(driftDir, inSteer) {
  return driftDir * (DRIFT_BASE + DRIFT_GAIN * clamp(inSteer, -1, 1)) * DRIFT_AUTHORITY;
}
// --- Oggetti e cubi magici ---
const TURBO_TIME = 2, STAR_TIME = 3.5, SHIELD_TIME = 8, SLOW_TIME = 2.2, SLOW_SPEED = 25, STAR_SPEED = 45;
const SPIN_TIME = 1, BOX_RADIUS = 1.7, BOX_RESPAWN = 3.5, BOX_LATERAL = [-.72, -.36, 0, .36, .72];
const SHOT_RADIUS = 2, SHOT_LATERAL = 1.35, HAZARD_LATERAL = 1.35, HAZARD_ARM = .5;
const ITEM_TABLES = {
  solo: [['turbo', .4], ['star', .35], ['shield', .25]],
  leader: [['banana', .42], ['shield', .18], ['snowball', .2], ['turbo', .2]],
  mid: [['turbo', .24], ['snowball', .2], ['banana', .12], ['star', .11], ['storm', .11], ['shield', .1], ['bigsnow', .12]],
  last: [['turbo', .25], ['star', .2], ['storm', .18], ['bigsnow', .15], ['shield', .07], ['snowball', .15]]
};
function seedRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pickWeighted(table, rng) {
  let total = 0;
  for (const [, weight] of table) total += weight;
  let roll = rng() * total;
  for (const [item, weight] of table) if ((roll -= weight) <= 0) return item;
  return table[table.length - 1][0];
}
function pickItem(race, r) {
  const n = race.racers.length;
  if (n < 2) return pickWeighted(ITEM_TABLES.solo, race.rng);
  const order = standings(race), index = order.indexOf(r);
  const table = index === 0 ? ITEM_TABLES.leader : index >= n - 2 ? ITEM_TABLES.last : ITEM_TABLES.mid;
  return pickWeighted(table, race.rng);
}
function spinout(r) {
  r.spin = SPIN_TIME;
  r.speed *= .55;
  r.drifting = false; r.charge = 0; r.boost = 0; r.slowed = 0;
}
// Star is immune; a shield absorbs one negative effect and breaks.
function hitRacer(r, kind, duration) {
  if (r.star > 0) return false;
  if (r.shield > 0) { r.shield = 0; return false; }
  if (kind === 'spin') { if (r.spin <= 0) spinout(r); }
  else if (kind === 'slow') { r.slowed = Math.max(r.slowed, duration || 1.3); r.boost = 0; }
  return true;
}
function racerAhead(race, r) {
  let best = null;
  for (const other of race.racers)
    if (other !== r && !other.retired && other.finishTime === null && other.s > r.s && (!best || other.s < best.s)) best = other;
  return best;
}
function racerBehind(race, r) {
  let best = null;
  for (const other of race.racers)
    if (other !== r && !other.retired && other.finishTime === null && other.s < r.s && (!best || other.s > best.s)) best = other;
  return best;
}
function raceLeader(race, exclude) {
  let best = null;
  for (const other of race.racers)
    if (other !== exclude && !other.retired && other.finishTime === null && (!best || other.s > best.s)) best = other;
  return best;
}
export function useItem(race, r) {
  if (!race || !r || !r.item || race.done || r.retired || r.finishTime !== null || r.spin > 0) return false;
  const item = r.item;
  if (item === 'turbo') r.boost = Math.max(r.boost, TURBO_TIME);
  else if (item === 'star') { r.star = Math.max(r.star, STAR_TIME); r.slowed = 0; }
  else if (item === 'shield') r.shield = Math.max(r.shield, SHIELD_TIME);
  else if (item === 'storm') {
    for (const other of race.racers) {
      if (other === r || other.retired || other.finishTime !== null) continue;
      hitRacer(other, 'slow', SLOW_TIME);
    }
  } else if (item === 'snowball') {
    const target = racerAhead(race, r);
    race.shots.push({ owner: r.id, s: r.s + 2.4, offset: r.offset,
      speed: Math.max(40, r.speed + 16), target: target ? target.id : null, life: 6, big: false });
  } else if (item === 'bigsnow') {
    const target = raceLeader(race, r);
    race.shots.push({ owner: r.id, s: r.s + 2.4, offset: r.offset,
      speed: Math.max(38, r.speed + 8), target: target ? target.id : null, life: 8, big: true });
  } else if (item === 'banana') {
    race.hazards.push({ owner: r.id, s: r.s - 2.6, offset: r.offset, life: 25, arm: HAZARD_ARM });
  } else return false;
  r.item = null;
  r.itemAge = 0;
  return true;
}
export function createRace(slots) {
  if (!Array.isArray(slots) || !slots.length || slots.length > 8) throw new RangeError('Serve da 1 a 8 piloti');
  const ids = new Set();
  const racers = slots.map((slot, index) => {
    if (!slot || slot.id == null || ids.has(slot.id)) throw new TypeError('ID pilota mancante o duplicato');
    ids.add(slot.id);
    const loadout = normalizeLoadout(slot.loadout);
    return {
      id: slot.id, name: String(slot.name ?? 'Pilota'), color: slot.color || '#ff735e', bot: !!slot.bot, index,
      number: slot.number ?? index + 1,
      loadout, stats: vehicleStats(loadout), lapIndex: null, lapStart: null, bestLap: null,
      s: -2.8 - Math.floor(index / 2) * 3.2, offset: index % 2 ? 2.15 : -2.15,
      speed: 0, lateral: 0, steer: 0, drifting: false, driftDir: 0, driftBlend: 0, slip: 0, charge: 0, boost: 0, wallCooldown: 0,
      item: null, itemAge: 0, star: 0, shield: 0, slowed: 0, spin: 0,
      finishTime: null, lostFor: 0, idleFor: 0, retired: false
    };
  });
  const seed = (slots.seed ?? (typeof window !== 'undefined'
    ? ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) : 0x51f15e)) >>> 0;
  const boxes = [];
  for (const fraction of [.12, .30, .48, .66, .84])
    for (const lateral of BOX_LATERAL)
      boxes.push({ s: TRACK_LENGTH * fraction, offset: HALF_WIDTH * lateral, active: true, respawn: 0 });
  return {racers, humans: racers.filter(r => !r.bot), countdown: COUNTDOWN, elapsed: 0,
    firstHumanFinish: null, done: false, boxes, hazards: [], shots: [], rng: seedRng(seed)};
}

export function retireRacer(race, id) {
  if (!race || race.done) return false;
  const racer = race.humans.find(entry => entry.id === id);
  if (!racer || racer.retired || racer.finishTime !== null) return false;
  racer.retired = true;
  racer.speed = racer.lateral = 0;
  racer.drifting = false;
  racer.item = null;
  return true;
}

function drive(r, dt, input) {
  trackAt(r.s, road);
  let steerInput, gas, drift, target = CRUISE;
  if (r.bot || r.finishTime !== null) {
    trackAt(r.s + 12, ahead);
    trackAt(r.s + 25, farther);
    const curve = ahead.curvature * 0.65 + farther.curvature * 0.35;
    const line = clamp(curve * 110, -4.5, 4.5) + 1.1 * Math.sin(r.s * 0.012 + r.index * 2.1);
    const want = ((line - r.offset) * 3.0 - r.lateral * 0.75 + turnForce(road.curvature, r.speed)) /
      (authority(r.speed) * r.stats.steering);
    if (r.drifting) {
      const dir = r.driftDir || Math.sign(want) || 1;
      steerInput = dir * clamp((want / (DRIFT_AUTHORITY * dir * r.stats.drift) - DRIFT_BASE) / DRIFT_GAIN, -1, 1);
      drift = r.finishTime === null && Math.abs(curve) > .012 && want * dir > 0;
    } else {
      steerInput = clamp(want, -1, 1);
      drift = r.finishTime === null && Math.abs(curve) > .018 && Math.abs(want) > .32 && r.speed > 15;
    }
    target = r.finishTime !== null ? 18 : CRUISE + 1.3 + (r.index % 3) * .35;
    gas = true;
  } else {
    steerInput = input?.connected ? clamp(Number(input.steer) || 0, -1, 1) : 0;
    gas = !!(input?.connected && input.gas);
    drift = !!(input?.connected && input.drift);
    if (!input?.connected) r.lostFor += dt;
    else r.lostFor = 0;
  }
  if (r.spin > 0) {
    r.spin = Math.max(0, r.spin - dt);
    steerInput = 0; gas = false; drift = false;
  }
  r.steer += (steerInput - r.steer) * Math.min(1, dt * 10);
  if (r.drifting && (!drift || r.speed < 6)) {
    if (!drift && r.charge >= DRIFT_MIN) r.boost = Math.max(r.boost, (BOOST_MIN + r.charge * BOOST_GAIN) * r.stats.drift);
    r.drifting = false; r.charge = 0;
  } else if (!r.drifting && drift && r.speed > 10 && Math.abs(r.steer) > DRIFT_ENTRY) {
    r.drifting = true; r.driftDir = Math.sign(r.steer); r.charge = 0;
  }
  r.driftBlend += ((r.drifting ? 1 : 0) - r.driftBlend) * Math.min(1, dt * (r.drifting ? DRIFT_BLEND_IN : DRIFT_BLEND_OUT));
  if (!r.drifting && r.driftBlend < .002) r.driftBlend = 0;
  let slipTarget = 0;
  if (r.drifting) {
    const inSteer = clamp(r.steer * r.driftDir, -1, 1);
    if (inSteer > -.2) r.charge = Math.min(DRIFT_MAX, r.charge + dt * DRIFT_RATE * (.85 + .15 * Math.max(0, inSteer)));
  } else r.charge = 0;
  if (r.driftBlend > 0) {
    const dir = r.driftDir || 1, inSteer = clamp(r.steer * dir, -1, 1);
    slipTarget = dir * (DRIFT_SLIP_BASE + DRIFT_SLIP_GAIN * inSteer) * Math.min(1, r.speed / 16) * r.driftBlend;
  }
  r.slip += (slipTarget - r.slip) * Math.min(1, dt * DRIFT_SLIP_RESPONSE);
  if (r.boost > 0) r.boost = Math.max(0, r.boost - dt);
  if (r.star > 0) r.star = Math.max(0, r.star - dt);
  if (r.shield > 0) r.shield = Math.max(0, r.shield - dt);
  if (r.slowed > 0) r.slowed = Math.max(0, r.slowed - dt);
  if (r.finishTime === null) {
    target *= r.stats.speed;
    const grip = r.stats.steering * (1 + (r.stats.drift - 1) * r.driftBlend);
    if (grip < 1) {
      // Low grip costs speed in bends; straight speed and item targets stay unchanged.
      const load = Math.abs(turnForce(road.curvature, target)) / authority(target);
      target *= 1 - (1 - grip) * load * 1.5;
    }
  }
  if (r.boost > 0 && r.finishTime === null) target = BOOST_SPEED * r.stats.speed;
  if (r.star > 0 && r.finishTime === null) target = Math.max(target, STAR_SPEED * r.stats.speed);
  if (r.slowed > 0) target = Math.min(target, SLOW_SPEED);
  const acceleration = r.boost > 0 ? 23 * r.stats.acceleration : gas ? 11.5 * r.stats.acceleration : -6.5;
  if (!gas && r.boost <= 0) r.speed = Math.max(0, r.speed + acceleration * dt);
  else if (r.speed < target) r.speed = Math.min(target, r.speed + acceleration * dt);
  else r.speed = Math.max(target, r.speed - BOOST_DECAY * dt);
  const edge = HALF_WIDTH + EDGE_MARGIN;
  // Drift blends smoothly from direct steering into a wheel-controlled slip angle.
  const dir = r.driftDir || 1;
  const driftEff = driftSteer(dir, r.steer * dir) * r.stats.drift;
  const steerEff = r.steer + (driftEff - r.steer) * r.driftBlend;
  const desired = steerEff * authority(r.speed) * r.stats.steering - turnForce(road.curvature, r.speed);
  r.lateral += (desired - r.lateral) * Math.min(1, dt * (r.drifting ? DRIFT_RESPONSE : 6));
  r.offset += r.lateral * dt;
  r.wallCooldown = Math.max(0, r.wallCooldown - dt);
  if (Math.abs(r.offset) > edge) {
    const sign = Math.sign(r.offset), impact = r.lateral * sign;
    r.offset = sign * edge;
    if (impact > 0) {
      // The barrier sits past the curb, so the whole painted road is usable at full speed;
      // scraping the barrier bleeds speed in proportion to how hard the kart pushes into it.
      if (r.wallCooldown === 0) {
        r.speed *= 1 - .22 * Math.min(1, impact / 7);
        r.wallCooldown = .22;
      }
      r.lateral = -sign * Math.min(4, Math.max(1, impact * .3));
    }
  }
  r.s += r.speed * dt;
}

export function stepRace(race, dt, inputs = new Map()) {
  if (!Number.isFinite(dt) || dt <= 0) return;
  dt = Math.min(dt, 0.1);
  if (race.countdown > 0) {
    race.countdown -= dt;
    if (race.countdown > 0) return;
    dt = -race.countdown;
    race.countdown = 0;
    if (dt < 1e-8) return;
  }
  const finish = TRACK_LENGTH * LAPS;
  for (const box of race.boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
    }
  }
  for (const r of race.racers) {
    if (r.retired) continue;
    const old = r.s;
    const control = inputs.get(r.id);
    drive(r, dt, control);
    if (r.finishTime === null && r.s > old) {
      // Only consecutive line crossings form a timed lap; the grid approach and teleports never do.
      if (old === 0 && race.elapsed === 0 && r.lapIndex === null) { r.lapIndex = 0; r.lapStart = 0; }
      const first = Math.floor(old / TRACK_LENGTH) + 1, last = Math.floor(r.s / TRACK_LENGTH);
      if (r.s - old > 12) {
        r.lapIndex = Math.min(LAPS, Math.max(r.lapIndex ?? 0, last));
        r.lapStart = null;
      } else {
        for (let lap = first; lap <= last && lap <= LAPS; lap++) {
          const crossing = race.elapsed + (lap * TRACK_LENGTH - old) / (r.s - old) * dt;
          if (r.lapIndex === lap - 1 && r.lapStart !== null) {
            const duration = crossing - r.lapStart;
            if (duration > 0) r.bestLap = Math.min(r.bestLap ?? Infinity, duration);
          }
          r.lapIndex = lap;
          r.lapStart = crossing;
        }
      }
    }
    if (r.finishTime === null && r.s >= finish) {
      const fraction = clamp((finish - old) / (r.s - old), 0, 1);
      r.finishTime = race.elapsed + fraction * dt;
      if (!r.bot) race.firstHumanFinish = Math.min(race.firstHumanFinish ?? Infinity, r.finishTime);
    }
    if (!r.bot && r.finishTime === null) {
      r.idleFor = control?.connected && !control.gas && r.speed < 1 ? r.idleFor + dt : 0;
      if (r.idleFor >= IDLE_RETIRE_AFTER && retireRacer(race, r.id)) continue;
    }
    if (r.item) r.itemAge += dt;
    if (r.item || r.finishTime !== null || r.spin > 0) continue;
    for (const box of race.boxes) {
      if (!box.active) continue;
      const lap = Math.floor((old - box.s) / TRACK_LENGTH);
      const cross = box.s + (lap + 1) * TRACK_LENGTH;
      if (old < cross && r.s >= cross && Math.abs(r.offset - box.offset) <= BOX_RADIUS) {
        box.active = false;
        box.respawn = BOX_RESPAWN;
        r.item = pickItem(race, r);
        r.itemAge = 0;
        break;
      }
    }
  }
  // Snowballs: fly forward, home sideways on their target, spin out the first kart they meet.
  for (const shot of race.shots) {
    if (shot.life <= 0) continue;
    shot.life -= dt;
    shot.s += shot.speed * dt;
    if (shot.target) {
      const target = race.racers.find(r => r.id === shot.target);
      if (target && !target.retired) shot.offset += clamp((target.offset - shot.offset) * 5, -(shot.big ? 12 : 9), shot.big ? 12 : 9) * dt;
    }
    const reach = shot.big ? 2.8 : SHOT_RADIUS, width = shot.big ? 2.3 : SHOT_LATERAL;
    for (const r of race.racers) {
      if (r.retired || r.id === shot.owner) continue;
      const gap = Math.abs(wrap(shot.s - r.s + TRACK_LENGTH / 2, TRACK_LENGTH) - TRACK_LENGTH / 2);
      if (gap < reach && Math.abs(shot.offset - r.offset) < width) {
        hitRacer(r, 'spin');
        shot.life = 0;
        break;
      }
    }
  }
  if (race.shots.some(shot => shot.life <= 0)) race.shots = race.shots.filter(shot => shot.life > 0);
  // Bananas: stay on the road until somebody runs into them.
  for (const hazard of race.hazards) {
    if (hazard.life <= 0) continue;
    hazard.life -= dt;
    hazard.arm = Math.max(0, hazard.arm - dt);
    for (const r of race.racers) {
      if (r.retired || (hazard.arm > 0 && r.id === hazard.owner)) continue;
      const gap = Math.abs(wrap(hazard.s - r.s + TRACK_LENGTH / 2, TRACK_LENGTH) - TRACK_LENGTH / 2);
      if (gap < 1.5 && Math.abs(hazard.offset - r.offset) < HAZARD_LATERAL) {
        hitRacer(r, 'spin');
        hazard.life = 0;
        break;
      }
    }
  }
  if (race.hazards.some(hazard => hazard.life <= 0)) race.hazards = race.hazards.filter(hazard => hazard.life > 0);
  // Separate nearby karts, including those a lap apart.
  for (let i = 0; i < race.racers.length; i++) for (let j = i + 1; j < race.racers.length; j++) {
    const a = race.racers[i], b = race.racers[j];
    if (a.retired || b.retired) continue;
    const ds = Math.abs(wrap(a.s - b.s + TRACK_LENGTH / 2, TRACK_LENGTH) - TRACK_LENGTH / 2);
    const dx = a.offset - b.offset;
    if (ds < 1.7 && Math.abs(dx) < 1.35) {
      const sign = dx === 0 ? (i % 2 ? 1 : -1) : Math.sign(dx);
      const push = (1.35 - Math.abs(dx)) * 0.24;
      const edge = HALF_WIDTH + EDGE_MARGIN;
      a.offset = clamp(a.offset + sign * push, -edge, edge);
      b.offset = clamp(b.offset - sign * push, -edge, edge);
      if (a.s < b.s) a.speed *= 0.998;
      else b.speed *= 0.998;
    }
  }
  // CPU pilots decide when to use the item they hold.
  for (const r of race.racers) {
    if (!r.bot || !r.item || r.finishTime !== null || r.spin > 0) continue;
    let use = false;
    if (r.item === 'turbo' || r.item === 'star' || r.item === 'shield') use = r.itemAge > .2 + r.index * .04;
    else if (r.item === 'storm') use = r.itemAge > .35;
    else if (r.item === 'bigsnow') use = r.itemAge > .5 && (!!racerAhead(race, r) || r.itemAge > 4);
    else if (r.item === 'banana') {
      const behind = racerBehind(race, r);
      use = r.itemAge > 4.5 || !!(behind && r.s - behind.s < 16);
    } else if (r.item === 'snowball') {
      const ahead = racerAhead(race, r);
      use = r.itemAge > 3.5 || !!(ahead && ahead.s - r.s < 42);
    }
    if (use) useItem(race, r);
  }
  race.elapsed += dt;
  if (race.racers.every(r => r.finishTime !== null || r.retired || (!r.bot && r.lostFor >= 12))) race.done = true;
  if (!race.done && race.elapsed >= Math.max(240, TRACK_LENGTH * LAPS / 13)) race.done = true;
}

export function standings(race) {
  return [...race.racers].sort((a, b) => {
    if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
    if (a.finishTime !== null) return -1;
    if (b.finishTime !== null) return 1;
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    return b.s - a.s;
  });
}
export function raceResults(race) {
  return standings(race).map(({id, name, color, finishTime, bestLap}) => ({id, name, color, time: finishTime, bestLap}));
}

