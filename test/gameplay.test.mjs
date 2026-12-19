import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSES } from '../public/courses.mjs';
import { VEHICLES, vehicleStats } from '../public/garage.mjs';
import { createGrandPrix, grandPrixStandings, recordRound, roundGrid } from '../public/grand-prix.mjs';
import { createRace, IDLE_RETIRE_AFTER, raceResults, retireRacer, selectCourse, stepRace } from '../public/track.mjs';

const drivers = Array.from({ length: 8 }, (_, i) => ({
  id: 'driver-' + i, name: 'Pilota ' + (i + 1), bot: i >= 2,
  loadout: { vehicle: VEHICLES[i % VEHICLES.length].id }
}));

test('otto kart finiscono sui dodici tracciati con un tempo e un giro valido', () => {
  for (const [index, course] of COURSES.entries()) {
    selectCourse(course.id);
    const roster = drivers.map(driver => ({ ...driver, bot: true }));
    roster.seed = 3456 + index;
    const race = createRace(roster);
    for (let frame = 0; frame < 36000 && !race.done; frame++) stepRace(race, 1 / 60);
    assert.ok(race.done, course.name);
    const results = raceResults(race);
    assert.equal(results.length, 8);
    assert.ok(results.every(row => row.time > 0 && row.bestLap > 0), course.name);
  }
});

test('GP conta ritiri, riserve e punti senza perdere l’identità dei piloti', () => {
  const series = createGrandPrix('neve', drivers);
  const resultsFor = grid => grid.map(({ id }, index) => ({ id, time: 110 + index, bestLap: 32 + index }));
  const first = recordRound(series, resultsFor(series.grid));
  assert.deepEqual(first.results.map(row => row.points), [15, 12, 10, 8, 6, 4, 2, 1]);

  const tuning = { vehicle: 'rally', engine: 'ripresa', tires: 'aderenza' };
  const active = [{ ...drivers[0], connected: true, ready: true, loadout: tuning }];
  const second = roundGrid(series, active);
  assert.equal(second.length, 8);
  assert.equal(second.filter(driver => !driver.bot).length, 1);
  assert.deepEqual(second[0].loadout, tuning);
  assert.notDeepEqual(vehicleStats(second[0].loadout), vehicleStats(drivers[0].loadout));
  const reserve = second.find(driver => driver.reserve);
  assert.ok(reserve?.bot);
  assert.notEqual(reserve.id, drivers[1].id);
  const round = recordRound(series, resultsFor(second), second);
  assert.equal(round.results.length, 8);
  assert.equal(round.results.find(row => row.id === reserve.id).points, 0);
  const total = grandPrixStandings(series);
  assert.equal(total.find(row => row.id === drivers[1].id).points, 12);
  assert.ok(!total.some(row => row.id === reserve.id));

  const returning = [...active, { ...drivers[1], connected: true, ready: true }];
  const third = roundGrid(series, returning);
  assert.equal(third[1].id, drivers[1].id);
  assert.equal(third[1].bot, false);
  const dnf = resultsFor(third);
  dnf[0].time = null;
  const retired = recordRound(series, dnf, third).results[0];
  assert.equal(retired.place, null);
  assert.equal(retired.points, 0);
  recordRound(series, resultsFor(third), third);
  assert.throws(() => recordRound(series, [], third), /concluso/);
});

test('ritiro manuale e sosta prolungata tengono in gara i piloti in movimento', () => {
  selectCourse('1');
  const race=createRace(drivers);
  race.countdown=0;
  const [idle, active]=race.humans;
  const controls=new Map([
    [idle.id,{connected:true,gas:false}],
    [active.id,{connected:true,gas:true}]
  ]);
  for(let n=0;n<60*(IDLE_RETIRE_AFTER+1);n++) stepRace(race,1/60,controls);
  assert.equal(idle.retired,true);
  assert.equal(active.retired,false);
  assert.ok(active.s>100);
  assert.equal(retireRacer(race,idle.id),false);
  assert.equal(retireRacer(race,race.racers[2].id),false);
  assert.equal(retireRacer(race,active.id),true);
  const position=active.s;
  for(let n=0;n<120;n++) stepRace(race,1/60,controls);
  assert.equal(active.s,position);
  assert.equal(raceResults(race).find(row=>row.id===active.id).time,null);
});
