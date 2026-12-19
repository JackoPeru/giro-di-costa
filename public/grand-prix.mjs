export const CUPS = [
  { id: 'neve', name: 'GP della Neve', courses: ['1', '4', '7', '10'] },
  { id: 'luci', name: 'GP delle Luci', courses: ['2', '5', '8', '12'] },
  { id: 'avventura', name: 'GP Avventura', courses: ['3', '6', '9', '11'] }
];

export const GRAND_PRIX_POINTS = [15, 12, 10, 8, 6, 4, 2, 1];

export function createGrandPrix(cupId, grid) {
  const cup = CUPS.find(entry => entry.id === cupId);
  if (!cup) throw new RangeError('Gran Premio sconosciuto');
  return { cup, grid: grid.map(player => ({ ...player })), rounds: [] };
}

export function roundGrid(series, roster) {
  const live = new Map(roster.filter(player => player.connected && player.ready).map(player => [player.id, player]));
  const names = new Set(series.grid.map(player => player.name));
  return series.grid.map((player, index) => {
    if (player.bot) return { ...player };
    const driver = live.get(player.id);
    if (driver) return { ...player, loadout: { ...driver.loadout } };
    let name = 'CPU Riserva ' + (index + 1);
    while (names.has(name)) name += ' R';
    names.add(name);
    return { id: 'reserve-' + index, name, color: player.color, bot: true, reserve: true };
  });
}

export function recordRound(series, order, grid = series.grid) {
  const courseId = series.cup.courses[series.rounds.length];
  if (!courseId) throw new RangeError('Gran Premio concluso');
  const drivers = new Map(grid.map(player => [player.id, player]));
  const seen = new Set();
  const results = [];
  let position = 0;
  for (const result of order) {
    const player = drivers.get(result.id);
    if (!player || seen.has(result.id)) continue;
    seen.add(result.id);
    const time = Number.isFinite(result.time) && result.time >= 0 ? result.time : null;
    const bestLap = Number.isFinite(result.bestLap) && result.bestLap > 0 ? result.bestLap : null;
    const place = time === null ? null : ++position;
    results.push({
      id: player.id, name: player.name, color: player.color, time, bestLap,
      place, points: place === null || player.reserve ? 0 : GRAND_PRIX_POINTS[place - 1] ?? 0
    });
  }
  for (const player of grid) {
    if (!seen.has(player.id)) results.push({
      id: player.id, name: player.name, color: player.color, time: null, bestLap: null,
      place: null, points: 0
    });
  }
  const round = { courseId, results };
  series.rounds.push(round);
  return round;
}

export function grandPrixStandings(series) {
  const drivers = new Map(series.grid.map(({ id, name, color }) =>
    [id, { id, name, color, points: 0, finished: 0, time: null, bestLap: null, bestCourse: null }]));
  for (const round of series.rounds) {
    for (const result of round.results) {
      const score = drivers.get(result.id);
      if (!score) continue;
      score.points += result.points;
      if (result.time !== null) {
        score.finished++;
        score.time = (score.time ?? 0) + result.time;
      }
      if (result.bestLap !== null && (score.bestLap === null || result.bestLap < score.bestLap)) {
        score.bestLap = result.bestLap;
        score.bestCourse = round.courseId;
      }
    }
  }
  return [...drivers.values()].sort((a, b) => b.points - a.points || b.finished - a.finished ||
    (a.time ?? Infinity) - (b.time ?? Infinity) ||
    (a.bestLap ?? Infinity) - (b.bestLap ?? Infinity));
}
