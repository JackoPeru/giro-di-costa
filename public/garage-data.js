// Dati condivisi di veicoli e assetto. Script classico (niente moduli) per funzionare
// anche sui browser Android vecchi; in Node e nei moduli moderni passa da globalThis.
(function (root) {
  var VEHICLES = [
    {id:'classico', name:'Classico', description:'Equilibrato in ogni situazione.', stats:{speed:1, acceleration:1, steering:1, drift:1}},
    {id:'razzo', name:'Razzo', description:'Veloce sui rettilinei, più impegnativo in curva.', stats:{speed:1.025, acceleration:.94, steering:.94, drift:.95}},
    {id:'rally', name:'Rally', description:'Tiene bene la curva e la derapata, con meno ripresa.', stats:{speed:.998, acceleration:.96, steering:1.075, drift:1.12}},
    {id:'agilita', name:'Agilità', description:'Scatta in fretta e cambia direzione con facilità, con meno spinta in derapata.', stats:{speed:.997, acceleration:1.09, steering:1.085, drift:.92}}
  ];
  var ENGINES = [
    {id:'serie', name:'Di serie', description:'Prestazioni equilibrate.', stats:{speed:1, acceleration:1}},
    {id:'ripresa', name:'Ripresa', description:'Più accelerazione, meno velocità massima.', stats:{speed:.988, acceleration:1.10}},
    {id:'allungo', name:'Allungo', description:'Più velocità massima, meno accelerazione.', stats:{speed:1.012, acceleration:.90}}
  ];
  var TIRES = [
    {id:'serie', name:'Di serie', description:'Aderenza e derapata equilibrate.', stats:{steering:1, drift:1}},
    {id:'aderenza', name:'Aderenza', description:'Sterzo più pronto, meno spinta in uscita di derapata.', stats:{steering:1.045, drift:.92}},
    {id:'derapata', name:'Derapata', description:'Più spinta in uscita di derapata, sterzo meno pronto.', stats:{steering:.97, drift:1.12}}
  ];
  function pick(obj, key, choices) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) return choices[0].id;
    for (var i = 0; i < choices.length; i++) if (choices[i].id === obj[key]) return obj[key];
    return choices[0].id;
  }
  function normalizeLoadout(value) {
    var obj = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    return {vehicle:pick(obj, 'vehicle', VEHICLES), engine:pick(obj, 'engine', ENGINES), tires:pick(obj, 'tires', TIRES)};
  }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0];
  }
  function vehicleStats(value) {
    var loadout = normalizeLoadout(value);
    var car = byId(VEHICLES, loadout.vehicle).stats;
    var engine = byId(ENGINES, loadout.engine).stats;
    var tires = byId(TIRES, loadout.tires).stats;
    return {speed:car.speed * engine.speed, acceleration:car.acceleration * engine.acceleration,
      steering:car.steering * tires.steering, drift:car.drift * tires.drift};
  }
  root.GIRO_GARAGE_DATA = {VEHICLES:VEHICLES, ENGINES:ENGINES, TIRES:TIRES, normalizeLoadout:normalizeLoadout, vehicleStats:vehicleStats};
})(typeof globalThis !== 'undefined' ? globalThis : this);
