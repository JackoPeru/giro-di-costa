// Volante del telefono. Script classico in sintassi ES5, senza moduli né API recenti:
// funziona anche su Android 6 e browser vecchi.
(function () {
  'use strict';

  var garage = (typeof window !== 'undefined' && window.GIRO_GARAGE_DATA) ? window.GIRO_GARAGE_DATA : null;
  var vehicles = garage ? garage.VEHICLES : VEHICLES;
  var engines = garage.ENGINES;
  var tires = garage.TIRES;
  var normalizeGarageBase = garage ? garage.normalizeLoadout : normalizeLoadout;
  var statsOf = garage ? garage.vehicleStats : vehicleStats;

  var setup = document.querySelector('#setup');
  var controls = document.querySelector('#controls');
  var activate = document.querySelector('#activate');
  var nameInput = document.querySelector('#name');
  var message = document.querySelector('#message');
  var wheelStatus = document.querySelector('#wheelStatus');
  var gas = document.querySelector('#gas');
  var drift = document.querySelector('#drift');
  var vehicleChoices = document.querySelector('#vehicleChoices');
  var engineChoice = document.querySelector('#engineChoice');
  var tireChoice = document.querySelector('#tireChoice');
  var garageSummary = document.querySelector('#garageSummary');
  var garageDesc = document.querySelector('#garageDesc');
  var garageStats = document.querySelector('#garageStats');
  var steeringPreview = document.querySelector('#steeringPreview');
  var previewWheel = document.querySelector('.preview-wheel');
  var padIdentity = document.querySelector('#padIdentity');
  var wheelIdentity = document.querySelector('#wheelIdentity');
  var permissionHelp = document.querySelector('#permissionHelp');
  var permissionTitle = document.querySelector('#permissionTitle');
  var permissionLead = document.querySelector('#permissionLead');
  var permissionSteps = document.querySelector('#permissionSteps');
  var permissionRetry = document.querySelector('#permissionRetry');
  var permissionCopy = document.querySelector('#permissionCopy');

  function queryParam(name) {
    var match = new RegExp('[?&]' + name + '=([^&]*)').exec(location.search || '');
    if (!match) return null;
    try { return decodeURIComponent(match[1].replace(/\+/g, ' ')); }
    catch (e) { return match[1]; }
  }
  var pairingKey = queryParam('k');
  var sessionKey = 'giro-pad-' + pairingKey;

  function storageGet(key) {
    try { return sessionStorage.getItem(key); } catch (e) { return null; }
  }
  function storageSet(key, value) {
    try { sessionStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  var id = storageGet(sessionKey);
  var socket;
  var active = false;
  var calibrated = false;
  var listening = false;
  var neutralAngle = 0;
  var wheelAngle = 0;
  var steer = 0;
  var lastSample = 0;
  var calibrateTimeout;
  var denied = false;
  var reconnectMs = 250;
  var keepAwake;
  var activating = false;
  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1);
  var isEmbedded = /FBAN|FBAV|FB_IAB|Instagram|Line\/|WhatsApp|MicroMessenger|Snapchat|TikTok|musical_ly|GSA\/|; wv\)/i.test(ua);
  var isOtherIOS = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|YaBrowser|DuckDuckGo/i.test(ua);
  var phase = 'lobby';
  var paused = false;
  var playing = false;
  var loadout = readStoredGarage() || normalizeGarage();
  var garageDirty = false;
  var garageSent = null;
  var notReadyPending = false;
  var pointers = {};

  function hasOwn(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
  function finite(value) { return typeof value === 'number' && isFinite(value); }
  function socketOpen() { return !!(socket && socket.readyState === WebSocket.OPEN); }
  function addChildren(parent, nodes) {
    if (typeof parent.append === 'function') { parent.append.apply(parent, nodes); return; }
    for (var i = 0; i < nodes.length; i++) parent.appendChild(nodes[i]);
  }
  function replaceNodeChildren(parent, nodes) {
    if (typeof parent.replaceChildren === 'function') { parent.replaceChildren.apply(parent, nodes); return; }
    while (parent.firstChild) parent.removeChild(parent.firstChild);
    for (var i = 0; i < nodes.length; i++) parent.appendChild(nodes[i]);
  }

  function degrees(angle) { return ((angle % 360) + 360) % 360; }
  function screenAngle() {
    // window.orientation uses the same sign on iOS and Android; Safari 16.4 reports screen.orientation.angle reversed.
    var angle = finite(window.orientation) ? window.orientation
      : (window.screen && window.screen.orientation ? window.screen.orientation.angle : null);
    return finite(angle) ? degrees(angle) : null;
  }
  function orientControls() {
    if (!calibrated) return;
    var current = screenAngle();
    var turn = current === null ? (innerWidth > innerHeight ? 0 : (wheelAngle === 90 ? 90 : 270))
      : degrees(wheelAngle - current);
    controls.dataset.turn = String(turn);
    try { controls.style.setProperty('--turn', turn + 'deg'); } catch (e) {}
    controls.style.transform = 'translate(-50%, -50%) rotate(' + turn + 'deg)';
  }

  function lockLandscape() {
    if (!calibrated) return;
    var orientation = window.screen && window.screen.orientation;
    if (!orientation || typeof orientation.lock !== 'function') return;
    var side = wheelAngle === 90 ? 'landscape-primary' : 'landscape-secondary';
    try {
      var result = orientation.lock(side);
      if (result && typeof result.catch === 'function') result.catch(function () {});
    } catch (e) {}
  }

  function requestWheelFullscreen() {
    var root = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    if (document.fullscreenEnabled && typeof root.requestFullscreen === 'function') {
      try {
        var result = root.requestFullscreen();
        if (result && typeof result.then === 'function') result.then(lockLandscape, function () {});
        else lockLandscape();
      } catch (e) {}
      return;
    }
    if (document.webkitFullscreenEnabled && typeof root.webkitRequestFullscreen === 'function') {
      try { root.webkitRequestFullscreen(); lockLandscape(); } catch (e) {}
    }
  }

  // Accept older saved vehicle IDs as well as complete setups.
  function normalizeGarage(value) {
    return normalizeGarageBase(value && typeof value === 'object' ? value : {vehicle: value});
  }
  function readStoredGarage() {
    try {
      var raw = localStorage.getItem('giro-garage');
      return raw ? normalizeGarage(JSON.parse(raw)) : null;
    } catch (e) { return null; }
  }
  function saveLoadout() {
    try { localStorage.setItem('giro-garage', JSON.stringify(loadout)); } catch (e) { /* storage unavailable */ }
  }
  var STAT_ROWS = [
    ['speed', 'Velocità', '#ff7b5a'],
    ['acceleration', 'Accelerazione', '#ffd166'],
    ['steering', 'Sterzo', '#5fd0e8'],
    ['drift', 'Derapata', '#8fe388']
  ];
  var statRanges = {};
  (function () {
    for (var r = 0; r < STAT_ROWS.length; r++) {
      var key = STAT_ROWS[r][0], min = Infinity, max = -Infinity;
      for (var v = 0; v < vehicles.length; v++)
        for (var e = 0; e < engines.length; e++)
          for (var t = 0; t < tires.length; t++) {
            var value = statsOf({vehicle: vehicles[v].id, engine: engines[e].id, tires: tires[t].id})[key];
            if (value < min) min = value;
            if (value > max) max = value;
          }
      statRanges[key] = {min: min, max: max};
    }
  })();
  var VEHICLE_ART = {
    classico: '<svg viewBox="0 0 120 72" aria-hidden="true" focusable="false">' +
      '<ellipse cx="60" cy="65" rx="47" ry="4.5" fill="#0a1c23" opacity=".55"/>' +
      '<rect x="6" y="42" width="12" height="5" rx="2.5" fill="#929f9b"/>' +
      '<rect x="17" y="24" width="5" height="13" rx="2" fill="#2b3d46"/>' +
      '<rect x="29" y="24" width="5" height="13" rx="2" fill="#2b3d46"/>' +
      '<path d="M12 25 Q12 22 15 22 L36 22 Q39 22 39 25 L39 28 L12 28 Z" fill="currentColor"/>' +
      '<path d="M12 25 Q12 22 15 22 L36 22" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>' +
      '<path d="M21 43 Q22 33 40 32 L78 32 Q95 34 104 42 L107 47 Q102 55 88 55 L27 55 Q17 53 21 43 Z" fill="currentColor"/>' +
      '<path d="M22 48 Q26 54 32 54 L86 54 Q100 54 104 49 L106 47 Q102 55 88 55 L27 55 Q19 53 22 48 Z" fill="#000" opacity=".2"/>' +
      '<path d="M36 37 Q58 35 82 38" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2.2" stroke-linecap="round"/>' +
      '<rect x="44" y="23" width="15" height="15" rx="4.5" fill="#33434e"/>' +
      '<ellipse cx="57" cy="31" rx="10" ry="11.5" fill="#e4af65"/>' +
      '<path d="M62 32 L76 35" stroke="#e5b973" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="77" cy="34" r="3.6" fill="none" stroke="#394951" stroke-width="2.6"/>' +
      '<circle cx="56" cy="16" r="11" fill="#f0dfb8"/>' +
      '<path d="M53 5.6 Q56 4.6 59 5.6 L59 10 Q56 9 53 10 Z" fill="#d2744d"/>' +
      '<rect x="61" y="12.4" width="9" height="6.4" rx="3.2" fill="#235566"/>' +
      '<rect x="91" y="44.5" width="13" height="7.5" rx="3.2" fill="#48555b"/>' +
      '<circle cx="100" cy="42" r="3" fill="#ffe38a"/>' +
      '<circle cx="30" cy="52" r="12" fill="#263843"/><circle cx="30" cy="52" r="7.2" fill="#a8b6a8"/><circle cx="30" cy="52" r="2.8" fill="#e4b65f"/>' +
      '<circle cx="89" cy="53" r="10" fill="#263843"/><circle cx="89" cy="53" r="6" fill="#a8b6a8"/><circle cx="89" cy="53" r="2.4" fill="#e4b65f"/>' +
      '</svg>',
    razzo: '<svg viewBox="0 0 120 72" aria-hidden="true" focusable="false">' +
      '<ellipse cx="60" cy="65" rx="52" ry="4.2" fill="#0a1c23" opacity=".55"/>' +
      '<rect x="16" y="28" width="4" height="13" rx="2" fill="#33434e"/>' +
      '<rect x="30" y="28" width="4" height="13" rx="2" fill="#33434e"/>' +
      '<path d="M6 22 L11 22 L11 36 L6 36 Z" fill="currentColor"/>' +
      '<path d="M10 24 Q10 21.5 13 21.5 L43 21.5 Q46 21.5 46 24 L46 27.5 L10 27.5 Z" fill="currentColor"/>' +
      '<path d="M10 24 Q10 21.5 13 21.5 L43 21.5" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/>' +
      '<path d="M22 44 Q46 42 62 36 L84 40 Q102 46 112 49 L118 52 L116 56 L26 56 Q18 54 22 44 Z" fill="currentColor"/>' +
      '<path d="M26 52 L112 53 L116 56 L26 56 Z" fill="#000" opacity=".22"/>' +
      '<path d="M60 38 Q84 42 108 49" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2" stroke-linecap="round"/>' +
      '<rect x="17" y="39" width="32" height="5" rx="2.2" fill="#1b2f36"/>' +
      '<path d="M34 31 Q34 26 39 26 L45 26 Q48 26 48 31 L48 38 L34 38 Z" fill="currentColor"/>' +
      '<rect x="37" y="28.5" width="5.5" height="4" rx="1.5" fill="#1b2f36"/>' +
      '<ellipse cx="57" cy="40" rx="13" ry="6" fill="#1b2f36"/>' +
      '<ellipse cx="57" cy="38" rx="9" ry="9" fill="#e4af65"/>' +
      '<path d="M63 38 L78 43" stroke="#e5b973" stroke-width="4.8" stroke-linecap="round"/>' +
      '<circle cx="79" cy="42.5" r="3.2" fill="none" stroke="#394951" stroke-width="2.4"/>' +
      '<circle cx="61" cy="25" r="9.5" fill="#f0dfb8"/>' +
      '<path d="M58.3 15.8 Q61 15 63.7 15.8 L63.7 19.6 Q61 18.8 58.3 19.6 Z" fill="#d2744d"/>' +
      '<rect x="65.5" y="22.6" width="8" height="5.6" rx="2.8" fill="#235566"/>' +
      '<rect x="12" y="43.5" width="6" height="5" rx="1.6" fill="#f48b52"/>' +
      '<rect x="102" y="54.6" width="16" height="4.2" rx="1.8" fill="currentColor"/>' +
      '<path d="M115 50 L119 50 L119 61 L115 61 Z" fill="#f4f4f4" opacity=".7"/>' +
      '<circle cx="27" cy="50" r="13" fill="#263843"/><circle cx="27" cy="50" r="7.8" fill="#a8b6a8"/><circle cx="27" cy="50" r="2.9" fill="#e4b65f"/>' +
      '<circle cx="98" cy="56" r="8.2" fill="#263843"/><circle cx="98" cy="56" r="4.8" fill="#a8b6a8"/><circle cx="98" cy="56" r="1.9" fill="#e4b65f"/>' +
      '</svg>',
    rally: '<svg viewBox="0 0 120 72" aria-hidden="true" focusable="false">' +
      '<ellipse cx="60" cy="66" rx="48" ry="4.2" fill="#0a1c23" opacity=".55"/>' +
      '<circle cx="17" cy="36" r="11" fill="#263843"/><circle cx="17" cy="36" r="6.2" fill="#a8b6a8"/><circle cx="17" cy="36" r="2.4" fill="#e4b65f"/>' +
      '<path d="M21 44 Q20 33 36 31 L74 30 Q93 33 104 41 L108 49 Q102 57 86 57 L27 57 Q15 54 21 44 Z" fill="currentColor"/>' +
      '<path d="M22 51 Q26 56 33 56.5 L86 56.5 Q100 56 105 50 L108 49 Q102 57 86 57 L27 57 Q17 54 21 46 Z" fill="#000" opacity=".2"/>' +
      '<path d="M34 37 Q56 34 80 37" fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M35 42 L33 18 L55 18 L53 42" fill="none" stroke="#33434e" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<rect x="26" y="12" width="30" height="6" rx="3" fill="#2b3d46"/>' +
      '<circle cx="32" cy="15" r="2.7" fill="#ffe38a"/><circle cx="39" cy="15" r="2.7" fill="#ffe38a"/><circle cx="46" cy="15" r="2.7" fill="#ffe38a"/><circle cx="53" cy="15" r="2.7" fill="#ffe38a"/>' +
      '<rect x="22" y="25" width="4.5" height="18" rx="2.2" fill="#929f9b"/>' +
      '<rect x="52" y="25" width="14" height="16" rx="4.5" fill="#33434a"/>' +
      '<ellipse cx="65" cy="32" rx="10" ry="11" fill="#e4af65"/>' +
      '<path d="M70 33 L84 37" stroke="#e5b973" stroke-width="5" stroke-linecap="round"/>' +
      '<circle cx="85" cy="36.5" r="3.4" fill="none" stroke="#394951" stroke-width="2.4"/>' +
      '<circle cx="65" cy="16" r="10.5" fill="#f0dfb8"/>' +
      '<path d="M62 6 Q65 5 68 6 L68 10.5 Q65 9.5 62 10.5 Z" fill="#d2744d"/>' +
      '<rect x="70.5" y="13.2" width="8.6" height="6.2" rx="3.1" fill="#235566"/>' +
      '<rect x="101" y="35" width="4.2" height="20" rx="2.1" fill="#33434e"/>' +
      '<rect x="107" y="39" width="4.2" height="16" rx="2.1" fill="#33434e"/>' +
      '<rect x="99" y="43" width="14" height="4" rx="2" fill="#33434e"/>' +
      '<circle cx="30" cy="50" r="14" fill="#263843"/><circle cx="30" cy="50" r="8.4" fill="#a8b6a8"/><circle cx="30" cy="50" r="3.1" fill="#e4b65f"/>' +
      '<circle cx="90" cy="51" r="13" fill="#263843"/><circle cx="90" cy="51" r="7.8" fill="#a8b6a8"/><circle cx="90" cy="51" r="2.9" fill="#e4b65f"/>' +
      '</svg>',
    agilita: '<svg viewBox="0 0 120 72" aria-hidden="true" focusable="false">' +
      '<ellipse cx="60" cy="65" rx="42" ry="4.2" fill="#0a1c23" opacity=".55"/>' +
      '<path d="M33 43 L26 8" stroke="#33434e" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M26 7 L47 12.5 L26 19 Z" fill="#f6df69"/>' +
      '<path d="M26 7 L37 9.8 L26 19 Z" fill="#fff" opacity=".25"/>' +
      '<path d="M21 45 Q22 33 40 31 L78 31 Q95 34 102 42 Q107 47 102 52 L91 56 L29 56 Q17 53 21 45 Z" fill="currentColor"/>' +
      '<path d="M22 51 Q26 55.5 32 55.5 L90 55.5 Q101 55 105 49 Q103 55 91 56 L29 56 Q18 53 21 47 Z" fill="#000" opacity=".2"/>' +
      '<path d="M35 37 Q55 34 79 37" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M40 43 L39 21 Q39 18 42 18 L54 18 Q57 18 57 21 L56 43" fill="none" stroke="#33434e" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<rect x="50" y="23" width="13" height="15" rx="4.2" fill="#34434a"/>' +
      '<ellipse cx="62" cy="31" rx="8.8" ry="10" fill="#e4af65"/>' +
      '<path d="M67 32 L80 36" stroke="#e5b973" stroke-width="4.6" stroke-linecap="round"/>' +
      '<circle cx="81" cy="35.5" r="3.2" fill="none" stroke="#394951" stroke-width="2.3"/>' +
      '<circle cx="62" cy="17.5" r="9.6" fill="#f0dfb8"/>' +
      '<path d="M59.3 8.5 Q62 7.7 64.7 8.5 L64.7 12.3 Q62 11.5 59.3 12.3 Z" fill="#d2744d"/>' +
      '<rect x="66.6" y="15" width="8.2" height="5.6" rx="2.8" fill="#235566"/>' +
      '<rect x="93" y="47.5" width="13" height="7.5" rx="3.4" fill="#48555b"/>' +
      '<circle cx="98" cy="43.5" r="4.6" fill="#ffe38a"/><circle cx="99.3" cy="42.2" r="1.6" fill="#fff" opacity=".75"/>' +
      '<rect x="17" y="46.5" width="5" height="5" rx="1.8" fill="#f48b52"/>' +
      '<circle cx="35" cy="54" r="9.6" fill="#263843"/><circle cx="35" cy="54" r="5.6" fill="#a8b6a8"/><circle cx="35" cy="54" r="2.2" fill="#e4b65f"/>' +
      '<circle cx="87" cy="54" r="9.6" fill="#263843"/><circle cx="87" cy="54" r="5.6" fill="#a8b6a8"/><circle cx="87" cy="54" r="2.2" fill="#e4b65f"/>' +
      '</svg>'
  };
  function findVehicle(vehicleId) {
    for (var i = 0; i < vehicles.length; i++) if (vehicles[i].id === vehicleId) return vehicles[i];
    return vehicles[0];
  }
  function vehicleButton(item) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'vehicle-card';
    button.dataset.id = item.id;
    button.setAttribute('aria-label', item.name + ': ' + item.description);
    var art = document.createElement('span');
    art.className = 'vehicle-art';
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML = VEHICLE_ART[item.id] || '';
    var label = document.createElement('span');
    label.className = 'vehicle-name';
    label.textContent = item.name;
    addChildren(button, [art, label]);
    button.addEventListener('click', function () { setGarage({vehicle: item.id}); });
    return button;
  }
  function renderGarage() {
    for (var i = 0; i < vehicleChoices.children.length; i++) {
      var button = vehicleChoices.children[i];
      button.setAttribute('aria-pressed', button.dataset.id === loadout.vehicle ? 'true' : 'false');
    }
    var vehicle = findVehicle(loadout.vehicle);
    engineChoice.value = loadout.engine;
    tireChoice.value = loadout.tires;
    garageSummary.textContent = vehicle.name + ' · ' + choiceName(engines, loadout.engine) +
      ' · ' + choiceName(tires, loadout.tires);
    garageDesc.textContent = vehicle.description;
    var stats = statsOf(loadout);
    var rows = [];
    for (var r = 0; r < STAT_ROWS.length; r++) {
      var key = STAT_ROWS[r][0], label = STAT_ROWS[r][1], color = STAT_ROWS[r][2];
      var range = statRanges[key];
      var share = range.max > range.min ? (stats[key] - range.min) / (range.max - range.min) : 1;
      var row = document.createElement('div');
      row.className = 'stat';
      var name = document.createElement('span');
      name.textContent = label;
      var track = document.createElement('i');
      var fill = document.createElement('b');
      fill.style.width = Math.round(28 + 72 * share) + '%';
      fill.style.background = color;
      addChildren(track, [fill]);
      addChildren(row, [name, track]);
      rows.push(row);
    }
    replaceNodeChildren(garageStats, rows);
  }
  function choiceName(choices, id) {
    for (var i = 0; i < choices.length; i++) if (choices[i].id === id) return choices[i].name;
    return choices[0].name;
  }
  function setGarage(change) {
    if (phase === 'race') { renderGarage(); return; }
    var next = normalizeGarage({
      vehicle: change.vehicle || loadout.vehicle,
      engine: change.engine || loadout.engine,
      tires: change.tires || loadout.tires
    });
    if (JSON.stringify(next) === JSON.stringify(loadout)) return;
    if (active) {
      active = false;
      notReadyPending = !send({type: 'not-ready'});
    }
    loadout = next;
    garageDirty = true;
    activate.disabled = true;
    saveLoadout();
    renderGarage();
    paintMode();
    flushGarage();
  }
  function flushGarage() {
    if (notReadyPending) {
      if (!send({type: 'not-ready'})) return;
      notReadyPending = false;
    }
    if (garageDirty && !garageSent && send({type: 'garage', loadout: loadout})) {
      garageSent = JSON.stringify(loadout);
    }
  }
  function fillChoice(select, choices) {
    var options = [];
    for (var i = 0; i < choices.length; i++) {
      var option = document.createElement('option');
      option.value = choices[i].id;
      option.textContent = choices[i].name;
      options.push(option);
    }
    replaceNodeChildren(select, options);
  }
  function buildGarage() {
    var cards = [];
    for (var i = 0; i < vehicles.length; i++) cards.push(vehicleButton(vehicles[i]));
    replaceNodeChildren(vehicleChoices, cards);
    fillChoice(engineChoice, engines);
    fillChoice(tireChoice, tires);
    engineChoice.addEventListener('change', function () { setGarage({engine: engineChoice.value}); });
    tireChoice.addEventListener('change', function () { setGarage({tires: tireChoice.value}); });
    renderGarage();
  }

  function send(value) {
    if (socket && socket.readyState === WebSocket.OPEN && socket.bufferedAmount < 4096) {
      socket.send(JSON.stringify(value));
      return true;
    }
    return false;
  }

  function status(text) {
    if (message.textContent !== text) message.textContent = text;
    wheelStatus.textContent = text;
    wheelStatus.hidden = !text;
  }

  function updateInput() {
    if (!playing || !active || paused) return;
    var hasSample = active && !document.hidden && performance.now() - lastSample < 500;
    send({
      type: 'input',
      steer: hasSample ? Math.round(steer * 1000) / 1000 : 0,
      gas: hasSample && gas.classList.contains('pressed'),
      drift: hasSample && drift.classList.contains('pressed')
    });
  }

  function releaseAll() {
    pointers = {};
    gas.classList.remove('pressed');
    drift.classList.remove('pressed');
    updateInput();
  }

  function paintMode() {
    var driving = playing && active;
    var spectating = phase === 'race' && !playing;
    setup.hidden = driving;
    controls.hidden = !driving;
    document.body.classList[driving ? 'add' : 'remove']('driving');
    steeringPreview.hidden = !calibrated;
    activate.textContent = active ? 'Volante pronto' : calibrated ? 'Conferma e attiva' : 'Attiva il volante';
    activate.disabled = spectating || active || activating || !socketOpen() || garageDirty || notReadyPending;
    if (driving) {
      orientControls();
      lockLandscape();
      status(paused ? 'Pausa' : '');
    } else if (spectating) {
      status('Gara in corso. Attendi la prossima partenza.');
    } else if (active) {
      status('Pronto. Attendi la prossima gara.');
    } else if (calibrated && socketOpen() && !garageDirty) {
      status('Sterza per provare. Conferma quando sei pronto.');
    }
  }

  function applyPhase(next, roomPaused, inGrid) {
    if (next !== 'lobby' && next !== 'race' && next !== 'intermission') return;
    var previous = phase;
    phase = next;
    playing = phase === 'race' && inGrid !== false;
    paused = phase === 'race' && !!roomPaused;
    if (!playing || paused) releaseAll();
    if (phase === 'lobby' && previous !== 'lobby') active = false;
    paintMode();
  }

  function markReady() {
    if ((phase === 'race' && !playing) || !socketOpen() || garageDirty || notReadyPending ||
        !send({type: 'ready'})) return;
    active = true;
    paintMode();
    preventSleep();
  }

  function showIdentity(player) {
    if (!player.number) return;
    padIdentity.textContent = wheelIdentity.textContent = 'Pilota ' + player.number;
    padIdentity.style.backgroundColor = wheelIdentity.style.backgroundColor = player.color;
    padIdentity.hidden = wheelIdentity.hidden = false;
  }

  function connect() {
    var endpoint = 'wss://' + (location.host || 'localhost') + '/pad?k=' + encodeURIComponent(pairingKey);
    if (id) endpoint += '&id=' + encodeURIComponent(id);
    socket = new WebSocket(endpoint);
    socket.addEventListener('message', function (event) {
      var data = JSON.parse(event.data);
      if (data.type === 'denied') {
        denied = true;
        status(data.reason + ' Ricarica la pagina per rientrare.');
        return;
      }
      if (data.type === 'kicked') {
        denied = true;
        active = false; activating = false; calibrated = false; listening = false;
        clearTimeout(calibrateTimeout);
        window.removeEventListener('deviceorientation', onOrientation);
        releaseAll();
        setup.hidden = false; controls.hidden = true;
        document.body.classList.remove('driving');
        activate.disabled = true;
        status((data.reason || 'Il PC ti ha rimosso dalla sala.') + ' Ricarica la pagina per rientrare.');
        return;
      }
      if (data.type === 'garage') {
        if (garageSent === JSON.stringify(loadout)) {
          loadout = normalizeGarage(data.loadout);
          garageDirty = false;
          saveLoadout();
          renderGarage();
        }
        garageSent = null;
        flushGarage();
        paintMode();
        return;
      }
      if (data.type === 'room') {
        // A race can start just before a setup change reaches the server.
        if (phase !== 'race' && data.phase === 'race' && data.playing === true && calibrated) {
          active = true;
          notReadyPending = false;
        }
        applyPhase(data.phase, data.paused, data.playing);
        return;
      }
      if (data.type !== 'joined') return;
      var resumed = data.player.id === id;
      id = data.player.id;
      showIdentity(data.player);
      storageSet(sessionKey, id);
      var saved = readStoredGarage();
      if (!garageDirty) {
        if (!resumed && saved && JSON.stringify(saved) !== JSON.stringify(normalizeGarage(data.player.loadout))) {
          // Nuovo abbinamento o sala riavviata: riprendi il mezzo scelto l'altra volta su questo telefono.
          loadout = saved;
          garageDirty = true;
          renderGarage();
        } else if (data.player.loadout) {
          loadout = normalizeGarage(data.player.loadout);
          saveLoadout();
          renderGarage();
        }
      }
      if (!nameInput.value) nameInput.value = storageGet('giro-name') || data.player.name;
      try { document.documentElement.style.setProperty('--accent', data.player.color); } catch (e) {}
      activate.disabled = garageDirty || activating;
      reconnectMs = 250;
      status('Scegli il mezzo, poi attiva il volante.');
      // A reconnect in the same live race can retain its calibrated wheel.
      if (active && resumed && data.phase === 'race' && data.playing !== false) {
        send({type: 'ready'});
      } else if (!data.player.ready) {
        active = false;
      }
      applyPhase(data.phase || 'lobby', data.paused, data.playing);
      updateInput();
      flushGarage();
    });
    socket.addEventListener('close', function (event) {
      garageSent = null;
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
    if (!finite(event.beta) || !finite(event.gamma)) return;
    var beta = event.beta * Math.PI / 180;
    var gamma = event.gamma * Math.PI / 180;
    var right = Math.sin(gamma) * Math.cos(beta);
    var top = Math.sin(beta);
    var gravity = Math.sqrt(right * right + top * top);
    if (gravity < .24) return;
    var roll = Math.atan2(right, top);
    if (!calibrated) {
      if (garageDirty || !socketOpen()) return;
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
      activating = false;
      hidePermissionHelp();
      markReady();
    }
    lastSample = performance.now();
    var difference = roll - neutralAngle;
    var angle = Math.atan2(Math.sin(difference), Math.cos(difference));
    var sign = angle > 0 ? 1 : (angle < 0 ? -1 : 0);
    var demand = sign * Math.min(1, Math.max(0, (Math.abs(angle) - .04) / .55));
    steer += (demand - steer) * .36;
    if (!playing) previewWheel.style.transform = 'rotate(' + Math.round(steer * 75) + 'deg)';
  }

  function preventSleep() {
    try {
      if (keepAwake && !keepAwake.released) return;
      var wakeLock = navigator.wakeLock;
      if (!wakeLock || typeof wakeLock.request !== 'function') return;
      var result = wakeLock.request('screen');
      if (result && typeof result.then === 'function') {
        result.then(function (sentinel) { keepAwake = sentinel; }, function () {});
      }
    } catch (e) {
      // Wake lock is optional on low battery or unsupported phones.
    }
  }

  function appendSensorState(baseLead) {
    if (typeof navigator === 'undefined' || !navigator.permissions || typeof navigator.permissions.query !== 'function') return;
    var names = ['accelerometer', 'gyroscope'];
    var states = {};
    var remaining = names.length;
    var applied = false;
    function apply() {
      if (applied) return;
      var summary = '';
      for (var i = 0; i < names.length; i++) {
        var state = states[names[i]];
        if (state === 'denied') summary = 'denied';
        else if (state === 'prompt' && summary !== 'denied') summary = 'prompt';
        else if (state === 'granted' && !summary) summary = 'granted';
      }
      if (!summary) return;
      applied = true;
      var message = summary === 'denied'
        ? 'Stato sensori: bloccati per questo sito. Reimposta le autorizzazioni del sito come sopra, poi ricarica.'
        : summary === 'prompt'
          ? 'Stato sensori: permesso non ancora richiesto. Tocca Riprova e scegli Consenti nel popup.'
          : 'Stato sensori: consentiti. Se non arriva movimento, controlla «Sensori disattivati» e il risparmio energetico, poi riavvia Chrome.';
      permissionLead.textContent = baseLead + ' ' + message;
    }
    for (var i = 0; i < names.length; i++) {
      (function (name) {
        try {
          var request = navigator.permissions.query({name: name});
          if (!request || typeof request.then !== 'function') {
            remaining--;
            if (!remaining) apply();
            return;
          }
          request.then(function (result) {
            states[name] = result && result.state;
            remaining--;
            if (!remaining) apply();
          }, function () {
            remaining--;
            if (!remaining) apply();
          });
        } catch (e) {
          remaining--;
          if (!remaining) apply();
        }
      })(names[i]);
    }
  }
  function showPermissionHelp(kind) {
    var title, lead;
    var steps = [];
    var copy = kind === 'denied' && (isEmbedded || (isIOS && isOtherIOS));
    if (kind === 'insecure') {
      title = 'Serve il collegamento HTTPS';
      lead = 'Il volante funziona solo aprendo il link HTTPS del QR nella lobby.';
      steps.push('Torna alla lobby del PC e inquadra il QR di “Collega i telefoni” con la fotocamera del telefono.');
      steps.push('Apri il link in Safari (iPhone) o Chrome (Android) e tocca “Apri il volante”.');
    } else if (kind === 'unavailable') {
      title = 'Sensori non disponibili';
      lead = 'Questo browser non espone i sensori di movimento.';
      steps.push('Apri il link del volante in Safari su iPhone o Chrome su Android.');
      steps.push('Se sei in un browser integrato (Instagram, WhatsApp, Facebook), scegli “Apri nel browser”.');
    } else if (kind === 'timeout') {
      title = 'Movimento non rilevato';
      lead = 'Il telefono non invia dati di movimento: controlla permessi e posizione.';
      if (isIOS) steps.push('Apri Impostazioni → Safari (su iOS 18: Impostazioni → App → Safari) e attiva Accesso a movimento e orientamento (Motion & Orientation Access).');
      else if (/Android/i.test(ua) && !isEmbedded) steps.push('Tocca l’icona accanto all’indirizzo → Autorizzazioni → «Sensori di movimento» (sui Chrome recenti può chiamarsi «Sensori di movimento e luce») → Consenti.');
      steps.push('Tieni il telefono in orizzontale, con lo schermo verso di te e inclinato verso l’alto, non appoggiato piatto.');
      steps.push('Ricarica la pagina e tocca Riprova; su iPhone usa Safari, su Android Chrome.');
      if (!isIOS && /Android/i.test(ua) && !isEmbedded) steps.push('Se non arriva ancora nulla, controlla che il riquadro «Sensori disattivati» sia spento (Impostazioni → Opzioni sviluppatore → Riquadri rapidi sviluppatore), disattiva il risparmio energetico e riavvia Chrome.');
    } else if (isIOS) {
      if (isOtherIOS || isEmbedded) {
        title = 'Apri il volante in Safari';
        lead = isEmbedded ? 'Questo browser integrato non mostra il popup del movimento.' : 'Su iPhone solo Safari concede l’accesso al movimento.';
        steps.push('Copia il link del volante e incollalo in Safari, oppure scegli “Apri in Safari” dal menu del browser.');
        steps.push('In Safari tocca Attiva il volante e rispondi Consenti al popup del sistema.');
        steps.push('Se il popup non compare: Impostazioni → Safari (su iOS 18: Impostazioni → App → Safari) → attiva Accesso a movimento e orientamento (Motion & Orientation Access).');
      } else {
        title = 'Permesso movimento non concesso';
        lead = 'Safari non ha mostrato il popup del sistema: il permesso è disattivato nelle Impostazioni o è stato negato prima per questo sito.';
        steps.push('Apri Impostazioni → Safari (su iOS 18: Impostazioni → App → Safari) e attiva Accesso a movimento e orientamento (Motion & Orientation Access).');
        steps.push('Torna qui e tocca Riprova: deve comparire il popup del sistema, scegli Consenti.');
        steps.push('Se il popup ancora non compare, Safari ricorda un rifiuto per questo sito: chiudi la scheda e riaprila in una finestra privata, oppure cancella i dati dei siti in Impostazioni → Safari → Avanzate → Dati dei siti web.');
      }
    } else if (/Android/i.test(ua)) {
      if (isEmbedded) {
        title = 'Apri il volante in Chrome';
        lead = 'Questo browser integrato non concede i sensori di movimento.';
        steps.push('Copia il link del volante e incollalo in Chrome, oppure scegli “Apri in Chrome” dal menu.');
        steps.push('In Chrome tocca Attiva il volante e, se compare il popup del sistema, scegli Consenti.');
      } else {
        title = 'Permesso movimento non concesso';
        lead = 'Chrome non ha concesso i sensori di movimento a questo sito. Il permesso è dentro Chrome, non in Impostazioni Android → App → Chrome → Autorizzazioni.';
        steps.push('Tocca l’icona accanto all’indirizzo (lucchetto o Impostazioni sito) → Autorizzazioni → «Sensori di movimento» (sui Chrome recenti può chiamarsi «Sensori di movimento e luce») → Consenti.');
        steps.push('Se la voce non c’è o il sito è già bloccato: nella stessa schermata tocca Reimposta autorizzazioni (oppure menu ⋮ → Impostazioni → Impostazioni sito → «Sensori di movimento» / «Sensori di movimento e luce» → Consenti ai siti). Poi ricarica la pagina e tocca Attiva il volante.');
        steps.push('Se Chrome mostra un popup «Consentire l’accesso ai sensori di movimento?», tocca Consenti. Se l’avevi chiuso o rifiutato, Chrome ricorda il rifiuto: usa Reimposta autorizzazioni e riprova.');
        steps.push('Su OnePlus/OxygenOS non cercare «Sensori di movimento» in Impostazioni Android → App → Chrome → Autorizzazioni: quel permesso non esiste. Se il sensore resta muto, spegni il riquadro «Sensori disattivati» (Impostazioni → Opzioni sviluppatore → Riquadri rapidi sviluppatore), disattiva il risparmio energetico e riavvia Chrome; puoi provare anche Firefox.');
      }
    } else {
      title = 'Permesso movimento non concesso';
      lead = 'Il browser non ha concesso l’accesso ai sensori di movimento.';
      steps.push('Apri il link del volante in Safari su iPhone o Chrome su Android.');
      steps.push('Tocca Attiva il volante e scegli Consenti nel popup del sistema.');
      steps.push('Sul PC puoi giocare con “Prova con tastiera”.');
    }
    permissionTitle.textContent = title;
    permissionLead.textContent = lead;
    var items = [];
    for (var i = 0; i < steps.length; i++) {
      var item = document.createElement('li');
      item.textContent = steps[i];
      items.push(item);
    }
    replaceNodeChildren(permissionSteps, items);
    permissionCopy.hidden = !copy;
    permissionCopy.textContent = 'Copia link';
    if (!isIOS && /Android/i.test(ua) && !isEmbedded && (kind === 'denied' || kind === 'timeout')) appendSensorState(lead);
    permissionHelp.hidden = false;
    if (permissionHelp.scrollIntoView) {
      try { permissionHelp.scrollIntoView({block: 'nearest'}); }
      catch (e) { permissionHelp.scrollIntoView(); }
    }
  }
  function hidePermissionHelp() {
    permissionHelp.hidden = true;
  }
  function requestMotionPermission(api) {
    try {
      var result = api.requestPermission();
      if (result && typeof result.then === 'function') return result;
      return {then: function (onOk) { onOk(result); }};
    } catch (error) {
      return {then: function (onOk, onFail) { if (onFail) onFail(error); }};
    }
  }
  function wheelDenied() {
    activating = false;
    activate.disabled = !socketOpen() || garageDirty;
    status('Serve il permesso movimento per usare il volante.');
    showPermissionHelp('denied');
  }
  function finishWheelStart() {
    // Fullscreen only after the consent popup: entering it while the prompt is
    // pending makes Chrome drop the prompt and answer "denied".
    requestWheelFullscreen();
    storageSet('giro-name', nameInput.value);
    send({type: 'name', name: nameInput.value});
    status('Tieni il telefono orizzontale, con lo schermo verso di te…');
    if (!listening) {
      listening = true;
      window.addEventListener('deviceorientation', onOrientation);
    }
    clearTimeout(calibrateTimeout);
    calibrateTimeout = setTimeout(function () {
      activating = false;
      activate.disabled = !socketOpen() || garageDirty;
      status('Sterzo non rilevato. Tieni il telefono orizzontale e inclinato verso di te, poi riprova.');
      window.removeEventListener('deviceorientation', onOrientation);
      listening = false;
      showPermissionHelp(isEmbedded || (isIOS && isOtherIOS) ? 'denied' : 'timeout');
    }, 10000);
  }
  function startWheel() {
    if ((phase === 'race' && !playing) || active || activating || garageDirty || notReadyPending || !socketOpen()) return;
    hidePermissionHelp();
    if (calibrated) {
      storageSet('giro-name', nameInput.value);
      send({type: 'name', name: nameInput.value});
      markReady();
      return;
    }
    var secure = window.isSecureContext;
    if (secure === false || (typeof secure === 'undefined' && location.protocol !== 'https:')) {
      status('Apri il volante dal link HTTPS del QR nella lobby.');
      showPermissionHelp('insecure');
      return;
    }
    var orientationApi = (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent) ? DeviceOrientationEvent
      : (window.DeviceOrientationEvent || null);
    if (!orientationApi && !('ondeviceorientation' in window)) {
      status('Sensori di movimento non disponibili in questo browser.');
      showPermissionHelp(isEmbedded || (isIOS && isOtherIOS) ? 'denied' : 'unavailable');
      return;
    }
    activating = true;
    // Ask for motion and orientation access inside the tap itself, before any await:
    // Safari and Chrome 151+ show their consent prompt only during user activation.
    // One request is enough: DeviceOrientationEvent covers accelerometer + gyroscope
    // (and therefore device motion too); DeviceMotionEvent is only a fallback.
    var motionApi = (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent) ? DeviceMotionEvent
      : (window.DeviceMotionEvent || null);
    var permissionApi = (orientationApi && typeof orientationApi.requestPermission === 'function') ? orientationApi
      : ((motionApi && typeof motionApi.requestPermission === 'function') ? motionApi : null);
    if (!permissionApi) {
      activate.disabled = true;
      finishWheelStart();
      return;
    }
    var permission = requestMotionPermission(permissionApi);
    activate.disabled = true;
    return permission.then(function (outcome) {
      if (outcome === 'granted') finishWheelStart();
      else wheelDenied();
    }, function () {
      wheelDenied();
    });
  }
  activate.addEventListener('click', startWheel);
  permissionRetry.addEventListener('click', startWheel);
  permissionCopy.addEventListener('click', function () {
    function failed() { permissionCopy.textContent = 'Copia non riuscita: seleziona l’indirizzo in alto'; }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(location.href).then(function () {
          permissionCopy.textContent = 'Link copiato';
        }, failed);
      }
    } catch (e) {}
    try {
      var field = document.createElement('textarea');
      field.value = location.href;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(field);
      if (ok) { permissionCopy.textContent = 'Link copiato'; return; }
    } catch (e2) {}
    failed();
  });

  window.addEventListener('resize', orientControls);
  window.addEventListener('orientationchange', orientControls);
  var screenOrientation = window.screen && window.screen.orientation;
  if (screenOrientation && typeof screenOrientation.addEventListener === 'function') {
    screenOrientation.addEventListener('change', orientControls);
  }

  function pointerHeld(pedal) {
    var held = false;
    for (var key in pointers) if (hasOwn(pointers, key) && pointers[key] === pedal) held = true;
    return held;
  }
  function pressPedal(pedal, key) {
    pointers[key] = pedal;
    pedal.classList.add('pressed');
    updateInput();
  }
  function releasePedal(pedal, key) {
    if (!hasOwn(pointers, key) || pointers[key] !== pedal) return;
    delete pointers[key];
    if (!pointerHeld(pedal)) pedal.classList.remove('pressed');
    updateInput();
  }
  var pedals = [gas, drift];
  var hasPointer = typeof window.PointerEvent !== 'undefined' && window.PointerEvent !== null;
  var hasTouch = ('ontouchstart' in window) || !!(navigator && navigator.maxTouchPoints > 0);
  for (var pi = 0; pi < pedals.length; pi++) {
    (function (pedal, index) {
      if (hasPointer || !hasTouch) {
        pedal.addEventListener('pointerdown', function (event) {
          if (event.button !== 0 || !active || paused) return;
          event.preventDefault();
          var key = 'p' + event.pointerId;
          pressPedal(pedal, key);
          if (typeof pedal.setPointerCapture === 'function') {
            try { pedal.setPointerCapture(event.pointerId); } catch (e) {}
          }
        });
        var endNames = ['pointerup', 'pointercancel', 'lostpointercapture'];
        for (var ei = 0; ei < endNames.length; ei++) {
          pedal.addEventListener(endNames[ei], function (event) {
            releasePedal(pedal, 'p' + event.pointerId);
          });
        }
      } else {

        pedal.addEventListener('touchstart', function (event) {
          if (!active || paused) return;
          if (event.preventDefault) event.preventDefault();
          var touches = event.changedTouches || [];
          for (var i = 0; i < touches.length; i++) pressPedal(pedal, 't' + touches[i].identifier);
        }, false);
        var endTouch = function (event) {
          var list = event.changedTouches || [];
          for (var i = 0; i < list.length; i++) releasePedal(pedal, 't' + list[i].identifier);
        };
        pedal.addEventListener('touchend', endTouch, false);
        pedal.addEventListener('touchcancel', endTouch, false);
        var mouseKey = 'm' + index;
        pedal.addEventListener('mousedown', function (event) {
          if (!active || paused) return;
          if (event.button && event.button !== 0) return;
          if (event.preventDefault) event.preventDefault();
          pressPedal(pedal, mouseKey);
        }, false);
        pedal.addEventListener('mouseup', function () { releasePedal(pedal, mouseKey); }, false);
        pedal.addEventListener('mouseleave', function () { releasePedal(pedal, mouseKey); }, false);
      }
      pedal.addEventListener('keydown', function (event) {
        if (!active || paused || (event.key !== ' ' && event.key !== 'Spacebar' && event.key !== 'Enter')) return;
        event.preventDefault();
        pedal.classList.add('pressed');
        updateInput();
      });
      pedal.addEventListener('keyup', function (event) {
        if (event.key !== ' ' && event.key !== 'Spacebar' && event.key !== 'Enter') return;
        pedal.classList.remove('pressed');
        updateInput();
      });
      pedal.addEventListener('contextmenu', function (event) { event.preventDefault(); });
    })(pedals[pi], pi);
  }
  if (!hasPointer && hasTouch) {
    document.addEventListener('touchmove', function (event) {
      if (active && event.preventDefault) event.preventDefault();
    }, false);
  }
  window.addEventListener('blur', releaseAll);
  window.addEventListener('pagehide', releaseAll);
  document.addEventListener('visibilitychange', function () {
    if (!active) return;
    releaseAll();
    if (!document.hidden) preventSleep();
  });
  setInterval(function () {
    flushGarage();
    if (!active || !playing || paused) return;
    if (socketOpen() && !denied) {
      var stale = performance.now() - lastSample > 500;
      if (stale) releaseAll();
      status(stale ? 'Tieni il telefono inclinato verso di te.' : '');
    }
    updateInput();
  }, 34);
  buildGarage();
  connect();
})();
