'use strict';
/* ==========================================================================
   THEATERCOMMAND — Game Engine
   Vanilla JS. Geen frameworks. Eén centrale State, functies per subsysteem.
   Secties: 1 Config  2 Utils  3 State/Generatie  4 Simulatietick
            5 OLBM AI  6 Vijand AI  7 Events  8 Politiek  9 Rendering
            10 UI/Interactie  11 Debrief  12 Save/Load  13 Boot
   ========================================================================== */

/* ---------------------------------------------------------------------- */
/* 1. CONFIG                                                               */
/* ---------------------------------------------------------------------- */
const CFG = {
  TILE_KM: 10,
  PHASES_PER_DAY: 6,
  PHASE_HOURS: 4,
  MAX_DAYS: 90,
  PHASE_MS_BASE: 60000,          // reële ms per fase bij 1x ( => 6min/dag )
  SUPPORT_RANGE_KM: 150,          // "De 150 km-drempel"
  TRUCK_RANGE_KM: 250,
  DRONE_LOGISTIC_RANGE_KM: 20,
  START_POLITICAL: 100,
};

const TERRAIN = {
  open:      { label: 'Open veld',   color: '#3a3f2e', speedMod: 1.0 },
  bos:       { label: 'Bos',         color: '#26331f', speedMod: 0.7 },
  stedelijk: { label: 'Stedelijk',   color: '#3a3a3a', speedMod: 0.6 },
  rivier:    { label: 'Rivier',      color: '#1c3550', speedMod: 0.15 },
  heuvel:    { label: 'Heuvelachtig',color: '#4a4326', speedMod: 0.75 },
};

const CORRIDOR_MODE_STYLE = { spoor: { width: 2.6, dash: [] }, weg: { width: 1.4, dash: [] }, water: { width: 1.8, dash: [5, 4] } };

const NODE_TYPES = {
  hub:        { label: 'Strategische Hub',    color: '#87ceeb', radius: 9, classes: ['I','III','IV','V','VI','VII','VIII','IX','X'] },
  distributie:{ label: 'Distributiepunt',     color: '#6fa8dc', radius: 7, classes: ['I','III','IV','V','VI','VII','VIII','IX','X'] },
  farp:       { label: 'FARP',                color: '#ffbf00', radius: 5, classes: ['III','V','IX'] },
  microdepot: { label: 'Mobiel Micro-Depot',  color: '#b5a642', radius: 3.5, classes: ['I','III','V','VIII'] },
  energy:     { label: 'Energy Hub',          color: '#7ec8e3', radius: 5, classes: ['X','IX'] },
  medical:    { label: 'Medical Node',        color: '#e0e0e0', radius: 5, classes: ['VIII'] },
};

const UNIT_TYPES = {
  infanterie:    { label: 'Infanterie',     system: 'infanterie', speedKmDag: 25, personnel: [7000, 9000] },
  gemechaniseerd:{ label: 'Gemechaniseerd', system: 'infanterie', speedKmDag: 45, personnel: [9000, 13000] },
  pantser:       { label: 'Pantser',        system: 'artillerie', speedKmDag: 50, personnel: [8000, 11000] },
  artillerie:    { label: 'Artillerie',     system: 'artillerie', speedKmDag: 20, personnel: [5000, 7000] },
  drone:         { label: 'Drone/EW',       system: 'drones',     speedKmDag: 35, personnel: [3000, 5000] },
  logistiek:     { label: 'Logistiek',      system: 'infanterie', speedKmDag: 30, personnel: [4000, 6000] },
};

const CLASS_LABEL = {
  I: 'Class I — Rantsoenen/Water', III: 'Class III — Brandstof', IV: 'Class IV — Onderdak',
  V: 'Class V — Munitie', VI: 'Class VI — Uitrusting', VII: 'Class VII — Zware wapens',
  VIII: 'Class VIII — Medisch', IX: 'Class IX — Onderdelen', X: 'Class X — Energie/Data',
};
const DAY_CLASSES = ['I', 'III', 'V', 'VIII']; // klassen bijgehouden in "dagen voorraad"
const PCT_CLASSES = ['IV', 'VI', 'VII', 'IX', 'X']; // klassen bijgehouden als 0-100%

const PRIORITY_LABEL = { P1: 'P1 — Kritiek', P2: 'P2 — Hoog', P3: 'P3 — Normaal', P4: 'P4 — Laag' };
const PRIORITY_WEIGHT = { P1: 2.2, P2: 1.4, P3: 1.0, P4: 0.6 };

const TRANSPORT_MODES = {
  vrachtwagen: { label: 'Vrachtwagen', speedKmU: 30, riskMod: 1.0, maxKm: 400, fuelCost: 0 },
  helikopter:  { label: 'Helikopter',  speedKmU: 150, riskMod: 1.8, maxKm: 300, fuelCost: 8 },
  drone:       { label: 'Drone-logistiek', speedKmU: 60, riskMod: 0.7, maxKm: CFG.DRONE_LOGISTIC_RANGE_KM, fuelCost: 0 },
  spoor:       { label: 'Spoorweg', speedKmU: 40, riskMod: 0.4, maxKm: 999, fuelCost: 0 },
};

// Net als vrachtwagens komen helikopters en treinstellen uit een gedeelde, eindige pool —
// geen voertuigen beschikbaar = geen konvooi in die modus. capacityTon = laadvermogen per
// voertuig/stel, gebruikt om te bepalen hoeveel eenheden een zending reserveert.
const VEHICLE_POOL = {
  vrachtwagen: { key: 'trucks', maxKey: 'trucksMax', capacityTon: 20, label: 'vrachtwagen(s)' },
  helikopter:  { key: 'helicopters', maxKey: 'helicoptersMax', capacityTon: 2, label: 'helikopter(s)' },
  spoor:       { key: 'trains', maxKey: 'trainsMax', capacityTon: 400, label: 'treinstel(len)' },
};

const QUOTES = {
  classIII: '"Amateurs discuss tactics; professionals discuss logistics." — vaak toegeschreven aan Omar Bradley.',
  km150: 'De Wehrmacht in 1941 stagneerde niet door gebrek aan moed, maar door gebrek aan Heizöl.',
  decisionDebt: 'De OODA-loop van John Boyd: observe, orient, decide, act. Sneller is niet altijd beter — accuraatheid in "orient" is crucialer dan snelheid in "act".',
  drones: 'De paradox van precisie: minder volume, meer complexiteit. Een FPV-drone vervangt geen vrachtwagen, maar transformeert de last-mile.',
};

const SCENARIOS = [
  { id: 'lange_mars', name: 'De Lange Mars', distanceKm: 400, terrainBias: 'open', enemyBias: 'delay',
    desc: 'Open veld, beperkte infrastructuur, gemotoriseerde reserves, bruggen opgeblazen.',
    learn: 'Leerdoel: de 150km-drempel, spoorweglogistiek, stapsgewijze depot-opbouw.' },
  { id: 'stedelijk', name: 'Stedelijk Labyrint', distanceKm: 150, terrainBias: 'urban', enemyBias: 'infantry',
    desc: '60% stedelijk terrein, asymmetrische tegenstander, drones in stedelijk gebied.',
    learn: 'Leerdoel: infanterie-dominantie, Class VIII (medisch), laatste-mijl logistiek.' },
  { id: 'drone_oorlog', name: 'Drone-Oorlog', distanceKm: 400, terrainBias: 'tech', enemyBias: 'ew',
    desc: 'Minimale infanterie, maximale technologische inzet, EW-zware tegenstander.',
    learn: 'Leerdoel: Class X-logistiek, energiebeheer, shifting dominantie.' },
  { id: 'perfecte_storm', name: 'De Perfecte Storm', distanceKm: 400, terrainBias: 'chaos', enemyBias: 'all',
    desc: 'Modder, tegenaanval, corruptie, supply chain-verstoring, politieke druk — alles tegelijk.',
    learn: 'Leerdoel: er is geen perfecte oplossing — trade-offs zijn onvermijdelijk.' },
  { id: 'sandbox', name: 'Sandbox', distanceKm: 400, terrainBias: 'open', enemyBias: 'delay',
    desc: 'Vrij instelbare parameters: afstand, troepenmacht, weer.',
    learn: 'Experimenteer vrij met de logistieke variabelen.' },
];

const DIFFICULTIES = [
  { id: 'cadet', name: 'Cadet', aggressiveness: 0.5, ew: false, deepfake: false,
    desc: 'Tegenstander reageert traag, valt alleen grote depots aan, geen EW.' },
  { id: 'officier', name: 'Officier', aggressiveness: 1.0, ew: true, deepfake: false,
    desc: 'Tegenstander valt corridors aan, gebruikt drones, adaptief.' },
  { id: 'strateeg', name: 'Strateeg', aggressiveness: 1.5, ew: true, deepfake: true,
    desc: 'Gebruikt deepfake-sensorsignalen, valt Class X-nodes aan, flankeert.' },
  { id: 'theoretisch', name: 'Theoretisch (Easter Egg)', aggressiveness: 2.5, ew: true, deepfake: true,
    desc: 'Een (bijna) perfecte tegenstander — enkel om de limiet van het systeem te tonen.' },
];

/* ---------------------------------------------------------------------- */
/* 2. UTILS                                                                */
/* ---------------------------------------------------------------------- */
let rngSeed = 42;
function rng() { // deterministisch binnen een spel, herstelbaar via seed
  rngSeed = (rngSeed * 1103515245 + 12345) & 0x7fffffff;
  return (rngSeed % 100000) / 100000;
}
function rngInt(min, max) { return Math.floor(min + rng() * (max - min + 1)); }
function rngPick(arr) { return arr[Math.floor(rng() * arr.length)]; }
function rngRange(min, max) { return min + rng() * (max - min); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) * CFG.TILE_KM; }
function absPhase(s) { return s.day * CFG.PHASES_PER_DAY + s.phase; }
function fmt1(n) { return (Math.round(n * 10) / 10).toFixed(1); }
function uid(prefix) { return prefix + '_' + Math.random().toString(36).slice(2, 9); }
function weightedPick(items) { // items: [{w, ...}]
  const total = items.reduce((s, i) => s + i.w, 0);
  let r = rng() * total;
  for (const it of items) { r -= it.w; if (r <= 0) return it; }
  return items[items.length - 1];
}

/* ---------------------------------------------------------------------- */
/* 3. STATE & GENERATIE                                                    */
/* ---------------------------------------------------------------------- */
let GameState = null;
let UI = { activeLeftTab: 'flow', activeRightTab: 'olbm', selectedNodeId: null, selectedUnitId: null, selectedCorridorId: null, relocatingNodeId: null, buildingNodeType: null, placingPlannedType: null, hoveredNodeId: null, hoveredUnitId: null, corridorLinkFromId: null, pickingSupplyTargetForNodeId: null, highlightedAdviceUnitId: null, highlightedAdviceNodeId: null, speed: 1, paused: true, lastTick: 0, phaseElapsed: 0 };

function newGameState(scenarioId, difficultyId, sandboxOpts) {
  const scenario = SCENARIOS.find(s => s.id === scenarioId) || SCENARIOS[0];
  const difficulty = DIFFICULTIES.find(d => d.id === difficultyId) || DIFFICULTIES[1];
  const distanceKm = (scenario.id === 'sandbox' && sandboxOpts && sandboxOpts.distanceKm) ? sandboxOpts.distanceKm : scenario.distanceKm;
  const troopMult = (scenario.id === 'sandbox' && sandboxOpts && sandboxOpts.troopMult) ? sandboxOpts.troopMult : 1;
  const gridW = Math.max(15, Math.round(distanceKm / CFG.TILE_KM));
  const gridH = 30;

  rngSeed = Date.now() & 0x7fffffff;

  const s = {
    scenarioId: scenario.id, scenarioName: scenario.name, difficultyId: difficulty.id,
    gridW, gridH, distanceKm,
    stage: 'planning', // 'planning' (Fase 0, vóór dag 1) -> 'operation'
    day: 1, phase: 0,
    weather: 'droog', season: 'zomer', mudFactor: 0,
    units: [], nodes: [], corridors: [], enemy: [], convoys: [], mapMarkers: [], flowPulses: [], bridges: [],
    ooda: { observe: 1.0, orient: 1.0, decide: 1.0, act: 1.0 },
    politicalCapital: CFG.START_POLITICAL,
    aiAdvice: [], events: [], eventLog: [], messages: [],
    decisionDebt: { accepted: 0, adjusted: 0, ignored: 0, ignoredBad: 0, log: [] },
    history: [],
    lastEventDay: 0, lastDirectiveDay: 0,
    fog: null, gameOver: null,
    hqNodeId: null,
    stats: { transportLossesTon: 0, transportTotalTon: 0, enemyEliminated: 0, decideDurations: [] },
    transport: { trucks: 0, trucksMax: 0, helicopters: 0, helicoptersMax: 0, trains: 0, trainsMax: 0, lastProductionDay: 0 },
  };
  s.transport.trucksMax = clamp(Math.round(gridW * 4 * troopMult), 80, 320);
  s.transport.helicoptersMax = clamp(Math.round(gridW * 0.5 * troopMult), 10, 40);
  s.transport.trainsMax = clamp(Math.round(gridW * 0.15 * troopMult), 3, 12);
  s.transport.helicopters = s.transport.helicoptersMax;
  s.transport.trains = s.transport.trainsMax;
  s.transport.trucks = s.transport.trucksMax;

  genTerrain(s, scenario);
  genPlaceNames(s);
  genNodes(s);
  genCorridors(s);
  genUnits(s, troopMult);
  genEnemy(s, difficulty, scenario);
  updateFog(s);

  const hq = s.nodes.find(n => n.type === 'hub');
  if (hq) { hq.isHQ = true; hq.integrity = 100; hq.name = 'Kerncommando HQ'; s.hqNodeId = hq.id; }

  s.messages.push(mkMsg(`Operatie "${scenario.name}" gestart. Doel OMEGA op ${distanceKm}km. Moeilijkheid: ${difficulty.name}.`));
  return s;
}

function mkMsg(text, cls) { return { t: Date.now(), day: GameState ? GameState.day : 1, text, cls: cls || '' }; }

function genTerrain(s, scenario) {
  const grid = [];
  const urbanBias = scenario.terrainBias === 'urban';
  const chaosBias = scenario.terrainBias === 'chaos';
  // 2-3 rivieren als verticale banden die kruisen
  const riverXs = [Math.round(s.gridW * 0.3), Math.round(s.gridW * 0.62)];
  for (let y = 0; y < s.gridH; y++) {
    const row = [];
    for (let x = 0; x < s.gridW; x++) {
      let t = 'open';
      if (riverXs.some(rx => Math.abs(x - rx) <= 0 && rng() > 0.15)) t = 'rivier';
      else {
        const roll = rng();
        if (urbanBias && roll < 0.35) t = 'stedelijk';
        else if (roll < 0.12) t = 'stedelijk';
        else if (roll < 0.30) t = 'bos';
        else if (roll < 0.42) t = 'heuvel';
        else t = 'open';
      }
      row.push({ terrain: t, known: false, lastSeenPhase: -1 });
    }
    grid.push(row);
  }
  s.terrainGrid = grid;
  s.riverXs = riverXs;
  s.weather = chaosBias ? 'modderig' : 'droog';
  s.mudFactor = s.weather === 'modderig' ? 0.5 : 0;
}

// Fictieve plaatsnamen — puur decoratief, geen echte locaties. Vooral op stedelijke tegels,
// altijd zichtbaar (geografische kennis bestaat onafhankelijk van sensordekking).
const PLACE_PREFIX = ['Vel', 'Bron', 'Stel', 'Mora', 'Dun', 'Kesh', 'Vor', 'Bel', 'Kalt', 'Ossen', 'Vester', 'Rodin', 'Halten', 'Zand', 'Eiken', 'Oster', 'Nieuw', 'Hoog', 'Laag', 'Rovin'];
const PLACE_SUFFIX = ['burg', 'dorp', 'stad', 'veld', 'hoven', 'brug', 'beek', 'meer', 'wijk', 'ingen', 'husen', 'ford', 'haven', 'dal'];

function genPlaceNames(s) {
  s.placeNames = [];
  const urbanTiles = [];
  for (let y = 0; y < s.gridH; y++) for (let x = 0; x < s.gridW; x++) {
    if (s.terrainGrid[y][x].terrain === 'stedelijk') urbanTiles.push({ x, y });
  }
  const count = clamp(Math.round(s.gridW / 2.2), 10, 30);
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let x, y;
    if (urbanTiles.length && rng() < 0.8) { const t = rngPick(urbanTiles); x = t.x; y = t.y; }
    else { x = rngInt(0, s.gridW - 1); y = rngInt(0, s.gridH - 1); }
    const key = x + ',' + y;
    if (used.has(key)) continue;
    used.add(key);
    s.placeNames.push({ x, y, name: rngPick(PLACE_PREFIX) + rngPick(PLACE_SUFFIX) });
  }
}

const NODE_CAP_BASE = { hub: 4000, distributie: 1200, farp: 300, microdepot: 120, energy: 200, medical: 150 };
const NODE_BUILD_COST = { // klassen verbruikt van de betalende node (improviseren van een NIEUWE, niet vooraf geplande locatie)
  distributie: { VII: 40, IV: 30 }, farp: { VII: 20, IV: 15 },
  microdepot: { VII: 10, IV: 10 }, energy: { VII: 15, IX: 10 }, medical: { VII: 15, VIII: 15 },
};
const NODE_BUILD_PHASES = { distributie: 12, farp: 6, microdepot: 3, energy: 8, medical: 6 }; // 4u per fase: 12-48u

// Activatiedrempels voor VOORAF GEPLANDE nodes: pas operationeel zodra genoeg van de eigen
// (voor dat type relevante) klassen via konvooien is aangevoerd — "planning ≠ bezit".
const ACTIVATION_REQ = {
  distributie: [{ classes: ['IV'], amt: 25, label: 'Infrastructuur (Class IV)' }, { classes: ['I', 'III', 'V'], amt: 40, label: 'Kernvoorraad (I+III+V)' }],
  farp:        [{ classes: ['IX'], amt: 8, label: 'Onderdelen (Class IX)' }, { classes: ['III', 'V'], amt: 25, label: 'Brandstof + munitie (III+V)' }],
  microdepot:  [{ classes: ['I', 'III', 'V'], amt: 15, label: 'Kernvoorraad (I+III+V)' }],
  energy:      [{ classes: ['IX'], amt: 8, label: 'Onderdelen (Class IX)' }, { classes: ['X'], amt: 10, label: 'Energie (Class X)' }],
  medical:     [{ classes: ['VIII'], amt: 20, label: 'Medisch (Class VIII)' }],
};

function nodeUsable(nd) {
  return nd && !nd.underConstruction && !nd.destroyed && !(nd.planned && !nd.active);
}

function nodeInAnyCorridor(s, nodeId) { return s.corridors.some(c => c.nodeChain.includes(nodeId)); }

function lineCrossesRiver(s, a, b) {
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (isRiverTile(s, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return true;
  }
  return false;
}

// Nieuw geactiveerde/voltooide nodes mogen nooit wees blijven: gratis, directe basale
// wegverbinding (of pontonverbinding bij een rivierkruising) naar de dichtstbijzijnde
// bruikbare node — dit is geen speelbeslissing, gewoon minimale bereikbaarheid.
function ensureNodeConnected(s, nd) {
  if (nodeInAnyCorridor(s, nd.id)) return;
  const nearest = s.nodes.filter(n => n.id !== nd.id && nodeUsable(n)).sort((a, b) => dist(a, nd) - dist(b, nd))[0];
  if (!nearest) return;
  const mode = lineCrossesRiver(s, nearest, nd) ? 'water' : 'weg';
  s.corridors.push({
    id: uid('cor'), name: `${nearest.name} – ${nd.name}`, nodeChain: [nearest.id, nd.id], mode,
    vulnerability: rngRange(0.12, 0.28), status: 'veilig', recentLossPct: 0, lossWindow: [],
  });
  s.messages.push(mkMsg(`Automatische ${mode === 'water' ? 'pontonverbinding' : 'wegverbinding'} aangelegd: ${nearest.name} – ${nd.name}.`, 'good'));
}

function tryActivateNode(s, nd) {
  if (!nd.planned || nd.active) return;
  const reqs = ACTIVATION_REQ[nd.type];
  const allMet = !reqs || reqs.every(r => r.classes.reduce((a, c) => a + (nd.delivered[c] || 0), 0) >= r.amt);
  if (allMet) {
    nd.active = true; nd.planned = false;
    ensureNodeConnected(s, nd);
    s.messages.push(mkMsg(`Node geactiveerd: ${nd.name} is nu operationeel.`, 'good'));
  }
}

// Eén-klik activatie: stuurt automatisch konvooien vanaf de dichtstbijzijnde strategische hub
// (of, als geen hub genoeg voorraad heeft, de dichtstbijzijnde andere bruikbare node) om precies
// het resterende tekort per activatiedrempel te dekken. De node wordt pas actief zodra de
// konvooien daadwerkelijk aankomen (resolveConvoys -> tryActivateNode).
function activatePlannedNode(s, nodeId) {
  const nd = s.nodes.find(n => n.id === nodeId);
  if (!nd) return { ok: false, msg: 'Node niet gevonden.' };
  if (!nd.planned || nd.active) return { ok: false, msg: 'Deze node is niet gepland of al actief.' };
  const reqs = ACTIVATION_REQ[nd.type] || [];
  let anySent = false;
  const failures = [];
  reqs.forEach(r => {
    let remaining = r.amt - r.classes.reduce((a, c) => a + (nd.delivered[c] || 0), 0);
    for (const cls of r.classes) {
      if (remaining <= 0.01) break;
      const hubs = s.nodes.filter(n => n.type === 'hub' && nodeUsable(n) && (n.stock[cls] || 0) > 1)
        .sort((a, b) => dist(a, nd) - dist(b, nd));
      const source = hubs[0] || nearestNode(s, nd, [cls]).node;
      if (!source || (source.stock[cls] || 0) <= 0.5) { failures.push(`${CLASS_LABEL[cls]}: geen bevoorrade node gevonden.`); continue; }
      // Verstuur met marge boven het resterende tekort: onderweg-verlies mag anders de drempel net missen.
      const amt = Math.min(remaining * 1.3, source.stock[cls] * 0.9);
      if (amt <= 0.5) { failures.push(`${CLASS_LABEL[cls]}: onvoldoende voorraad bij ${source.name}.`); continue; }
      const km = dist(source, nd);
      const mode = km <= CFG.TRUCK_RANGE_KM ? 'vrachtwagen' : 'helikopter';
      const res = sendSupply(s, source.id, nd.id, 'node', cls, amt, mode);
      if (res.ok) { anySent = true; remaining -= amt; } else failures.push(`${CLASS_LABEL[cls]}: ${res.msg}`);
    }
  });
  if (!anySent) return { ok: false, msg: failures.length ? failures.join(' ') : 'Niets te versturen — mogelijk al voldoende onderweg.' };
  s.messages.push(mkMsg(`Activatiekonvooien onderweg naar ${nd.name} vanaf de dichtstbijzijnde hub.`, 'good'));
  return { ok: true, failures };
}

// Terreinrealisme bij plaatsing: bos/heuvel bieden dekking (lagere kwetsbaarheid), open
// terrein is blootgesteld (hoger), rivieren zijn geen geldige bouwlocatie.
const TERRAIN_VULN_MOD = { open: 1.15, bos: 0.75, heuvel: 0.85, stedelijk: 1.0, rivier: 1.0 };
function terrainAt(s, gx, gy) {
  const x = clamp(Math.round(gx), 0, s.gridW - 1), y = clamp(Math.round(gy), 0, s.gridH - 1);
  return (s.terrainGrid[y] && s.terrainGrid[y][x]) ? s.terrainGrid[y][x].terrain : 'open';
}
function isRiverTile(s, gx, gy) { return terrainAt(s, gx, gy) === 'rivier'; }
function terrainVulnerability(s, gx, gy) { return clamp(rngRange(0.05, 0.2) * (TERRAIN_VULN_MOD[terrainAt(s, gx, gy)] || 1), 0.03, 0.4); }

// Een vooraf verkende, geplande locatie: geen voorraad, geen logistieke waarde totdat
// een konvooi arriveert en de activatiedrempel (ACTIVATION_REQ) wordt gehaald.
function mkPlannedNode(s, type, x, y, n) {
  const t = NODE_TYPES[type];
  const capBase = NODE_CAP_BASE[type];
  const node = {
    id: uid('nd'), type, name: `${t.label} ${n} (gepland)`,
    x: clamp(x, 0, s.gridW - 1), y: clamp(y, 0, s.gridH - 1),
    stock: {}, capacity: {}, delivered: {}, vulnerability: terrainVulnerability(s, x, y), underAttackUntil: 0,
    planned: true, active: false, secured: false,
  };
  t.classes.forEach(c => { node.capacity[c] = capBase * (DAY_CLASSES.includes(c) ? 1 : 0.6); node.stock[c] = 0; node.delivered[c] = 0; });
  s.nodes.push(node);
  return node;
}

function genNodes(s) {
  const w = s.gridW, h = s.gridH;
  // Slechts een handvol nodes is dag 1 al ACTIEF (de strategische hubs). Alle overige
  // types zijn vooraf verkende, GEPLANDE locaties — leeg totdat de speler ze bevoorraadt.
  // Aantallen zijn bewust beperkt (~20-30 totaal) zodat handmatige activatie speelbaar blijft.
  const counts = { hub: Math.max(2, Math.round(w / 12)), distributie: Math.max(2, Math.round(w / 8)),
    farp: Math.max(3, Math.round(w / 5)), microdepot: Math.max(3, Math.round(w / 6)),
    energy: Math.max(2, Math.round(w / 10)), medical: Math.max(2, Math.round(w / 13)) };
  let n = 0;
  const mkHub = (xFrac, yFrac) => {
    const t = NODE_TYPES.hub;
    const node = {
      id: uid('nd'), type: 'hub', name: `${t.label} ${(++n)}`,
      x: clamp(xFrac * (w - 1), 0, w - 1), y: clamp(yFrac * (h - 1), 0, h - 1),
      stock: {}, capacity: {}, delivered: {}, vulnerability: rngRange(0.05, 0.2), underAttackUntil: 0,
      planned: false, active: true, secured: true, // "ijzeren berg": via spoor uit het thuisland al gevuld
    };
    t.classes.forEach(c => {
      node.capacity[c] = NODE_CAP_BASE.hub * (DAY_CLASSES.includes(c) ? 1 : 0.6);
      node.stock[c] = node.capacity[c] * rngRange(0.55, 0.85);
      node.delivered[c] = 0;
    });
    s.nodes.push(node);
    return node;
  };
  const mkPlanned = (type, xFrac, yFrac) => mkPlannedNode(s, type, xFrac * (w - 1), yFrac * (h - 1), (++n));

  for (let i = 0; i < counts.hub; i++) mkHub(0.02 + i * 0.02, (i + 0.5) / counts.hub);
  for (let i = 0; i < counts.distributie; i++) mkPlanned('distributie', 0.12 + rng() * 0.35, rng());
  for (let i = 0; i < counts.farp; i++) mkPlanned('farp', 0.3 + rng() * 0.6, rng());
  for (let i = 0; i < counts.microdepot; i++) mkPlanned('microdepot', 0.1 + rng() * 0.85, rng());
  for (let i = 0; i < counts.energy; i++) mkPlanned('energy', 0.15 + rng() * 0.7, rng());
  for (let i = 0; i < counts.medical; i++) mkPlanned('medical', 0.05 + rng() * 0.3, rng());
}

// Waar kruist het rechte pad tussen a en b een rivier? Geeft het kruispunt terug (of null) —
// dat is de locatie van een brug op een vast aangelegde corridor (spoor/weg).
function riverCrossingPoint(s, a, b) {
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
    if (isRiverTile(s, x, y)) return { x, y };
  }
  return null;
}
function registerBridgeIfRiverCrossing(s, corridor, a, b) {
  const pt = riverCrossingPoint(s, a, b);
  if (pt) s.bridges.push({ id: uid('brg'), corridorId: corridor.id, x: pt.x, y: pt.y, saboteurDownUntil: 0 });
}

function genCorridors(s) {
  s.bridges = [];
  const hubs = s.nodes.filter(n => n.type === 'hub');
  const distr = s.nodes.filter(n => n.type === 'distributie');
  const farps = s.nodes.filter(n => n.type === 'farp');

  // Vast spoorwegnetwerk: verbindt alle hubs en distributiepunten in één aaneengesloten keten
  // (dichtstbijzijnde-buur-volgorde) zodat elke strategische hub en elk distributiepunt vanaf
  // dag 1 op het spoor aangesloten is. Deze backbone ligt vast voor de rest van het spel —
  // spelers kunnen hem niet uitbreiden of ontmantelen, enkel (tijdelijk) afgesneden zien raken
  // door sabotage of vijandelijke aanwezigheid.
  const railNodes = [...hubs, ...distr];
  if (railNodes.length >= 2) {
    const remaining = railNodes.slice(1);
    let current = railNodes[0], step = 0;
    while (remaining.length) {
      remaining.sort((p, q) => dist(p, current) - dist(q, current));
      const next = remaining.shift();
      const cor = {
        id: uid('cor'), name: `Spoorlijn ${++step}`,
        nodeChain: [current.id, next.id], mode: 'spoor', fixed: true,
        vulnerability: rngRange(0.05, 0.2), status: 'veilig', recentLossPct: 0, lossWindow: [],
      };
      s.corridors.push(cor);
      registerBridgeIfRiverCrossing(s, cor, current, next);
      current = next;
    }
  }

  // Lokale weg-aftakkingen naar FARP's: dynamisch per hub-sector, net als voorheen. Dit zijn
  // geen vaste infrastructuur — spelers kunnen ze later loskoppelen/opheffen.
  const nCorridors = clamp(Math.round(s.gridW / 4), 6, 12);
  for (let i = 0; i < nCorridors; i++) {
    const hub = hubs[i % hubs.length];
    if (!hub) continue;
    const chainDistr = distr.filter(d => Math.abs(d.y - hub.y) < s.gridH * 0.25)
      .sort((a, b) => a.x - b.x).slice(0, 2 + (i % 2));
    const chainFarp = farps.filter(f => chainDistr.some(d => Math.abs(f.y - d.y) < s.gridH * 0.2))
      .sort((a, b) => a.x - b.x).slice(0, 2);
    const chain = [hub, ...chainDistr, ...chainFarp].filter(Boolean);
    if (chain.length < 2) continue;
    const cor = {
      id: uid('cor'), name: `Corridor ${String.fromCharCode(65 + i)}`,
      nodeChain: chain.map(n => n.id), mode: 'weg',
      vulnerability: rngRange(0.05, 0.25), status: 'veilig', recentLossPct: 0, lossWindow: [],
    };
    s.corridors.push(cor);
    for (let k = 0; k < chain.length - 1; k++) registerBridgeIfRiverCrossing(s, cor, chain[k], chain[k + 1]);
  }
}

function genUnits(s, troopMult) {
  const legerCount = 3, divPerLeger = 4;
  const typeCycle = ['gemechaniseerd', 'infanterie', 'artillerie', 'pantser', 'drone', 'logistiek', 'infanterie', 'gemechaniseerd'];
  let idx = 0;
  let totalPersonnel = 0;
  const targetTotal = 500000 * troopMult;
  const brigades = [];
  // Elk Leger krijgt een eigen sector (band) over de breedte van de kaart, zodat de
  // eigen divisies/brigades geografisch bij elkaar blijven i.p.v. willekeurig verspreid.
  const bandH = (s.gridH - 4) / legerCount;
  for (let L = 1; L <= legerCount; L++) {
    const bandY0 = 2 + (L - 1) * bandH;
    const legerY = () => rngRange(bandY0 + bandH * 0.12, bandY0 + bandH * 0.88);
    for (let D = 1; D <= divPerLeger; D++) {
      const brigCount = rngInt(3, 4);
      for (let B = 1; B <= brigCount; B++) {
        const type = typeCycle[idx++ % typeCycle.length];
        const ut = UNIT_TYPES[type];
        const personnel = Math.round(rngRange(ut.personnel[0], ut.personnel[1]) * troopMult);
        totalPersonnel += personnel;
        brigades.push({
          id: uid('brig'), name: `${L}e Leger / ${D}e Div / Brig ${B} (${ut.label})`,
          leger: L, divisie: D, type, system: ut.system, personnel,
          x: rngRange(0, 1.5), y: legerY(),
          destination: { x: s.gridW - 1, y: legerY() },
          status: 'moving', autoAdvance: true, morale: 100, lossesFrac: 0, priority: 'P3', autoOrders: false,
          stock: { I: rngRange(3, 6), III: rngRange(3, 6), V: rngRange(3, 6), VIII: rngRange(3, 6),
            IV: rngRange(60, 90), VI: rngRange(60, 90), VII: rngRange(70, 95), IX: rngRange(60, 90), X: rngRange(50, 85) },
          engagedUntil: 0, degradedFlags: {}, escortUntil: 0, escortCorridorId: null,
        });
      }
    }
  }
  // normaliseer naar target totaal
  const scale = targetTotal / totalPersonnel;
  brigades.forEach(b => { b.personnel = Math.round(b.personnel * scale); });
  s.units = brigades;
  s.totalPersonnelStart = brigades.reduce((sum, b) => sum + b.personnel, 0);
}

function genEnemy(s, difficulty, scenario) {
  const n = clamp(Math.round(s.gridW * 0.9 * difficulty.aggressiveness), 10, 60);
  const typesByBias = { delay: ['delay', 'armor'], infantry: ['delay', 'ew'], ew: ['ew', 'armor'], all: ['delay', 'armor', 'ew', 'artillery'] };
  const pool = typesByBias[scenario.enemyBias] || ['delay', 'armor', 'ew'];
  for (let i = 0; i < n; i++) {
    s.enemy.push({
      id: uid('red'), type: rngPick(pool), strength: rngRange(0.5, 1.0),
      x: rngRange(s.gridW * 0.35, s.gridW - 1), y: rngRange(1, s.gridH - 2),
      detected: false, lastSeenPhase: -1, eliminated: false,
    });
  }
}

/* ---------------------------------------------------------------------- */
/* 4. SIMULATIETICK                                                        */
/* ---------------------------------------------------------------------- */
function phaseMs() {
  if (UI.speed <= 0) return Infinity;
  return CFG.PHASE_MS_BASE / UI.speed;
}

function gameLoop(ts) {
  if (!UI.lastTick) UI.lastTick = ts;
  const dt = ts - UI.lastTick;
  UI.lastTick = ts;
  if (!UI.paused && GameState && GameState.stage === 'operation' && !GameState.gameOver && UI.speed > 0) {
    UI.phaseElapsed += dt;
    const need = phaseMs();
    if (UI.phaseElapsed >= need) {
      UI.phaseElapsed = 0;
      advancePhase();
    }
    updateOodaCountdown(need - UI.phaseElapsed);
  }
  renderMap();
  requestAnimationFrame(gameLoop);
}

function updateOodaCountdown(msLeft) {
  const el = document.getElementById('ooda-countdown');
  if (!el) return;
  if (UI.paused || UI.speed <= 0 || !GameState || GameState.gameOver) { el.textContent = '--:--'; return; }
  const sec = Math.max(0, Math.ceil(msLeft / 1000));
  el.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

function advancePhase() {
  const s = GameState;
  const decideStart = s._phaseDecideStart || Date.now();
  s.stats.decideDurations.push(Date.now() - decideStart);

  updateWeather(s);
  updateTransportProduction(s);
  replenishHubs(s);
  moveUnits(s);
  updateNodeSecurity(s);
  updateCorridorFrontStatus(s);
  resupplyCorridorsAndNodes(s);
  processAutoOrders(s);
  resolveConvoys(s);
  applyConsumptionAndDegradation(s);
  computeDominance(s);
  enemyAiAct(s);
  resolveEngagements(s);
  updateCorridorStatus(s);
  updateEscorts(s);
  updateNodeConstruction(s);
  updateCorridorConstruction(s);
  updateFog(s);
  checkEventCard(s);
  checkPoliticalDirective(s);
  evaluateDecisionDebt(s);
  checkUnitElimination(s);
  updateMapMarkers(s);
  updateFlowPulses(s);
  regenerateOlbmAdvice(s);
  updateOoda(s);

  s.phase++;
  if (s.phase >= CFG.PHASES_PER_DAY) { s.phase = 0; s.day++; }
  s._phaseDecideStart = Date.now();

  pushHistorySnapshot(s);
  checkWinLose(s);
  renderAll();
}

function updateWeather(s) {
  if (s.day > 60) s.season = 'winter'; else if (s.day > 30) s.season = 'herfst'; else s.season = 'zomer';
  if (rng() < 0.06) {
    const roll = rng();
    if (s.season === 'winter') s.weather = roll < 0.5 ? 'modderig' : (roll < 0.75 ? 'sneeuw' : 'droog');
    else s.weather = roll < 0.3 ? 'modderig' : 'droog';
  }
  s.mudFactor = (s.weather === 'modderig') ? 0.5 : (s.weather === 'sneeuw' ? 0.35 : 0);
}

// Productie in het thuisland levert een beperkt, geleidelijk aantal nieuwe vrachtwagens,
// helikopters en treinstellen — elk tegen hun eigen (lagere) productietempo, want zware
// transportmiddelen zijn schaarser en duurder dan vrachtwagens.
function updateTransportProduction(s) {
  if (s.phase !== 0 || s.day - s.transport.lastProductionDay < 5) return;
  s.transport.lastProductionDay = s.day;
  const addTrucks = Math.max(2, Math.round(s.transport.trucksMax * 0.04));
  s.transport.trucksMax += addTrucks;
  s.transport.trucks += addTrucks;
  s.messages.push(mkMsg(`Productie thuisland: ${addTrucks} nieuwe vrachtwagens toegevoegd aan de transportpool (${s.transport.trucks}/${s.transport.trucksMax}).`, 'good'));

  const addHeli = Math.max(1, Math.round(s.transport.helicoptersMax * 0.02));
  s.transport.helicoptersMax += addHeli;
  s.transport.helicopters += addHeli;

  const addTrains = s.transport.trainsMax * 0.015 >= 1 ? Math.round(s.transport.trainsMax * 0.015) : (rng() < 0.3 ? 1 : 0);
  if (addTrains > 0) { s.transport.trainsMax += addTrains; s.transport.trains += addTrains; }
}

// Strategische hubs krijgen een gestage aanvoer vanuit het thuisland via spoor, los van het
// corridor-netwerk — elke dag +1,1% van de capaciteit per klasse (over 90 dagen bijna een
// volledige herbevoorrading als de hub helemaal leeggetrokken zou zijn).
function replenishHubs(s) {
  if (s.phase !== 0) return;
  s.nodes.filter(n => n.type === 'hub' && nodeUsable(n)).forEach(n => {
    Object.keys(n.capacity).forEach(c => { n.stock[c] = clamp(n.stock[c] + n.capacity[c] * 0.011, 0, n.capacity[c]); });
  });
}

function nearestNode(s, unit, classesNeeded) {
  let best = null, bestD = Infinity;
  for (const nd of s.nodes) {
    if (!nodeUsable(nd)) continue;
    if (classesNeeded && !classesNeeded.some(c => NODE_TYPES[nd.type].classes.includes(c))) continue;
    const d = dist(unit, nd);
    if (d < bestD) { bestD = d; best = nd; }
  }
  return { node: best, km: bestD };
}

function moveUnits(s) {
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    if (!u.autoAdvance || u.status === 'engaged') continue;
    const { km } = nearestNode(s, u, ['I', 'III']);
    const supported = km <= CFG.SUPPORT_RANGE_KM;
    const fuelOk = u.stock.III > 0.2, foodOk = u.stock.I > 0.1;
    if (!fuelOk) { u.status = 'static'; continue; }
    const ut = UNIT_TYPES[u.type];
    // terrainAt() rondt af (net als isRiverTile/bridge-plaatsing) i.p.v. af te kappen, anders
    // kan een eenheid exact op een geregistreerd brugpunt staan en toch een ander terreintype
    // treffen dan waarop de brug is geplaatst.
    const terrain = terrainAt(s, u.x, u.y);
    let speedMod = TERRAIN[terrain].speedMod * (1 - s.mudFactor);
    if (terrain === 'rivier') {
      const nearBridge = (s.bridges || []).some(b => !(b.saboteurDownUntil && b.saboteurDownUntil > s.day) && dist(u, b) < 15);
      if (nearBridge) {
        speedMod = 0.85 * (1 - s.mudFactor); // brug: vrijwel normale oversteeksnelheid
        u.degradedFlags.noBridging = false;
      } else if (u.stock.IX >= 2) {
        u.stock.IX -= 2; // geïmproviseerde oversteek: pioniersmateriaal (Class IX) vereist
        speedMod *= 0.5; // nog trager dan de normale rivierstraf
        u.degradedFlags.noBridging = false;
      } else {
        speedMod *= 0.15; // geen brug, geen pioniersmateriaal: vrijwel tot stilstand
        u.degradedFlags.noBridging = true;
      }
    } else { u.degradedFlags.noBridging = false; }
    if (!supported) speedMod *= 0.35; // ver buiten 150km-drempel: zware degradatie
    if (!foodOk) speedMod *= 0.5;
    const kmPerPhase = (ut.speedKmDag / CFG.PHASES_PER_DAY) * speedMod;
    const dx = u.destination.x - u.x, dy = u.destination.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d > 0.01) {
      const step = Math.min(d, kmPerPhase / CFG.TILE_KM);
      u.x += (dx / d) * step;
      u.y += (dy / d) * step;
    }
    u.status = supported ? 'moving' : 'degraded';
  }
}

// Een node is "secured" zodra eigen troepen er ooit binnen bereik zijn geweest — front-lijn
// passage is blijvend: eenmaal gezuiverd gebied valt niet terug achter het front totdat het
// expliciet wordt afgesneden (sabotage/bruggen), niet simpelweg omdat de eenheid doorreist.
function updateNodeSecurity(s) {
  for (const nd of s.nodes) {
    if (nd.secured) continue;
    if (s.units.some(u => u.lossesFrac < 1 && dist(u, nd) < 20)) nd.secured = true;
  }
}

// Een corridor-segment is afgesneden ("achter vijandelijke linies") zolang een node in de
// keten nog niet gezuiverd is én er een levende vijand in de buurt zit. Hubs zijn per
// definitie in het thuisland en tellen nooit als onveilig.
function updateCorridorFrontStatus(s) {
  for (const cor of s.corridors) {
    const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
    cor.frontCut = chain.some(nd => nd.type !== 'hub' && !nd.secured &&
      s.enemy.some(e => !e.eliminated && dist(e, nd) < 20));
  }
}

function resupplyCorridorsAndNodes(s) {
  // Voorraad "stroomt" langs elke corridor-keten van hoog naar laag echelon, beperkt door capaciteit & kwetsbaarheid.
  for (const cor of s.corridors) {
    // Corridor in aanleg, volledig onderbroken (>40% uitval of brug plat), of nog niet
    // gezuiverd van vijandelijke aanwezigheid (frontCut) voert niets af.
    if (cor.underConstruction || cor.status === 'onderbroken' || cor.frontCut) continue;
    const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
    for (let i = 0; i < chain.length - 1; i++) {
      const from = chain[i], to = chain[i + 1];
      if (!nodeUsable(from) || !nodeUsable(to)) continue; // geplande/niet-geactiveerde nodes doen niet mee aan automatische doorvoer
      const modeCap = cor.mode === 'spoor' ? 2400 : cor.mode === 'water' ? 150 : 20 * 12; // ton/dag equivalent (pontonbrug is traag)
      const perPhase = (modeCap / CFG.PHASES_PER_DAY) * (1 - cor.vulnerability);
      NODE_TYPES[to.type].classes.forEach(c => {
        if (!(c in from.stock)) return;
        const room = to.capacity[c] - to.stock[c];
        const want = Math.min(perPhase * 0.15, from.stock[c] * 0.2, Math.max(0, room));
        if (want > 0) {
          let sent = want;
          const lossPct = cor.vulnerability * (0.5 + rng() * 0.5);
          const lost = sent * lossPct;
          s.stats.transportTotalTon += sent;
          s.stats.transportLossesTon += lost;
          from.stock[c] -= sent;
          to.stock[c] += sent - lost;
          s.flowPulses.push({ id: uid('fp'), fromX: from.x, fromY: from.y, toX: to.x, toY: to.y, cls: c, startPhase: absPhase(s) });
        }
      });
    }
  }
}

/* ---- Vraag-gestuurde bevoorrading: eenheden "bestellen" zelf bij de dichtstbijzijnde
   leverende node, over meerdere klassen tegelijk. Bij unit.autoOrders=true handelt de AI
   dit direct af; anders verschijnt het als een BEVOORRADINGSAANVRAAG-advies in het OLBM-
   paneel dat de speler moet accepteren, aanpassen of negeren. ---- */
function computeDeficiencyLines(s, u) {
  const lines = [];
  DAY_CLASSES.forEach(c => {
    if (u.stock[c] < 4) {
      const { node, km } = nearestNode(s, u, [c]);
      if (node && km <= CFG.TRUCK_RANGE_KM) {
        const perDayNeed = u.personnel / 6000; // schaal-eenheid t/dag
        const amount = (6 - u.stock[c]) * perDayNeed * 0.3;
        if (amount > 0.5) lines.push({ cls: c, amount, node, km });
      }
    }
  });
  PCT_CLASSES.forEach(c => {
    if (u.stock[c] < 60) {
      const { node, km } = nearestNode(s, u, [c]);
      if (node && km <= CFG.TRUCK_RANGE_KM) lines.push({ cls: c, amount: 8, node, km });
    }
  });
  return lines;
}

// Welke eenheden bevoorraadt deze node op dit moment? "Primair" = node is de dichtstbijzijnde
// bruikbare leverancier voor de eenheid; "onderweg" = er loopt nu een konvooi vanaf deze node.
function nodeServedUnits(s, nd) {
  const inTransitIds = new Set(s.convoys.filter(cv => cv.sourceId === nd.id && cv.targetType === 'unit').map(cv => cv.targetId));
  const result = new Map();
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const isPrimary = nearestNode(s, u, ['I', 'III']).node === nd;
    const isTransit = inTransitIds.has(u.id);
    if (isPrimary || isTransit) result.set(u.id, { unit: u, primary: isPrimary, inTransit: isTransit });
  }
  return Array.from(result.values());
}

function hasInTransit(s, unitId, cls) {
  return s.convoys.some(cv => cv.targetType === 'unit' && cv.targetId === unitId && cv.cls === cls);
}

function orderTransportMode(l) {
  return (l.km <= CFG.DRONE_LOGISTIC_RANGE_KM && (l.cls === 'V' || l.cls === 'VIII')) ? 'drone' : 'vrachtwagen';
}

function processAutoOrders(s) {
  // P1 eerst: bij schaarse transportcapaciteit krijgen de hoogst-prioritaire eenheden voorrang.
  const ordered = s.units.slice().sort((a, b) => (PRIORITY_WEIGHT[b.priority] || 1) - (PRIORITY_WEIGHT[a.priority] || 1));
  for (const u of ordered) {
    if (u.lossesFrac >= 1 || !u.autoOrders) continue;
    const lines = computeDeficiencyLines(s, u).filter(l => !hasInTransit(s, u.id, l.cls));
    lines.forEach(l => {
      const res = sendSupply(s, l.node.id, u.id, 'unit', l.cls, l.amount, orderTransportMode(l));
      if (!res.ok) s.messages.push(mkMsg(`Auto-bestelling mislukt (${u.name.split('(')[0].trim()}, ${CLASS_LABEL[l.cls]}): ${res.msg}`, 'warn'));
    });
  }
}

/* ---- Handmatige voorraadverzending (speleractie A: "Voorraden verplaatsen") ---- */
function availableTransportModes(source, target, targetType) {
  const km = dist(source, target);
  const modes = [];
  if (targetType === 'node' && (source.type === 'hub' || source.type === 'distributie') && (target.type === 'hub' || target.type === 'distributie')) modes.push('spoor');
  if (km <= TRANSPORT_MODES.vrachtwagen.maxKm) modes.push('vrachtwagen');
  modes.push('helikopter');
  if (targetType === 'unit' && km <= TRANSPORT_MODES.drone.maxKm) modes.push('drone');
  return modes;
}

function transferEtaRisk(s, source, target, mode) {
  const km = dist(source, target);
  const tm = TRANSPORT_MODES[mode];
  const eta = km / tm.speedKmU;
  const relatedCors = s.corridors.filter(c => c.nodeChain.includes(source.id));
  const baseVuln = relatedCors.length ? relatedCors.reduce((a, c) => a + c.vulnerability, 0) / relatedCors.length : 0.15;
  const risk = clamp((0.03 + baseVuln * 0.6 + (km / 400) * 0.15) * tm.riskMod, 0.02, 0.85);
  return { km, eta, risk };
}

function sendSupply(s, sourceId, targetId, targetType, cls, amount, mode) {
  const source = s.nodes.find(n => n.id === sourceId);
  const target = targetType === 'unit' ? s.units.find(u => u.id === targetId) : s.nodes.find(n => n.id === targetId);
  if (!source || !target) return { ok: false, msg: 'Ongeldige bron of bestemming.' };
  amount = Math.min(amount, source.stock[cls] || 0);
  if (amount <= 0.01) return { ok: false, msg: 'Onvoldoende voorraad op bronlocatie.' };

  // Vrachtwagens, helikopters en treinstellen komen elk uit hun eigen gedeelde, eindige pool —
  // geen voertuigen beschikbaar in die modus = geen konvooi.
  let vehiclesReserved = 0;
  const vp = VEHICLE_POOL[mode];
  if (vp) {
    vehiclesReserved = Math.max(1, Math.ceil(amount / vp.capacityTon));
    if (s.transport[vp.key] < vehiclesReserved) {
      return { ok: false, msg: `Onvoldoende ${vp.label} beschikbaar (${s.transport[vp.key]}/${vehiclesReserved} nodig) — transportpool uitgeput.` };
    }
    s.transport[vp.key] -= vehiclesReserved;
  }

  const { km, eta, risk } = transferEtaRisk(s, source, target, mode);
  source.stock[cls] -= amount;
  s.convoys.push({
    id: uid('cv'), sourceId, targetId, targetType, cls, amount, mode, km, risk, vehiclesReserved,
    startPhase: absPhase(s), etaPhases: Math.max(0.25, eta / CFG.PHASE_HOURS),
    fromX: source.x, fromY: source.y, toX: target.x, toY: target.y,
  });
  const targetName = targetType === 'unit' ? target.name.split('(')[0].trim() : target.name;
  s.messages.push(mkMsg(`Konvooi onderweg: ${fmt1(amount)} ${cls} van ${source.name} naar ${targetName} (${TRANSPORT_MODES[mode].label}, ETA ${fmt1(eta)}u, risico ${Math.round(risk * 100)}%).`));
  return { ok: true };
}

function resolveConvoys(s) {
  const now = absPhase(s);
  s.convoys = s.convoys.filter(cv => {
    const elapsed = now - cv.startPhase;
    if (elapsed < cv.etaPhases) return true;
    const lostFrac = rng() < cv.risk ? clamp(rngRange(0.3, 1.0) * cv.risk, 0, 1) : cv.risk * rng() * 0.5;
    const delivered = cv.amount * (1 - lostFrac);
    const lost = cv.amount - delivered;
    s.stats.transportTotalTon += cv.amount;
    s.stats.transportLossesTon += lost;
    if (cv.vehiclesReserved) {
      const vp = VEHICLE_POOL[cv.mode];
      const lostCount = Math.round(cv.vehiclesReserved * lostFrac);
      s.transport[vp.key] = clamp(s.transport[vp.key] + (cv.vehiclesReserved - lostCount), 0, s.transport[vp.maxKey]);
      if (lostCount > 0) {
        s.transport[vp.maxKey] = Math.max(0, s.transport[vp.maxKey] - lostCount);
        s.messages.push(mkMsg(`${lostCount} ${vp.label} permanent verloren bij dit konvooi.`, 'warn'));
      }
    }
    if (cv.targetType === 'unit') {
      const u = s.units.find(x => x.id === cv.targetId);
      if (u && u.lossesFrac < 1) {
        if (DAY_CLASSES.includes(cv.cls)) u.stock[cv.cls] += delivered / Math.max(1, u.personnel / 6000);
        else u.stock[cv.cls] = clamp(u.stock[cv.cls] + delivered, 0, 100);
      }
    } else {
      const nd = s.nodes.find(x => x.id === cv.targetId);
      if (nd) {
        nd.stock[cv.cls] = Math.min(nd.capacity[cv.cls] || Infinity, (nd.stock[cv.cls] || 0) + delivered);
        if (nd.planned && !nd.active) {
          nd.delivered[cv.cls] = (nd.delivered[cv.cls] || 0) + delivered;
          tryActivateNode(s, nd);
        }
      }
    }
    if (lostFrac > 0.4) s.messages.push(mkMsg(`Konvooi zwaar getroffen onderweg — ${Math.round(lostFrac * 100)}% verlies van de ${cv.cls}-lading.`, 'warn'));
    else s.messages.push(mkMsg(`Konvooi gearriveerd: ${fmt1(delivered)} ${cv.cls} afgeleverd.`, 'good'));
    return false;
  });
}

function applyConsumptionAndDegradation(s) {
  const phaseFrac = 1 / CFG.PHASES_PER_DAY;
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const engaged = u.status === 'engaged';
    const consMult = { I: 1, III: engaged ? 1.6 : (u.status === 'moving' ? 1.4 : 0.6), V: engaged ? 4 : 0.3, VIII: engaged ? 2 : 0.4 };
    DAY_CLASSES.forEach(c => { u.stock[c] = Math.max(0, u.stock[c] - phaseFrac * consMult[c]); });
    PCT_CLASSES.forEach(c => { u.stock[c] = Math.max(0, u.stock[c] - phaseFrac * (engaged ? 3 : 1)); });

    // Degradatieregels (sectie 3.2)
    u.degradedFlags = u.degradedFlags || {};
    if (u.stock.I < 0.05) { u.morale = clamp(u.morale - 2, 0, 100); u.degradedFlags.moraleLoss = true; }
    if (u.stock.III < 0.05) { u.autoAdvance = false; u.degradedFlags.grounded = true; } else { u.degradedFlags.grounded = false; }
    if (engaged && u.stock.V < 0.02) { u.status = 'static'; u.degradedFlags.noAmmo = true; } else { u.degradedFlags.noAmmo = false; }
    if (u.stock.VIII < 0.01 && engaged) { u.lossesFrac = clamp(u.lossesFrac + 0.01, 0, 1); u.degradedFlags.noMedevac = true; } else { u.degradedFlags.noMedevac = false; }
    if (u.morale <= 15) u.lossesFrac = clamp(u.lossesFrac + 0.005, 0, 1);
  }
}

function computeDominance(s) {
  // macro-sectoren van 4 kolommen breed, dominantiescores per systeem (sectie 3.3)
  const sectors = Math.max(1, Math.round(s.gridW / 4));
  s.dominance = [];
  for (let sec = 0; sec < sectors; sec++) {
    const x0 = sec * 4, x1 = x0 + 4;
    let urban = 0, open = 0, tiles = 0;
    for (let y = 0; y < s.gridH; y++) for (let x = x0; x < x1 && x < s.gridW; x++) {
      const t = s.terrainGrid[y][x].terrain; tiles++;
      if (t === 'stedelijk') urban++; if (t === 'open') open++;
    }
    urban /= Math.max(1, tiles); open /= Math.max(1, tiles);
    const enemyArmor = s.enemy.filter(e => e.type === 'armor' && e.x >= x0 && e.x < x1 && !e.eliminated).length / 5;
    const enemyEw = s.enemy.filter(e => e.type === 'ew' && e.x >= x0 && e.x < x1 && !e.eliminated).length / 5;
    const known = s.enemy.filter(e => e.detected && e.x >= x0 && e.x < x1).length / 5;
    const dInf = 1.0 * urban + 0.3 * open - 0.5 * enemyArmor;
    const dArt = 0.2 * urban + 1.0 * open + 0.8 * known - 0.6 * enemyEw;
    const dDrone = 0.4 * urban + 0.7 * open + 0.9 * known - 0.8 * enemyEw - 0.4 * s.mudFactor;
    s.dominance.push({ sector: sec, x0, x1, infanterie: dInf, artillerie: dArt, drones: dDrone });
  }
}

function resolveEngagements(s) {
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const nearEnemy = s.enemy.filter(e => !e.eliminated && dist(u, e) < 15);
    if (nearEnemy.length > 0) {
      u.status = 'engaged'; u.engagedUntil = s.day + 1;
      u.engagingEnemyIds = nearEnemy.map(e => e.id);
      const sec = s.dominance ? s.dominance[clamp(Math.floor(u.x / 4), 0, s.dominance.length - 1)] : null;
      const myDom = sec ? sec[u.system] : 0;
      // AI-EXPERIMENT: concentratie van massa. Let op: meerdere nabije eigen eenheden rollen in
      // deze loop toch al elk zelfstandig tegen dezelfde vijand (emergent "mass"-effect), dus
      // deze extra bonus is bewust klein gehouden — anders snowballt elke kleine troepenclustering
      // naar een vrijwel gegarandeerde treffer binnen één fase.
      const nearbyFriendlies = s.units.filter(o => o !== u && o.lossesFrac < 1 && dist(o, u) < 15).length;
      const concentrationBonus = clamp(nearbyFriendlies * 0.015, 0, 0.08);
      const concentrationDefense = clamp(nearbyFriendlies * 0.02, 0, 0.15);
      nearEnemy.forEach(e => {
        const hitChance = clamp(0.15 + myDom * 0.1 + (u.stock.V > 1 ? 0.1 : -0.1) + concentrationBonus, 0.02, 0.7);
        if (rng() < hitChance) {
          e.strength -= 0.4;
          if (e.strength <= 0 && !e.eliminated) {
            e.eliminated = true; s.stats.enemyEliminated++;
            if (e.detected) pushMarker(s, e.x, e.y, '✕', '#7a1f1f', 1, true);
          }
          e.detected = true;
        }
        const enemyHit = clamp(0.1 * e.strength * (1 - concentrationDefense), 0.01, 0.25);
        if (rng() < enemyHit) u.lossesFrac = clamp(u.lossesFrac + 0.01, 0, 1);
      });
    } else {
      u.engagingEnemyIds = [];
      if (u.status !== 'escort' && u.engagedUntil <= s.day) { u.status = u.degradedFlags.grounded ? 'static' : 'moving'; }
    }
  }
}

function updateCorridorStatus(s) {
  const now = absPhase(s);
  for (const cor of s.corridors) {
    // Natuurlijk herstel: reparatieteams werken continu, tenzij een brug specifiek plat ligt.
    const bridgeDown = cor.bridgeDownUntil && cor.bridgeDownUntil > s.day;
    const escorted = cor.escortUntil && cor.escortUntil > now;
    if (!bridgeDown) {
      const baseline = 0.05;
      const recoveryRate = escorted ? 0.02 : 0.01;
      cor.vulnerability = Math.max(baseline, cor.vulnerability - recoveryRate);
    }

    cor.lossWindow = (cor.lossWindow || []).filter(w => now - w.t < 1.5).concat(
      cor.recentAttack ? [{ t: now, pct: cor.recentAttack }] : []
    );
    cor.recentAttack = 0;
    const windowLoss = cor.lossWindow.reduce((a, w) => a + w.pct, 0);
    const wasOnderbroken = cor.status === 'onderbroken';
    if (windowLoss > 0.4 || bridgeDown) {
      cor.status = 'onderbroken';
      if (!wasOnderbroken) {
        cor.alertAcknowledged = false; // vers alert: knippert opnieuw tot bevestigd
        if (windowLoss > 0.4) s.messages.push(mkMsg(`CORRIDOR COLLAPSE: ${cor.name} >40% uitval in 6u — herroutering vereist.`, 'crit'));
      }
    } else if (cor.vulnerability > 0.35) { cor.status = 'onder_druk'; cor.alertAcknowledged = false; }
    else { cor.status = 'veilig'; cor.alertAcknowledged = false; }
  }
}

function updateEscorts(s) {
  const now = absPhase(s);
  for (const u of s.units) {
    if (u.status === 'escort' && u.escortUntil && u.escortUntil <= now) {
      u.status = u.degradedFlags.grounded ? 'static' : 'moving';
      u.autoAdvance = true;
      s.messages.push(mkMsg(`Escorte van ${u.name.split('(')[0].trim()} beëindigd — eenheid hervat opmars.`, ''));
      u.escortCorridorId = null;
    }
  }
}

function updateNodeConstruction(s) {
  const now = absPhase(s);
  for (const nd of s.nodes) {
    if (nd.underConstruction && nd.constructionCompletePhase <= now) {
      nd.underConstruction = false;
      s.messages.push(mkMsg(`Node voltooid: ${nd.name}.`, 'good'));
      ensureNodeConnected(s, nd);
    }
  }
}

function updateFog(s) {
  if (!s.fog) s.fog = true;
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const range = u.type === 'drone' ? 8 : 4;
    for (let dy = -range; dy <= range; dy++) for (let dx = -range; dx <= range; dx++) {
      const gx = Math.round(u.x) + dx, gy = Math.round(u.y) + dy;
      if (gx < 0 || gy < 0 || gx >= s.gridW || gy >= s.gridH) continue;
      if (Math.hypot(dx, dy) > range) continue;
      s.terrainGrid[gy][gx].known = true;
    }
  }
  for (const e of s.enemy) {
    if (e.eliminated) continue;
    const nearUnit = s.units.some(u => u.lossesFrac < 1 && dist(u, e) < (rngPick(s.units).type === 'drone' ? 80 : 40));
    if (nearUnit && rng() < 0.4) { e.detected = true; e.lastSeenPhase = s.day * CFG.PHASES_PER_DAY + s.phase; }
    else if (s.day * CFG.PHASES_PER_DAY + s.phase - e.lastSeenPhase > 6) e.detected = false;
  }
}

function checkUnitElimination(s) {
  for (const u of s.units) {
    if (u.lossesFrac >= 1 && !u.eliminatedMarked) {
      u.eliminatedMarked = true;
      pushMarker(s, u.x, u.y, '✕', '#6b6b6b', 1, true);
      s.messages.push(mkMsg(`${u.name.split('(')[0].trim()} is uitgeschakeld — niet meer strijdvaardig voor de rest van het offensief.`, 'crit'));
    }
  }
}

function pushHistorySnapshot(s) {
  const avgStockV = s.units.reduce((a, u) => a + u.stock.V, 0) / Math.max(1, s.units.length);
  const avgStockIII = s.units.reduce((a, u) => a + u.stock.III, 0) / Math.max(1, s.units.length);
  const totalLosses = s.units.reduce((a, u) => a + u.lossesFrac * u.personnel, 0);
  s.history.push({
    day: s.day, phase: s.phase, politicalCapital: s.politicalCapital,
    avgStockV, avgStockIII, totalLossesFrac: totalLosses / s.totalPersonnelStart,
    dominance: s.dominance ? JSON.parse(JSON.stringify(s.dominance)) : [],
  });
  if (s.history.length > 600) s.history.shift();
}

function checkWinLose(s) {
  if (s.gameOver) return;
  const totalLossesFrac = s.units.reduce((a, u) => a + u.lossesFrac * u.personnel, 0) / s.totalPersonnelStart;
  const transportLossPct = s.stats.transportTotalTon > 0 ? 100 * s.stats.transportLossesTon / s.stats.transportTotalTon : 0;
  const reached = s.units.some(u => u.lossesFrac < 1 && u.x >= s.gridW - 1.5);
  const hq = s.nodes.find(n => n.id === s.hqNodeId);

  // Volgorde volgens de speluitleg: kerncommando > personeelsverlies > politiek > (Pyrrusoverwinning) > tijd.
  if (hq && hq.integrity <= 0) {
    s.gameOver = { result: 'LOSS', reason: 'Kerncommando vernietigd — de vijand heeft uw hoofdkwartier gevonden en uitgeschakeld.' };
  } else if (totalLossesFrac >= 0.5) {
    s.gameOver = { result: 'LOSS', reason: 'Gevechtsmacht boven 50% verlies door logistieke uitputting — niet meer strijdvaardig.' };
  } else if (s.politicalCapital <= 20) {
    s.gameOver = { result: 'LOSS', reason: 'Politiek krediet ingestort — u bent vervangen als J-4.' };
  } else if (reached && transportLossPct < 30) {
    s.gameOver = { result: 'WIN', reason: 'Objectief OMEGA bereikt binnen 90 dagen, met beheersbaar logistiek verlies en voldoende politiek krediet.' };
  } else if (reached && transportLossPct >= 30) {
    s.gameOver = { result: 'LOSS', reason: `Objectief OMEGA bereikt, maar logistiek verlies (${fmt1(transportLossPct)}%) ligt boven de 30%-drempel — een Pyrrusoverwinning die als operationele mislukking geldt.` };
  } else if (s.day > CFG.MAX_DAYS) {
    s.gameOver = { result: 'LOSS', reason: `Operatie vastgelopen — ${CFG.MAX_DAYS} dagen verstreken zonder OMEGA.` };
  }
  if (s.gameOver) { UI.paused = true; showDebrief(); }
}

/* ---------------------------------------------------------------------- */
/* 5. OLBM — AI BESLISSINGSONDERSTEUNING                                   */
/* ---------------------------------------------------------------------- */
function olbmCriticalityScan(s) {
  return s.units.filter(u => u.lossesFrac < 1)
    .map(u => {
      const minDays = Math.min(u.stock.V, u.stock.III, u.stock.I);
      const criticality = (1 / Math.max(0.05, minDays)) * (u.status === 'engaged' ? 3.0 : 1.0) * (PRIORITY_WEIGHT[u.priority] || 1);
      let shortage = null;
      if (u.stock.V < 0.5 && u.status === 'engaged') shortage = 'munitie';
      else if (u.stock.III < 1.0) shortage = 'brandstof';
      else if (u.stock.I < 2.0) shortage = 'rantsoenen';
      else if (u.stock.VIII < 1.0 && u.status === 'engaged') shortage = 'medisch';
      return { unit: u, criticality, shortage };
    })
    .filter(c => c.criticality > 1.6 && c.shortage)
    .sort((a, b) => b.criticality - a.criticality)
    .slice(0, 5);
}

function classForShortage(sh) { return { munitie: 'V', brandstof: 'III', rantsoenen: 'I', medisch: 'VIII' }[sh]; }

function olbmSupplyOrders(s) {
  const critical = new Set(olbmCriticalityScan(s).map(c => c.unit.id + ':' + classForShortage(c.shortage)));
  const orders = [];
  for (const u of s.units) {
    if (u.lossesFrac >= 1 || u.autoOrders) continue;
    const lines = computeDeficiencyLines(s, u)
      .filter(l => !hasInTransit(s, u.id, l.cls) && !critical.has(u.id + ':' + l.cls));
    if (lines.length) orders.push({ unit: u, lines });
  }
  return orders;
}

function setUnitPriority(s, unitId, p) {
  const u = s.units.find(x => x.id === unitId);
  if (!u || !PRIORITY_LABEL[p]) return;
  u.priority = p;
  s.messages.push(mkMsg(`Prioriteit van ${u.name.split('(')[0].trim()} ingesteld op ${PRIORITY_LABEL[p]}.`));
}

function olbmCorridorOptimize(fromNode, toUnit) {
  const km = dist(fromNode, toUnit);
  const risk = clamp(0.05 + (km / 400) * 0.3, 0.03, 0.6);
  const eta = km / 30; // uur, vrachtwagen-gemiddelde
  return { km: fmt1(km), eta: fmt1(eta), risk: fmt1(risk * 100) };
}

function olbmNodeGapCheck(s) {
  const gaps = [];
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const { km } = nearestNode(s, u, ['I', 'III']);
    if (km > CFG.SUPPORT_RANGE_KM) gaps.push({ unit: u, km });
  }
  return gaps.slice(0, 3);
}

function olbmEnergyPriority(s) {
  if (!s.dominance) return [];
  const shortages = [];
  const sectors = Math.max(1, Math.round(s.gridW / 4));
  for (let sec = 0; sec < sectors; sec++) {
    const x0 = sec * 4, x1 = x0 + 4;
    const unitsIn = s.units.filter(u => u.lossesFrac < 1 && u.x >= x0 && u.x < x1);
    if (!unitsIn.length) continue;
    const avgX = unitsIn.reduce((a, u) => a + u.stock.X, 0) / unitsIn.length;
    if (avgX < 40) shortages.push({ sector: sec, avgX, units: unitsIn.length });
  }
  return shortages.sort((a, b) => a.avgX - b.avgX).slice(0, 2);
}

function olbmPredictiveAlerts(s) {
  const out = [];
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    if (u.type === 'drone' && u.stock.IX < 55 && u.stock.IX > 20) {
      const hoursLeft = Math.round(((u.stock.IX - 20) / 3) * CFG.PHASE_HOURS);
      out.push({ text: `${u.name.split('(')[0].trim()} is over ~${hoursLeft}u zonder drone-onderdelen bij huidig EW-tempo.`, unit: u });
    }
  }
  return out.slice(0, 3);
}

// AI-EXPERIMENT: naast bevoorrading/node-adviezen stelt de OLBM hier ook prioriteitswijzigingen
// voor — de speler leert zelf welke eenheden voorrang verdienen, de AI signaleert alleen wanneer
// de huidige prioriteit niet meer bij de kritieke voorraadstatus past.
function olbmPriorityAdvice(s) {
  const order = Object.keys(PRIORITY_LABEL); // ['P1','P2','P3','P4'], P1 = hoogste
  const out = [];
  olbmCriticalityScan(s).forEach(c => {
    const idx = order.indexOf(c.unit.priority);
    if (idx > 0) out.push({ unit: c.unit, currentIdx: idx, order });
  });
  return out;
}

// AI-EXPERIMENT: het demand-driven model dekte tot nu toe alleen tekorten bíj eenheden — een
// actieve node die zelf leegraakt (bijv. een FARP ver vooruit) werd pas zichtbaar via de
// eenheid die erdoor geraakt werd. Hier signaleert de OLBM het depot zelf, los van of een
// eenheid al last heeft, zodat de speler proactief kan bijvullen.
function olbmDepotLowStock(s) {
  const out = [];
  for (const nd of s.nodes) {
    if (!nodeUsable(nd) || nd.type === 'hub') continue;
    let worst = null;
    Object.keys(nd.capacity || {}).forEach(cls => {
      const cap = nd.capacity[cls];
      if (!cap) return;
      const frac = (nd.stock[cls] || 0) / cap;
      if (frac < 0.3 && (!worst || frac < worst.frac)) worst = { cls, frac };
    });
    if (worst) out.push({ node: nd, cls: worst.cls, frac: worst.frac });
  }
  return out.sort((a, b) => a.frac - b.frac).slice(0, 3);
}

function regenerateOlbmAdvice(s) {
  const advice = [];
  olbmCriticalityScan(s).forEach(c => {
    const cls = classForShortage(c.shortage);
    const { node, km } = nearestNode(s, c.unit, [cls]);
    if (!node) return;
    const route = olbmCorridorOptimize(node, c.unit);
    advice.push({
      id: uid('adv'), kind: 'critical', severity: 'crit',
      title: `CRITICAL: ${c.unit.name.split('(')[0].trim()}`,
      body: `${CLASS_LABEL[cls]}: ${fmt1(c.unit.stock[cls])} dagen. Advies: stuur voorraad vanaf ${node.name}, ETA ${route.eta}u, risico ${route.risk}%.`,
      action: (factor = 1) => { const amt = Math.min(node.stock[cls] * 0.3, 40) * factor; node.stock[cls] -= amt; c.unit.stock[cls] += amt / Math.max(1, c.unit.personnel / 6000); },
      unitId: c.unit.id, nodeId: node.id, cls,
    });
  });
  olbmSupplyOrders(s).forEach(o => {
    const lineDesc = o.lines.map(l => `${CLASS_LABEL[l.cls]}: ${fmt1(l.amount)} vanaf ${l.node.name} (${fmt1(l.km)}km)`).join('<br>');
    advice.push({
      id: uid('adv'), kind: 'order', severity: 'info',
      title: `BEVOORRADINGSAANVRAAG — ${o.unit.name.split('(')[0].trim()}`,
      body: `Vraagt ${o.lines.length} klasse${o.lines.length > 1 ? 's' : ''} aan:<br>${lineDesc}`,
      action: (factor = 1) => {
        o.lines.forEach(l => {
          const res = sendSupply(s, l.node.id, o.unit.id, 'unit', l.cls, l.amount * factor, orderTransportMode(l));
          if (!res.ok) s.messages.push(mkMsg(`Bestelling mislukt (${o.unit.name.split('(')[0].trim()}, ${CLASS_LABEL[l.cls]}): ${res.msg}`, 'warn'));
        });
      },
      unitId: o.unit.id,
    });
  });
  olbmPredictiveAlerts(s).forEach(p => {
    advice.push({ id: uid('adv'), kind: 'forecast', severity: 'warn', title: 'FORECAST', body: p.text, action: null, unitId: p.unit.id });
  });
  olbmNodeGapCheck(s).forEach(g => {
    const plannedNearby = s.nodes.filter(n => n.planned && !n.active)
      .map(n => ({ n, d: dist(g.unit, n) })).filter(x => x.d <= 200).sort((a, b) => a.d - b.d)[0];
    if (plannedNearby) {
      const nd = plannedNearby.n;
      const reqs = ACTIVATION_REQ[nd.type] || [];
      const unmet = reqs.find(r => r.classes.reduce((a, c) => a + (nd.delivered[c] || 0), 0) < r.amt);
      const cls = unmet ? unmet.classes[0] : null;
      const source = cls ? nearestNode(s, nd, [cls]).node : null;
      advice.push({
        id: uid('adv'), kind: 'activate', severity: 'warn',
        title: 'ACTIVEER GEPLANDE NODE',
        body: `${nd.name} ligt ${fmt1(plannedNearby.d)}km van ${g.unit.name.split('(')[0].trim()}, maar is nog niet operationeel (>150km-drempel niet gedekt). Advies: stuur ${cls ? CLASS_LABEL[cls] : 'voorraad'} vanaf ${source ? source.name : 'een actieve node'} om te activeren.`,
        action: (source && cls) ? (factor = 1) => { sendSupply(s, source.id, nd.id, 'node', cls, 25 * factor, 'vrachtwagen'); } : null,
        unitId: g.unit.id, nodeId: nd.id,
      });
    } else {
      advice.push({
        id: uid('adv'), kind: 'newnode', severity: 'warn',
        title: 'NIEUWE NODE AANBEVOLEN',
        body: `${g.unit.name.split('(')[0].trim()} opereert ${fmt1(g.km)}km van dichtstbijzijnde node (>150km-drempel) en er is geen geplande locatie in de buurt. Advies: improviseer een micro-depot.`,
        action: (factor = 1) => { buildMicroDepotNear(s, g.unit, factor); }, unitId: g.unit.id,
      });
    }
  });
  olbmPriorityAdvice(s).forEach(p => {
    const { unit: u, currentIdx, order } = p;
    const targetLabel = PRIORITY_LABEL[order[currentIdx - 1]];
    advice.push({
      id: uid('adv'), kind: 'priority', severity: 'warn',
      title: `PRIORITEIT VERHOGEN — ${u.name.split('(')[0].trim()}`,
      body: `Huidige prioriteit ${PRIORITY_LABEL[u.priority]} maar kritieke voorraadstatus. Advies: verhoog naar ${targetLabel} zodat bevoorrading voorrang krijgt bij schaarste. (ADJUST = aantal niveaus, 0–${currentIdx})`,
      action: (factor = 1) => {
        const steps = clamp(Math.round(1 * factor), 0, currentIdx);
        if (steps > 0) setUnitPriority(s, u.id, order[currentIdx - steps]);
      },
      unitId: u.id,
    });
  });
  olbmDepotLowStock(s).forEach(d => {
    const nd = d.node, cls = d.cls;
    const source = s.nodes.filter(n => n.id !== nd.id && nodeUsable(n) && (n.stock[cls] || 0) > (n.capacity[cls] || 0) * 0.25)
      .sort((a, b) => dist(a, nd) - dist(b, nd))[0];
    if (!source) return;
    const km = dist(source, nd);
    const mode = km <= CFG.TRUCK_RANGE_KM ? 'vrachtwagen' : 'helikopter';
    let targetAmt = Math.min((nd.capacity[cls] || 0) * 0.6 - (nd.stock[cls] || 0), (source.stock[cls] || 0) * 0.4);
    const vp = VEHICLE_POOL[mode];
    if (vp) targetAmt = Math.min(targetAmt, s.transport[vp.key] * vp.capacityTon); // niet meer voorstellen dan de pool kan dragen
    if (targetAmt <= 0.5) return;
    advice.push({
      id: uid('adv'), kind: 'depot', severity: d.frac < 0.15 ? 'crit' : 'warn',
      title: `DEPOT BEVOORRADEN — ${nd.name}`,
      body: `${CLASS_LABEL[cls]}: nog maar ${Math.round(d.frac * 100)}% van capaciteit (${Math.round(nd.stock[cls])}/${Math.round(nd.capacity[cls])}). Advies: stuur ${fmt1(targetAmt)}t vanaf ${source.name} (${fmt1(km)}km, ${TRANSPORT_MODES[mode].label}).`,
      action: (factor = 1) => {
        const res = sendSupply(s, source.id, nd.id, 'node', cls, targetAmt * factor, mode);
        if (!res.ok) s.messages.push(mkMsg(`Depotbevoorrading ${nd.name} mislukt: ${res.msg}`, 'warn'));
      },
      nodeId: nd.id,
    });
  });
  olbmEnergyPriority(s).forEach(e => {
    advice.push({
      id: uid('adv'), kind: 'energy', severity: 'info',
      title: `ENERGIEPRIORITERING — Sector ${e.sector}`,
      body: `Class X gemiddeld ${fmt1(e.avgX)}% bij ${e.units} eenheden. Advies: herprioriteer energyhub-capaciteit naar deze sector.`,
      action: (factor = 1) => { s.nodes.filter(n => n.type === 'energy').forEach(n => { if (n.stock.X > 20) n.stock.X -= 10 * factor; }); s.units.forEach(u => { if (u.x >= e.sector * 4 && u.x < e.sector * 4 + 4) u.stock.X = clamp(u.stock.X + 15 * factor, 0, 100); }); },
    });
  });
  s.aiAdvice = advice.slice(0, 8);
}

/* ---- Handmatige depotbouw (speleractie B: "Depots opbouwen of verplaatsen") ---- */
function buildNewNodeAt(s, type, gx, gy) {
  if (isRiverTile(s, gx, gy)) return { ok: false, msg: 'Kan geen node op een rivier plaatsen — kies een oeverpunt.' };
  const cost = NODE_BUILD_COST[type];
  if (!cost) return { ok: false, msg: 'Onbekend nodetype.' };
  const target = { x: gx, y: gy };
  const payers = s.nodes.filter(n => nodeUsable(n) && Object.keys(cost).every(c => (n.stock[c] || 0) >= cost[c]))
    .sort((a, b) => dist(a, target) - dist(b, target));
  const payer = payers[0];
  if (!payer) return { ok: false, msg: 'Geen enkele node heeft genoeg Class VII/IV/IX-voorraad om dit te bekostigen.' };
  Object.keys(cost).forEach(c => { payer.stock[c] -= cost[c]; });
  const t = NODE_TYPES[type];
  const capBase = NODE_CAP_BASE[type];
  const node = {
    id: uid('nd'), type, name: `${t.label} ${s.nodes.length + 1} (nieuw)`,
    x: gx, y: gy, stock: {}, capacity: {}, vulnerability: terrainVulnerability(s, gx, gy), underAttackUntil: 0,
    underConstruction: true, constructionCompletePhase: absPhase(s) + NODE_BUILD_PHASES[type],
  };
  t.classes.forEach(c => { node.capacity[c] = capBase * (DAY_CLASSES.includes(c) ? 1 : 0.6); node.stock[c] = node.capacity[c] * 0.2; });
  s.nodes.push(node);
  s.messages.push(mkMsg(`Bouw gestart: ${node.name}, gefinancierd vanuit ${payer.name}. Voltooiing over ${NODE_BUILD_PHASES[type] * CFG.PHASE_HOURS}u.`));
  return { ok: true, node };
}

// Strategische hubs zijn vaste spoorwegterminals (niet mobiel). Alle overige geactiveerde
// nodetypes kunnen verplaatst worden, inclusief hun huidige voorraad — hoe zwaarder de
// infrastructuur, hoe groter het evacuatieverlies.
const NODE_RELOCATE_LOSS = { distributie: 0.25, farp: 0.15, microdepot: 0.1, energy: 0.22, medical: 0.2 };

function relocateNode(s, nodeId, gx, gy) {
  const nd = s.nodes.find(n => n.id === nodeId);
  if (!nd) return { ok: false, msg: 'Node niet gevonden.' };
  if (nd.type === 'hub') return { ok: false, msg: 'Strategische hubs zijn vaste spoorwegterminals en kunnen niet verplaatst worden.' };
  if (!nodeUsable(nd)) return { ok: false, msg: 'Alleen geactiveerde, operationele nodes kunnen verplaatst worden.' };
  if (isRiverTile(s, gx, gy)) return { ok: false, msg: 'Kan geen node op een rivier plaatsen — kies een oeverpunt.' };
  const lossFrac = NODE_RELOCATE_LOSS[nd.type] || 0.2;
  Object.keys(nd.stock).forEach(c => { nd.stock[c] *= (1 - lossFrac); });
  nd.x = gx; nd.y = gy;
  nd.vulnerability = terrainVulnerability(s, gx, gy);
  s.messages.push(mkMsg(`${nd.name} verplaatst met resterende voorraad — ${Math.round(lossFrac * 100)}% evacuatieverlies geleden.`, 'warn'));
  return { ok: true };
}

function buildMicroDepotNear(s, unit, factor = 1) {
  const stockAt = Math.round(60 * clamp(factor, 0.25, 1.5));
  s.nodes.push({
    id: uid('nd'), type: 'microdepot', name: `Mobiel Micro-Depot ${s.nodes.length + 1}`,
    x: unit.x - 1, y: unit.y, stock: { I: stockAt, III: stockAt, V: stockAt, VIII: stockAt },
    capacity: { I: 120, III: 120, V: 120, VIII: 120 }, vulnerability: 0.15, underAttackUntil: 0,
  });
  s.messages.push(mkMsg(`Nieuw micro-depot opgebouwd nabij ${unit.name.split('(')[0].trim()}.`, 'good'));
}

function evaluateDecisionDebt(s) {
  const now = s.day * CFG.PHASES_PER_DAY + s.phase;
  s.decisionDebt.log.forEach(entry => {
    if (entry.checked || now - entry.at < 2) return;
    entry.checked = true;
    const u = s.units.find(un => un.id === entry.unitId);
    if (!u) return;
    const bad = u.lossesFrac > entry.lossesFracAt || (entry.cls && u.stock[entry.cls] < 0.3);
    entry.outcomeBad = bad;
    if (entry.action === 'ignore' && bad) {
      s.decisionDebt.ignoredBad++;
      s.messages.push(mkMsg(`Decision Debt: negeren van advies voor ${u.name.split('(')[0].trim()} pakte slecht uit.`, 'warn'));
    }
  });
}

function updateOoda(s) {
  const now = s.day * CFG.PHASES_PER_DAY + s.phase;
  // AI-EXPERIMENT: Observe/Orient gaven voorheen alleen een stoplichtkleur zonder echte
  // onderbouwing (dataAge stond vast op 0). Hier wordt het afgeleid van de staat van de
  // sensorbeelden zelf, zodat de OODA-balk en het OO-rapport iets reëels weergeven.
  const trackedEnemies = s.enemy.filter(e => !e.eliminated && e.detected);
  const worstPhasesSinceSeen = trackedEnemies.length ? Math.max(...trackedEnemies.map(e => now - e.lastSeenPhase)) : 0;
  const worstAgeHours = worstPhasesSinceSeen * CFG.PHASE_HOURS;
  s.ooda.observe = worstAgeHours > 6 ? 0 : (worstAgeHours > 2 ? 0.5 : 1);
  const conflicting = s.enemy.filter(e => e.detected).length > 0 && rng() < 0.15;
  s.ooda.orient = conflicting ? 0.5 : 1;
  s.ooda.meta = { trackedCount: trackedEnemies.length, worstAgeHours, conflicting };
}

/* ---------------------------------------------------------------------- */
/* 6. VIJAND AI (ROOD)                                                     */
/* ---------------------------------------------------------------------- */
function enemyStrategicPhase(day) { return day <= 20 ? 'vertraging' : (day <= 50 ? 'corrosion' : 'counterstrike'); }

// Markeringen op de kaart: minimaal 1 speldag zichtbaar (permanent=true voor blijvend uitgeschakelde eenheden/nodes).
function pushMarker(s, x, y, icon, color, days = 1, permanent = false) {
  s.mapMarkers.push({ id: uid('mk'), x, y, icon, color, expiresAtPhase: permanent ? Infinity : absPhase(s) + days * CFG.PHASES_PER_DAY });
}
function updateMapMarkers(s) {
  const now = absPhase(s);
  s.mapMarkers = s.mapMarkers.filter(m => m.expiresAtPhase === Infinity || m.expiresAtPhase > now);
}

function updateFlowPulses(s) {
  const now = absPhase(s);
  s.flowPulses = s.flowPulses.filter(fp => now - fp.startPhase < 1).slice(-120);
}

const FRAGILE_NODE_TYPES = ['farp', 'microdepot'];

// Een aanval op een corridor of node schakelt ook een deel van de vrachtwagens "in de buurt" uit
// (konvooien die net daar stonden/passeerden) — onafhankelijk van eventuele konvooien-in-transit.
function destroyNearbyTrucks(s, activity, chance) {
  if (rng() >= chance) return;
  const lost = rngInt(1, Math.max(1, Math.round(3 * activity)));
  const actualLost = Math.min(lost, s.transport.trucksMax);
  if (actualLost <= 0) return;
  s.transport.trucksMax -= actualLost;
  s.transport.trucks = Math.min(s.transport.trucks, s.transport.trucksMax);
  s.messages.push(mkMsg(`${actualLost} vrachtwagen(s) in de buurt uitgeschakeld bij deze aanval.`, 'warn'));
}

function enemyAiAct(s) {
  const diff = DIFFICULTIES.find(d => d.id === s.difficultyId) || DIFFICULTIES[1];
  const stratPhase = enemyStrategicPhase(s.day);
  const activity = diff.aggressiveness * (stratPhase === 'vertraging' ? 0.6 : stratPhase === 'corrosion' ? 1.0 : 1.4);

  if (rng() < 0.15 * activity) {
    const cor = rngPick(s.corridors);
    if (cor) {
      const impact = rngRange(0.1, 0.35) * activity;
      cor.vulnerability = clamp(cor.vulnerability + impact * 0.3, 0, 0.9);
      cor.recentAttack = (cor.recentAttack || 0) + impact;
      const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
      if (chain.length) { const mid = chain[Math.floor(chain.length / 2)]; pushMarker(s, mid.x, mid.y, '⚡', '#ffbf00'); }
      s.messages.push(mkMsg(`Vijandelijke actie op ${cor.name} (${stratPhase}).`, 'warn'));
      destroyNearbyTrucks(s, activity, 0.35);
    }
  }
  if (stratPhase !== 'vertraging' && rng() < 0.1 * activity) {
    const targets = (diff.deepfake ? s.nodes.filter(n => n.type === 'energy' || n.type === 'hub') : s.nodes)
      .filter(n => nodeUsable(n) && !n.isHQ);
    const node = rngPick(targets.length ? targets : s.nodes.filter(n => nodeUsable(n) && !n.isHQ));
    if (node) {
      const avgBefore = Object.keys(node.stock).reduce((a, c) => a + node.stock[c] / Math.max(1, node.capacity[c]), 0) / Object.keys(node.stock).length;
      node.underAttackUntil = s.day + 1;
      Object.keys(node.stock).forEach(c => { node.stock[c] *= (1 - rngRange(0.05, 0.2) * activity * 0.3); });
      pushMarker(s, node.x, node.y, '💥', '#ff3333');
      s.messages.push(mkMsg(`Node onder aanval: ${node.name}.`, 'crit'));
      destroyNearbyTrucks(s, activity, 0.3);

      // Zwaar getroffen, reeds kritieke (of fragiele) nodes kunnen permanent uitgeschakeld raken.
      const destroyChance = (avgBefore < 0.15 ? 0.18 : FRAGILE_NODE_TYPES.includes(node.type) ? 0.08 : 0.03) * activity;
      if (rng() < destroyChance) {
        node.destroyed = true;
        Object.keys(node.stock).forEach(c => { node.stock[c] = 0; });
        pushMarker(s, node.x, node.y, '☠', '#ff3333', 1, true);
        s.messages.push(mkMsg(`NODE VERWOEST: ${node.name} — permanent uitgeschakeld voor de rest van het offensief.`, 'crit'));
      }
    }
  }
  if (diff.ew && rng() < 0.08 * activity) {
    s.units.filter(u => u.type === 'drone').forEach(u => { if (rng() < 0.3) u.stock.X = clamp(u.stock.X - 15, 0, 100); });
  }
  if (diff.deepfake && rng() < 0.05) {
    const e = rngPick(s.enemy.filter(x => !x.eliminated));
    if (e) e.detected = !e.detected; // sensor-spoofing
  }
  if (stratPhase === 'counterstrike' && rng() < 0.08 * activity) {
    s.enemy.filter(e => !e.eliminated && rng() < 0.3).forEach(e => { e.x -= rngRange(2, 6); });
    s.messages.push(mkMsg('Grootschalige tegenaanval gedetecteerd — Rood manoeuvreert.', 'crit'));
  }
  if (diff.deepfake && stratPhase === 'counterstrike' && rng() < 0.04 * activity) {
    const hq = s.nodes.find(n => n.id === s.hqNodeId);
    if (hq && hq.integrity > 0) {
      hq.integrity = clamp(hq.integrity - rngRange(15, 30), 0, 100);
      hq.underAttackUntil = s.day + 1;
      s.messages.push(mkMsg(`⚠ KERNCOMMANDO ONDER ZWARE AANVAL — integriteit nog ${Math.round(hq.integrity)}%!`, 'crit'));
    }
  }
}

/* ---------------------------------------------------------------------- */
/* 7. EVENT CARDS                                                          */
/* ---------------------------------------------------------------------- */
const EVENT_POOL = [
  { id: 'brug', w: 3, title: 'Brug gesaboteerd', text: 'Een brug op het netwerk wordt gesaboteerd en is 7 dagen onbruikbaar voor verkeer ter plaatse.',
    apply: s => {
      const bridge = rngPick((s.bridges || []).filter(b => !(b.saboteurDownUntil && b.saboteurDownUntil > s.day)));
      if (!bridge) return;
      bridge.saboteurDownUntil = s.day + 7;
      const cor = s.corridors.find(c => c.id === bridge.corridorId);
      if (cor) { cor.vulnerability = clamp(cor.vulnerability + 0.4, 0, 0.95); cor.bridgeDownUntil = s.day + 7; }
      pushMarker(s, bridge.x, bridge.y, '🌉', '#ff3333', 7);
    } },
  { id: 'sabotage', w: 3, title: 'Sabotage in de achterhoede', text: 'Civiele transporteurs weigeren te rijden. Class I-voorraad daalt 30% voor 2 dagen.',
    apply: s => { s.nodes.forEach(n => { if ('I' in n.stock) n.stock.I *= 0.7; }); } },
  { id: 'dronezwerm', w: 3, title: 'Drone-zwerm aanval', text: '20+ FPV-drones richten zich op een corridor. Escortes vereist, of 12u vertraging.',
    apply: s => { const cor = rngPick(s.corridors); if (cor) {
      cor.vulnerability = clamp(cor.vulnerability + 0.3, 0, 0.95);
      const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
      if (chain.length) { const mid = chain[Math.floor(chain.length / 2)]; pushMarker(s, mid.x, mid.y, '🛸', '#ffbf00'); }
    } } },
  { id: 'medevac', w: 2, title: 'Medische evacuatie-crisis', text: 'Veldhospitalen overstroomd. Herprioriteer helikopters naar MEDEVAC.',
    apply: s => { s.nodes.filter(n => n.type === 'medical').forEach(n => { n.stock.VIII *= 0.6; pushMarker(s, n.x, n.y, '⛑', '#ffbf00'); }); } },
  { id: 'corruptie', w: 2, title: 'Corruptie-onthulling', text: '15% van voorraden in een depot blijkt niet te bestaan. Morale daalt, politieke druk stijgt.',
    apply: s => { const nd = rngPick(s.nodes.filter(nodeUsable)); if (nd) { Object.keys(nd.stock).forEach(c => nd.stock[c] *= 0.85); pushMarker(s, nd.x, nd.y, '📉', '#ffbf00'); } s.politicalCapital = clamp(s.politicalCapital - 4, 0, 100); } },
  { id: 'supplychain', w: 2, title: 'Westerse supply chain verstoord', text: 'Class IX (halfgeleiders) niet beschikbaar voor 5 dagen. Drone-uitval stijgt.',
    apply: s => { s.units.filter(u => u.type === 'drone').forEach(u => { u.stock.IX = clamp(u.stock.IX - 25, 0, 100); }); } },
];

function checkEventCard(s) {
  const daysSince = s.day - s.lastEventDay;
  if (daysSince >= 2 && s.phase === 0 && rng() < 0.35) {
    const ev = weightedPick(EVENT_POOL);
    ev.apply(s);
    s.lastEventDay = s.day;
    s.eventLog.push({ day: s.day, title: ev.title, text: ev.text });
    s.messages.push(mkMsg(`EVENT: ${ev.title} — ${ev.text}`, 'warn'));
  }
}

/* ---------------------------------------------------------------------- */
/* 8. POLITIEKE LAAG                                                       */
/* ---------------------------------------------------------------------- */
const DIRECTIVES = [
  { id: 'versnel', title: 'Versnel de opmars', text: 'Politieke druk voor resultaten vóór volgende maand.',
    riskNote: 'Logistiek risico: depots overslaan verhoogt kwetsbaarheid.',
    onAccept: s => { s.politicalCapital = clamp(s.politicalCapital + 8, 0, 100); s.corridors.forEach(c => c.vulnerability = clamp(c.vulnerability + 0.08, 0, 0.9)); },
    onDecline: s => { s.politicalCapital = clamp(s.politicalCapital - 6, 0, 100); } },
  { id: 'burgers', title: 'Minimaliseer burgercasualties', text: 'Geen artillerie binnen 5km van steden.',
    riskNote: 'Tactisch risico: infanterie moet meer doen, Class VIII-verbruik stijgt.',
    onAccept: s => { s.politicalCapital = clamp(s.politicalCapital + 6, 0, 100); s.units.filter(u => u.system === 'infanterie').forEach(u => u.stock.VIII = clamp(u.stock.VIII - 0.5, 0, 20)); },
    onDecline: s => { s.politicalCapital = clamp(s.politicalCapital - 8, 0, 100); } },
  { id: 'precisie', title: 'Conserveer precisiemunitie', text: 'Internationale voorraad is beperkt.',
    riskNote: 'Economisch risico: artillerie/drones moeten selectiever inzetten.',
    onAccept: s => { s.politicalCapital = clamp(s.politicalCapital + 5, 0, 100); s.nodes.forEach(n => { if ('V' in n.stock) n.capacity.V *= 0.9; }); },
    onDecline: s => { s.politicalCapital = clamp(s.politicalCapital - 5, 0, 100); } },
];

/* ---- Handmatige corridorbeveiliging (speleractie D: "Corridors beveiligen of herrouteren") ---- */
function corridorAvgY(s, cor) {
  const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
  if (!chain.length) return 0;
  return chain.reduce((a, n) => a + n.y, 0) / chain.length;
}

function assignEscort(s, corridorId) {
  const cor = s.corridors.find(c => c.id === corridorId);
  if (!cor) return { ok: false, msg: 'Corridor niet gevonden.' };
  const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
  const candidates = s.units.filter(u => u.lossesFrac < 1 && u.system === 'artillerie' && u.status !== 'escort' && u.status !== 'engaged')
    .map(u => ({ u, d: Math.min(...chain.map(n => dist(u, n))) }))
    .filter(x => x.d <= 80)
    .sort((a, b) => a.d - b.d);
  if (!candidates.length) return { ok: false, msg: 'Geen beschikbare pantser/artillerie-eenheid binnen bereik (80km) van deze corridor.' };
  const u = candidates[0].u;
  u.status = 'escort'; u.autoAdvance = false; u.escortCorridorId = corridorId;
  u.escortUntil = absPhase(s) + CFG.PHASES_PER_DAY; // 1 dag escorte
  cor.vulnerability = clamp(cor.vulnerability - 0.15, 0.02, 0.95);
  cor.escortUntil = u.escortUntil;
  s.messages.push(mkMsg(`Escorte toegewezen: ${u.name.split('(')[0].trim()} beveiligt ${cor.name} voor 24u (kan niet oprukken zolang escorte loopt).`, 'good'));
  return { ok: true };
}

function rerouteCorridor(s, corridorId) {
  const cor = s.corridors.find(c => c.id === corridorId);
  if (!cor) return { ok: false, msg: 'Corridor niet gevonden.' };
  const myY = corridorAvgY(s, cor);
  const alt = s.corridors.filter(c => c.id !== corridorId)
    .map(c => ({ c, dy: Math.abs(corridorAvgY(s, c) - myY) }))
    .sort((a, b) => a.dy - b.dy)[0];
  if (!alt || alt.dy > s.gridH * 0.3) return { ok: false, msg: 'Geen secundaire corridor beschikbaar in dit gebied.' };
  cor.vulnerability = clamp(cor.vulnerability - 0.2, 0.02, 0.95);
  alt.c.vulnerability = clamp(alt.c.vulnerability + 0.08, 0, 0.9);
  s.messages.push(mkMsg(`Herrouteert: doorvoer van ${cor.name} deels via ${alt.c.name} — langzamer maar veiliger, extra last op ${alt.c.name}.`, 'good'));
  return { ok: true };
}

/* ---- Handmatig corridors aanleggen/loskoppelen (rechtsklik op een node) ----
   De gratis basiskoppeling (ensureNodeConnected) is puur bereikbaarheid; een extra of
   omgeleide koppeling die de speler zelf aanlegt is een echte keuze en kost tijd + materiaal,
   net als het bouwen van een nieuwe node. */
const CORRIDOR_LINK_COST = {
  weg:   { VII: 15, IV: 10, phases: 6 },
  spoor: { VII: 30, IV: 20, phases: 16 },
  water: { VII: 20, IV: 15, phases: 10 },
};

function nodesShareCorridor(s, aId, bId) {
  return s.corridors.some(c => c.nodeChain.includes(aId) && c.nodeChain.includes(bId));
}

// Spoor ('spoor') is géén optie meer voor door spelers aangelegde links — het spoorwegnet ligt
// vast vanaf dag 1 (zie genCorridors) en kan niet worden uitgebreid, enkel tijdelijk uitvallen.
function corridorLinkMode(s, a, b) {
  if (lineCrossesRiver(s, a, b)) return 'water';
  return 'weg';
}

function completeCorridorLink(s, fromId, toId) {
  const a = s.nodes.find(n => n.id === fromId), b = s.nodes.find(n => n.id === toId);
  if (!a || !b) return { ok: false, msg: 'Ongeldige node.' };
  if (a.id === b.id) return { ok: false, msg: 'Kies een andere node.' };
  if (!nodeUsable(a) || !nodeUsable(b)) return { ok: false, msg: 'Beide nodes moeten actief en operationeel zijn.' };
  if (nodesShareCorridor(s, a.id, b.id)) return { ok: false, msg: 'Deze nodes zijn al rechtstreeks verbonden.' };
  const mode = corridorLinkMode(s, a, b);
  const cost = CORRIDOR_LINK_COST[mode];
  const costKeys = Object.keys(cost).filter(k => k !== 'phases');
  const payer = [a, b, ...s.nodes.filter(nodeUsable)]
    .find(n => costKeys.every(c => (n.stock[c] || 0) >= cost[c]));
  if (!payer) return { ok: false, msg: `Onvoldoende voorraad (${costKeys.map(c => `${cost[c]} ${c}`).join(' + ')}) om deze corridor aan te leggen.` };
  costKeys.forEach(c => { payer.stock[c] -= cost[c]; });
  s.corridors.push({
    id: uid('cor'), name: `${a.name} – ${b.name}`, nodeChain: [a.id, b.id], mode,
    vulnerability: rngRange(0.15, 0.3), status: 'veilig', recentLossPct: 0, lossWindow: [],
    underConstruction: true, constructionCompletePhase: absPhase(s) + cost.phases,
  });
  s.messages.push(mkMsg(`Corridor-aanleg gestart: ${a.name} – ${b.name} (${mode}), gefinancierd vanuit ${payer.name}. Klaar over ${cost.phases * CFG.PHASE_HOURS}u.`, 'good'));
  return { ok: true };
}

function removeNodeFromCorridor(s, corridorId, nodeId) {
  const cor = s.corridors.find(c => c.id === corridorId);
  if (!cor) return { ok: false, msg: 'Corridor niet gevonden.' };
  if (cor.fixed) return { ok: false, msg: 'Dit is vaste spoorinfrastructuur en kan niet worden ontmanteld — enkel sabotage of vijandelijke aanwezigheid kan hem tijdelijk afsnijden.' };
  cor.nodeChain = cor.nodeChain.filter(id => id !== nodeId);
  if (cor.nodeChain.length < 2) {
    s.corridors = s.corridors.filter(c => c.id !== cor.id);
    s.messages.push(mkMsg(`Corridor opgeheven: ${cor.name} (te weinig knooppunten over).`, 'warn'));
  } else {
    s.messages.push(mkMsg(`Node losgekoppeld van ${cor.name}.`, 'warn'));
  }
  return { ok: true };
}

function deleteCorridor(s, corridorId) {
  const cor = s.corridors.find(c => c.id === corridorId);
  if (!cor) return { ok: false, msg: 'Corridor niet gevonden.' };
  if (cor.fixed) return { ok: false, msg: 'Dit is vaste spoorinfrastructuur en kan niet worden ontmanteld — enkel sabotage of vijandelijke aanwezigheid kan hem tijdelijk afsnijden.' };
  s.corridors = s.corridors.filter(c => c.id !== corridorId);
  s.messages.push(mkMsg(`Corridor opgeheven: ${cor.name}.`, 'warn'));
  return { ok: true };
}

function updateCorridorConstruction(s) {
  const now = absPhase(s);
  for (const cor of s.corridors) {
    if (cor.underConstruction && cor.constructionCompletePhase <= now) {
      cor.underConstruction = false;
      s.messages.push(mkMsg(`Corridor voltooid: ${cor.name}.`, 'good'));
    }
  }
}

function checkPoliticalDirective(s) {
  if (s.day - s.lastDirectiveDay >= 10 && s.phase === 0 && s.day > 1) {
    s.lastDirectiveDay = s.day;
    const dir = rngPick(DIRECTIVES);
    UI.paused = true;
    showDirectiveModal(dir);
  }
}

/* ---------------------------------------------------------------------- */
/* 9. RENDERING                                                            */
/* ---------------------------------------------------------------------- */
function resizeCanvas() {
  const canvas = document.getElementById('map-canvas');
  const wrap = document.getElementById('map-wrap');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = wrap.clientWidth * dpr;
  canvas.height = wrap.clientHeight * dpr;
  canvas.style.width = wrap.clientWidth + 'px';
  canvas.style.height = wrap.clientHeight + 'px';
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const MAP_PAD = { l: 34, r: 10, t: 18, b: 10 }; // links/boven ruimte voor de km-coördinaatassen

function mapToPx(s, gx, gy) {
  const canvas = document.getElementById('map-canvas');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cellW = (w - MAP_PAD.l - MAP_PAD.r) / s.gridW, cellH = (h - MAP_PAD.t - MAP_PAD.b) / s.gridH;
  return { px: MAP_PAD.l + gx * cellW, py: MAP_PAD.t + gy * cellH, cellW, cellH };
}

function drawAxes(ctx, s, w, h) {
  ctx.font = '9px monospace';
  ctx.textBaseline = 'alphabetic';
  const stepX = s.gridW <= 20 ? 2 : 5;
  const stepY = s.gridH <= 20 ? 2 : 5;
  ctx.strokeStyle = '#8a8d80'; ctx.fillStyle = '#8a8d80'; ctx.lineWidth = 1;
  for (let x = 0; x < s.gridW; x += stepX) {
    const { px } = mapToPx(s, x, 0);
    const km = x * CFG.TILE_KM;
    ctx.beginPath(); ctx.moveTo(px, MAP_PAD.t - 4); ctx.lineTo(px, MAP_PAD.t); ctx.stroke();
    ctx.fillText(String(km), px - (km >= 100 ? 8 : km >= 10 ? 5 : 2), MAP_PAD.t - 6);
  }
  for (let y = 0; y < s.gridH; y += stepY) {
    const { py } = mapToPx(s, 0, y);
    const km = y * CFG.TILE_KM;
    ctx.beginPath(); ctx.moveTo(MAP_PAD.l - 4, py); ctx.lineTo(MAP_PAD.l, py); ctx.stroke();
    ctx.fillText(String(km), 2, py + 3);
  }
  ctx.fillStyle = '#ffbf00';
  ctx.fillText('km', 2, MAP_PAD.t - 6);
}

function renderMap() {
  const s = GameState;
  const canvas = document.getElementById('map-canvas');
  if (!canvas || !s) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);

  // terrein
  for (let y = 0; y < s.gridH; y++) {
    for (let x = 0; x < s.gridW; x++) {
      const cell = s.terrainGrid[y][x];
      const { px, py, cellW, cellH } = mapToPx(s, x, y);
      ctx.fillStyle = cell.known ? TERRAIN[cell.terrain].color : '#161712';
      ctx.fillRect(px, py, cellW + 0.6, cellH + 0.6);
      if (!cell.known) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(px, py, cellW + 0.6, cellH + 0.6); }
    }
  }

  // plaatsnamen (cosmetisch, altijd zichtbaar)
  ctx.font = 'italic 8px monospace';
  ctx.fillStyle = 'rgba(180,182,168,0.55)';
  for (const p of (s.placeNames || [])) {
    const { px, py } = mapToPx(s, p.x, p.y);
    ctx.fillText(p.name, px + 4, py - 2);
  }

  // objectief
  {
    const { px, py, cellH } = mapToPx(s, s.gridW - 1, 0);
    ctx.strokeStyle = '#ffbf00'; ctx.setLineDash([4, 3]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ffbf00'; ctx.font = '10px monospace'; ctx.fillText('OMEGA', px - 30, 14);
  }

  // corridors
  for (const cor of s.corridors) {
    const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
    if (chain.length < 2) continue;
    const modeStyle = CORRIDOR_MODE_STYLE[cor.mode] || CORRIDOR_MODE_STYLE.weg;
    if (cor.underConstruction) {
      ctx.strokeStyle = '#ffbf00'; ctx.setLineDash([3, 3]); ctx.lineWidth = modeStyle.width * 0.7; ctx.globalAlpha = 0.55;
    } else if (cor.frontCut) {
      ctx.strokeStyle = '#777777'; ctx.setLineDash([2, 4]); ctx.lineWidth = modeStyle.width * 0.7; ctx.globalAlpha = 0.5;
    } else {
      ctx.strokeStyle = cor.status === 'onderbroken' ? '#ff3333' : cor.status === 'onder_druk' ? '#ffbf00' : '#4caf50';
      ctx.setLineDash(modeStyle.dash);
      const blinking = cor.status === 'onderbroken' && !cor.alertAcknowledged;
      ctx.globalAlpha = blinking ? (0.4 + 0.6 * Math.abs(Math.sin(Date.now() / 180))) : 0.8;
      ctx.lineWidth = modeStyle.width + (cor.id === UI.selectedCorridorId ? 1.6 : 0);
    }
    ctx.beginPath();
    chain.forEach((n, i) => { const { px, py } = mapToPx(s, n.x, n.y); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
    ctx.stroke();
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (cor.frontCut) {
      const mid = chain[Math.floor(chain.length / 2)];
      const { px, py } = mapToPx(s, mid.x, mid.y);
      ctx.fillStyle = '#777777'; ctx.font = '10px monospace'; ctx.fillText('🚧', px - 5, py - 8);
    }
    if (cor.escortUntil && cor.escortUntil > absPhase(s)) {
      const mid = chain[Math.floor(chain.length / 2)];
      const { px, py } = mapToPx(s, mid.x, mid.y);
      ctx.fillStyle = '#87ceeb'; ctx.font = '10px monospace'; ctx.fillText('🛡', px - 5, py - 8);
    }
  }

  // achtergrondstroom: subtiele puls langs corridors waar zojuist automatisch voorraad is doorgevoerd
  // (loopt gelijk met de reële voortgang binnen de huidige fase, ongeacht snelheid)
  const flowFrac = clamp(UI.phaseElapsed / Math.max(1, phaseMs()), 0, 1);
  for (const fp of s.flowPulses) {
    const frac = flowFrac;
    const gx = fp.fromX + (fp.toX - fp.fromX) * frac, gy = fp.fromY + (fp.toY - fp.fromY) * frac;
    const { px, py } = mapToPx(s, gx, gy);
    const cvColor = { I: '#4caf50', III: '#cccccc', IV: '#b5a642', V: '#ff3333', VI: '#87ceeb', VII: '#6f8a3f', VIII: '#e0e0e0', IX: '#ffbf00', X: '#7ec8e3' }[fp.cls] || '#87ceeb';
    ctx.beginPath(); ctx.arc(px, py, 1.8, 0, Math.PI * 2);
    ctx.fillStyle = cvColor; ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1;
  }

  // bruggen: vaste terreininfrastructuur, altijd zichtbaar (geen fog of war — het zijn
  // geografische kenmerken, geen inlichtingen). Rood/doorgestreept = door sabotage uitgeschakeld.
  for (const b of (s.bridges || [])) {
    const { px, py } = mapToPx(s, b.x, b.y);
    const down = b.saboteurDownUntil && b.saboteurDownUntil > s.day;
    ctx.font = '12px monospace'; ctx.textAlign = 'center';
    ctx.fillStyle = down ? '#ff3333' : '#c9b37a';
    ctx.fillText(down ? '✕' : '🌉', px, py + 4);
    ctx.textAlign = 'left';
  }

  // nodes
  for (const nd of s.nodes) {
    const { px, py } = mapToPx(s, nd.x, nd.y);
    const t = NODE_TYPES[nd.type];
    if (nd.destroyed) {
      ctx.strokeStyle = '#ff3333'; ctx.lineWidth = 1.6; ctx.globalAlpha = 0.7;
      ctx.beginPath(); ctx.moveTo(px - 5, py - 5); ctx.lineTo(px + 5, py + 5); ctx.moveTo(px + 5, py - 5); ctx.lineTo(px - 5, py + 5); ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    if (nd.planned && !nd.active) {
      const reqs = ACTIVATION_REQ[nd.type] || [];
      const frac = reqs.length ? reqs.reduce((a, r) => a + clamp(r.classes.reduce((x, c) => x + (nd.delivered[c] || 0), 0) / r.amt, 0, 1), 0) / reqs.length : 0;
      ctx.setLineDash([2, 2]); ctx.strokeStyle = t.color; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.arc(px, py, t.radius, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      if (frac > 0) {
        ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, t.radius + 2, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
      }
      if (nd.id === UI.selectedNodeId) { ctx.strokeStyle = '#87ceeb'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, t.radius + 6, 0, Math.PI * 2); ctx.stroke(); }
      continue;
    }
    const avgStock = Object.keys(nd.stock).reduce((a, c) => a + nd.stock[c] / Math.max(1, nd.capacity[c]), 0) / Object.keys(nd.stock).length;
    let color = avgStock > 0.4 ? '#4caf50' : avgStock > 0.15 ? '#ffbf00' : '#ff3333';
    ctx.beginPath(); ctx.arc(px, py, t.radius, 0, Math.PI * 2);
    if (nd.underConstruction) { ctx.setLineDash([2, 2]); ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 1.4; ctx.stroke(); ctx.setLineDash([]); }
    else {
      ctx.fillStyle = color; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = t.color; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (nd.isHQ) {
      ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(px, py, t.radius + 4, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffbf00'; ctx.font = 'bold 9px monospace'; ctx.fillText('HQ', px + t.radius + 5, py + 3);
    }
    if (nd.underAttackUntil > s.day) { ctx.strokeStyle = '#ff3333'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, t.radius + 3 + Math.sin(Date.now() / 150) * 2, 0, Math.PI * 2); ctx.stroke(); }
    if (nd.id === UI.selectedNodeId) { ctx.strokeStyle = '#87ceeb'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, t.radius + 5, 0, Math.PI * 2); ctx.stroke(); }
  }

  // vijand
  for (const e of s.enemy) {
    if (e.eliminated || !e.detected) continue;
    const { px, py } = mapToPx(s, e.x, e.y);
    ctx.fillStyle = '#ff3333';
    ctx.beginPath(); ctx.moveTo(px, py - 5); ctx.lineTo(px + 5, py + 4); ctx.lineTo(px - 5, py + 4); ctx.closePath(); ctx.fill();
  }

  // eigen eenheden
  const PRIORITY_COLOR = { P1: '#ff3333', P2: '#ffbf00', P3: null, P4: '#6b6b6b' };
  for (const u of s.units) {
    if (u.lossesFrac >= 1) continue;
    const { px, py } = mapToPx(s, u.x, u.y);
    ctx.fillStyle = u.status === 'engaged' ? '#ff9955' : u.status === 'escort' ? '#7ec8e3' : '#87ceeb';
    ctx.fillRect(px - 4, py - 4, 8, 8);
    ctx.strokeStyle = '#0c0d0a'; ctx.lineWidth = 1; ctx.strokeRect(px - 4, py - 4, 8, 8);
    const pColor = PRIORITY_COLOR[u.priority];
    if (pColor) { ctx.fillStyle = pColor; ctx.fillRect(px + 2, py - 6, 4, 4); }
    if (u.id === UI.selectedUnitId) { ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 2; ctx.strokeRect(px - 6, py - 6, 12, 12); }
    if (u.degradedFlags && (u.degradedFlags.grounded || u.degradedFlags.noAmmo)) {
      ctx.fillStyle = '#ff3333'; ctx.font = '9px monospace'; ctx.fillText('!', px + 5, py - 4);
    }
  }

  // AI-EXPERIMENT: maak engagements zichtbaar — een lijn tussen de aangrijpende eenheid en de
  // (ontdekte) vijand waarmee ze in contact is, plus een markering op de vijandelijke locatie,
  // zodat je op de kaart ziet wie wie bestrijdt i.p.v. alleen een oranje stip bij de eigen eenheid.
  // Niet-ontdekte vijanden blijven verborgen (fog of war blijft intact).
  for (const u of s.units) {
    if (u.lossesFrac >= 1 || u.status !== 'engaged' || !u.engagingEnemyIds || !u.engagingEnemyIds.length) continue;
    const { px: upx, py: upy } = mapToPx(s, u.x, u.y);
    u.engagingEnemyIds.forEach(eid => {
      const e = s.enemy.find(x => x.id === eid);
      if (!e || e.eliminated || !e.detected) return;
      const { px: epx, py: epy } = mapToPx(s, e.x, e.y);
      ctx.strokeStyle = 'rgba(255,153,85,0.7)'; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(upx, upy); ctx.lineTo(epx, epy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ff9955'; ctx.font = '10px monospace'; ctx.fillText('⚔', epx - 4, epy - 7);
    });
  }

  // hover: welke eenheden bevoorraadt deze node?
  if (UI.hoveredNodeId) {
    const hoveredNode = s.nodes.find(n => n.id === UI.hoveredNodeId);
    if (hoveredNode && nodeUsable(hoveredNode)) {
      const served = nodeServedUnits(s, hoveredNode);
      const { px: npx, py: npy } = mapToPx(s, hoveredNode.x, hoveredNode.y);
      served.forEach(({ unit, inTransit }) => {
        const { px, py } = mapToPx(s, unit.x, unit.y);
        ctx.strokeStyle = inTransit ? '#ffbf00' : '#87ceeb';
        ctx.lineWidth = 1.2; ctx.globalAlpha = 0.7; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(npx, npy); ctx.lineTo(px, py); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 2;
        ctx.strokeRect(px - 6, py - 6, 12, 12);
      });
    }
  }

  // hover: objectief van een eenheid
  if (UI.hoveredUnitId) {
    const hu = s.units.find(u => u.id === UI.hoveredUnitId);
    if (hu && hu.lossesFrac < 1) {
      const { px: upx, py: upy } = mapToPx(s, hu.x, hu.y);
      const { px: dpx, py: dpy } = mapToPx(s, hu.destination.x, hu.destination.y);
      ctx.strokeStyle = '#87ceeb'; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.7; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(upx, upy); ctx.lineTo(dpx, dpy); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.fillStyle = '#87ceeb'; ctx.beginPath(); ctx.arc(dpx, dpy, 3, 0, Math.PI * 2); ctx.fill();
    }
  }

  // OLBM-advies gehoverd: betrokken eenheid/node laten oplichten op de kaart
  if (UI.highlightedAdviceUnitId || UI.highlightedAdviceNodeId) {
    const pulse = 0.5 + 0.4 * Math.abs(Math.sin(Date.now() / 220));
    ctx.strokeStyle = '#87ceeb'; ctx.lineWidth = 2.4; ctx.globalAlpha = pulse;
    if (UI.highlightedAdviceUnitId) {
      const hu = s.units.find(u => u.id === UI.highlightedAdviceUnitId);
      if (hu && hu.lossesFrac < 1) { const { px, py } = mapToPx(s, hu.x, hu.y); ctx.strokeRect(px - 8, py - 8, 16, 16); }
    }
    if (UI.highlightedAdviceNodeId) {
      const hn = s.nodes.find(n => n.id === UI.highlightedAdviceNodeId);
      if (hn) { const t = NODE_TYPES[hn.type]; const { px, py } = mapToPx(s, hn.x, hn.y); ctx.beginPath(); ctx.arc(px, py, t.radius + 6, 0, Math.PI * 2); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  // kies-modus: geldige doelen laten subtiel pulseren zodat direct duidelijk is wat aanklikbaar is
  if (UI.pickingSupplyTargetForNodeId || UI.corridorLinkFromId) {
    const pulse = 0.35 + 0.35 * Math.abs(Math.sin(Date.now() / 300));
    ctx.strokeStyle = '#ffbf00'; ctx.lineWidth = 1.6; ctx.globalAlpha = pulse;
    if (UI.pickingSupplyTargetForNodeId) {
      const sourceId = UI.pickingSupplyTargetForNodeId;
      s.units.filter(u => u.lossesFrac < 1).forEach(u => { const { px, py } = mapToPx(s, u.x, u.y); ctx.strokeRect(px - 7, py - 7, 14, 14); });
      s.nodes.filter(n => n.id !== sourceId && !n.underConstruction && !n.destroyed).forEach(n => {
        const t = NODE_TYPES[n.type]; const { px, py } = mapToPx(s, n.x, n.y);
        ctx.beginPath(); ctx.arc(px, py, t.radius + 4, 0, Math.PI * 2); ctx.stroke();
      });
    } else if (UI.corridorLinkFromId) {
      const sourceId = UI.corridorLinkFromId;
      s.nodes.filter(n => n.id !== sourceId && nodeUsable(n) && !nodesShareCorridor(s, sourceId, n.id)).forEach(n => {
        const t = NODE_TYPES[n.type]; const { px, py } = mapToPx(s, n.x, n.y);
        ctx.beginPath(); ctx.arc(px, py, t.radius + 4, 0, Math.PI * 2); ctx.stroke();
      });
    }
    ctx.globalAlpha = 1;
  }

  // konvooien onderweg
  for (const cv of s.convoys) {
    const frac = clamp((absPhase(s) - cv.startPhase) / Math.max(0.01, cv.etaPhases), 0, 1);
    const gx = cv.fromX + (cv.toX - cv.fromX) * frac, gy = cv.fromY + (cv.toY - cv.fromY) * frac;
    const { px, py } = mapToPx(s, gx, gy);
    const cvColor = { I: '#4caf50', III: '#cccccc', IV: '#b5a642', V: '#ff3333', VI: '#87ceeb', VII: '#6f8a3f', VIII: '#e0e0e0', IX: '#ffbf00', X: '#7ec8e3' }[cv.cls] || '#87ceeb';
    ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2);
    ctx.fillStyle = cvColor; ctx.fill(); ctx.strokeStyle = '#0c0d0a'; ctx.lineWidth = 0.8; ctx.stroke();
  }

  // event- en aanvalsmarkeringen (>=1 speldag zichtbaar; permanent voor blijvend uitgeschakelde eenheden/nodes)
  for (const m of s.mapMarkers) {
    const { px, py } = mapToPx(s, m.x, m.y);
    const permanent = m.expiresAtPhase === Infinity;
    ctx.globalAlpha = permanent ? 0.9 : 0.75 + 0.25 * Math.sin(Date.now() / 200);
    ctx.font = permanent ? 'bold 13px monospace' : '13px monospace';
    ctx.fillStyle = m.color;
    ctx.fillText(m.icon, px - 6, py - 10);
    ctx.globalAlpha = 1;
  }

  drawAxes(ctx, s, w, h);
}

function renderAll() {
  const s = GameState; if (!s) return;
  document.getElementById('hdr-day').textContent = s.day;
  document.getElementById('hdr-time').textContent = String(s.phase * CFG.PHASE_HOURS).padStart(2, '0') + ':00';
  document.getElementById('hdr-weather').textContent = `${s.weather}, ${s.season}`;
  document.getElementById('hdr-scenario').textContent = s.scenarioName;
  document.getElementById('hdr-political').textContent = Math.round(s.politicalCapital) + '%';

  const setDot = (id, v) => { const el = document.querySelector(`#${id} .ooda-dot`); if (!el) return; el.className = 'ooda-dot ' + (v >= 1 ? 'g' : v >= 0.5 ? 'o' : 'r'); };
  setDot('ooda-observe', s.ooda.observe); setDot('ooda-orient', s.ooda.orient);

  document.getElementById('planning-banner').classList.toggle('hidden', s.stage !== 'planning');
  document.getElementById('ooda-bar').classList.toggle('hidden', s.stage === 'planning');
  if (s.stage === 'planning') {
    document.getElementById('planning-count').textContent = `${s.nodes.filter(n => n.planned).length} locaties gepland`;
  }

  renderMessages(s);
  renderFlow(s); renderClasses(s); renderTransport(s); renderNodeList(s);
  renderOlbm(s); renderAlerts(s); renderEventLog(s); renderPolitical(s);
}

function renderMessages(s) {
  const el = document.getElementById('message-stream');
  const last = s.messages.slice(-6).map(m => `[D${m.day}] ${m.text}`).join('   •   ');
  el.textContent = last;
}

function renderFlow(s) {
  const el = document.getElementById('flow-diagram');
  const classColors = { I: '#4caf50', III: '#333', V: '#ff3333', VIII: '#e0e0e0', X: '#87ceeb' };
  let html = '<div class="card-sub">Strategische Hub → Spoor → Distributiepunt → Vrachtwagens → FARP/Micro-Depot → Eenheid</div>';
  const totalsByClass = {};
  ['I', 'III', 'V', 'VIII', 'X'].forEach(c => { totalsByClass[c] = s.nodes.reduce((a, n) => a + (n.stock[c] || 0), 0); });
  const maxV = Math.max(1, ...Object.values(totalsByClass));
  Object.entries(totalsByClass).forEach(([c, v]) => {
    html += `<div class="bar-row"><span class="bar-label">${c}</span><div class="bar-track"><div class="bar-fill" style="width:${(v / maxV * 100).toFixed(0)}%;background:${classColors[c]}"></div></div><span class="bar-val">${Math.round(v)}t</span></div>`;
  });
  html += `<div class="card-sub" style="margin-top:10px;">Transportverlies totaal: ${s.stats.transportTotalTon > 0 ? fmt1(100 * s.stats.transportLossesTon / s.stats.transportTotalTon) : '0.0'}%</div>`;
  el.innerHTML = html;
}

function renderClasses(s) {
  const el = document.getElementById('classes-dashboard');
  let html = '';
  const allClasses = [...DAY_CLASSES, ...PCT_CLASSES];
  allClasses.forEach(c => {
    const avg = c in {}; // noop
    const vals = s.units.filter(u => u.lossesFrac < 1).map(u => u.stock[c]);
    const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
    const isDay = DAY_CLASSES.includes(c);
    const pct = isDay ? clamp(mean / 6 * 100, 0, 100) : mean;
    const cls = pct > 50 ? '' : pct > 20 ? 'warn' : 'crit';
    const infoId = 'info-' + c;
    html += `<div class="card">
      <div class="card-title">${CLASS_LABEL[c]} ${c === 'III' ? `<span class="tooltip-info" data-q="classIII" style="cursor:pointer;color:#ffbf00;">ⓘ</span>` : ''}</div>
      <div class="bar-row"><div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct.toFixed(0)}%"></div></div><span class="bar-val">${isDay ? fmt1(mean) + 'd' : Math.round(mean) + '%'}</span></div>
    </div>`;
  });
  el.innerHTML = html;
  el.querySelectorAll('.tooltip-info').forEach(b => b.onclick = (ev) => showQuoteTooltip(ev, b.dataset.q));
}

function renderTransport(s) {
  const el = document.getElementById('transport-list');
  const poolBar = (icon, label, have, max, sub) => {
    const pct = max > 0 ? have / max * 100 : 0;
    const pctCls = pct > 40 ? '' : pct > 15 ? 'warn' : 'crit';
    return `<div class="card"><div class="card-title">${icon} ${label}</div>
      <div class="bar-row"><div class="bar-track"><div class="bar-fill ${pctCls}" style="width:${pct}%"></div></div><span class="bar-val">${have}/${max}</span></div>
      <div class="card-sub">${sub}</div></div>`;
  };
  let html = poolBar('🚚', 'Vrachtwagenpool', s.transport.trucks, s.transport.trucksMax, 'Elke fase 5 dagen: kleine productieaanvulling. Verliezen bij vijandelijke aanvallen zijn permanent.');
  html += poolBar('🚁', 'Helikopterpool', s.transport.helicopters, s.transport.helicoptersMax, 'Snel en flexibel, maar schaars — groeit trager dan de vrachtwagenpool.');
  html += poolBar('🚂', 'Treinstellenpool', s.transport.trains, s.transport.trainsMax, 'Hoogste capaciteit per eenheid, maar zeer beperkt aantal beschikbaar.');
  s.corridors.forEach(cor => {
    const tag = cor.frontCut ? 'tag-warn' : cor.status === 'onderbroken' ? 'tag-crit' : cor.status === 'onder_druk' ? 'tag-warn' : 'tag-ok';
    const statusLabel = cor.frontCut ? 'afgesneden (vijandelijk gebied)' : cor.status;
    html += `<div class="card"><div class="card-title">${cor.name}${cor.fixed ? ' 🔒' : ''} <span class="tag ${tag}">${statusLabel}</span></div>
      <div class="card-sub">Modus: ${cor.mode} · Kwetsbaarheid: ${Math.round(cor.vulnerability * 100)}% · Nodes: ${cor.nodeChain.length}</div></div>`;
  });
  el.innerHTML = html || '<div class="card-sub">Geen corridors.</div>';
}

// Klik op een lijstitem selecteert/highlight de node op de kaart (de kaart is de primaire
// werkplek); een expliciete "Details"-knop opent het venster met acties.
const DETAILS_BTN = (id) => `<button class="node-details-btn" data-id="${id}" style="width:100%;margin-top:6px;padding:4px 0;font-size:0.68rem;background:var(--bg-3);border:1px solid var(--border);color:var(--text-1);border-radius:4px;">🔍 Details</button>`;

function renderNodeList(s) {
  const el = document.getElementById('node-list');
  const filter = (document.getElementById('node-filter').value || '').toLowerCase();
  let html = '';
  s.nodes.filter(n => !filter || n.name.toLowerCase().includes(filter) || n.type.includes(filter)).slice(0, 150).forEach(nd => {
    if (nd.destroyed) {
      html += `<div class="card node-row" data-id="${nd.id}">
        <div class="card-title">${nd.name} <span class="tag tag-crit">☠ VERWOEST</span></div>
        <div class="card-sub">${NODE_TYPES[nd.type].label}</div>
        ${DETAILS_BTN(nd.id)}</div>`;
      return;
    }
    if (nd.planned && !nd.active) {
      const reqs = ACTIVATION_REQ[nd.type] || [];
      const frac = reqs.length ? reqs.reduce((a, r) => a + clamp(r.classes.reduce((x, c) => x + (nd.delivered[c] || 0), 0) / r.amt, 0, 1), 0) / reqs.length : 0;
      html += `<div class="card node-row" data-id="${nd.id}">
        <div class="card-title">${nd.name} <span class="tag tag-warn">${Math.round(frac * 100)}% geactiveerd</span></div>
        <div class="card-sub">${NODE_TYPES[nd.type].label} · 📋 gepland, nog niet operationeel</div>
        <button class="activate-node-btn" data-id="${nd.id}" style="width:100%;margin-top:6px;background:var(--olive);color:#fff;border:1px solid var(--olive-light);border-radius:4px;padding:5px 0;font-size:0.7rem;">⚡ Activeer vanaf dichtstbijzijnde hub</button>
        ${DETAILS_BTN(nd.id)}
      </div>`;
      return;
    }
    const avgStock = Object.keys(nd.stock).reduce((a, c) => a + nd.stock[c] / Math.max(1, nd.capacity[c]), 0) / Object.keys(nd.stock).length;
    const tag = avgStock > 0.4 ? 'tag-ok' : avgStock > 0.15 ? 'tag-warn' : 'tag-crit';
    html += `<div class="card node-row" data-id="${nd.id}">
      <div class="card-title">${nd.name} <span class="tag ${tag}">${Math.round(avgStock * 100)}%</span></div>
      <div class="card-sub">${NODE_TYPES[nd.type].label}${nd.underAttackUntil > s.day ? ' · ⚠ ONDER AANVAL' : ''}</div>
      ${DETAILS_BTN(nd.id)}
    </div>`;
  });
  el.innerHTML = html;
  if (UI.selectedNodeId) { const sel = el.querySelector(`.node-row[data-id="${UI.selectedNodeId}"]`); if (sel) sel.classList.add('selected'); }
  el.querySelectorAll('.node-row').forEach(r => r.addEventListener('click', (ev) => {
    if (ev.target.closest('button')) return; // knoppen regelen hun eigen actie
    UI.selectedNodeId = r.dataset.id;
    renderAll();
  }));
  el.querySelectorAll('.node-details-btn').forEach(b => b.onclick = (ev) => {
    ev.stopPropagation();
    UI.selectedNodeId = b.dataset.id;
    openNodeModal(b.dataset.id);
  });
  el.querySelectorAll('.activate-node-btn').forEach(b => b.onclick = (ev) => {
    ev.stopPropagation();
    const res = activatePlannedNode(s, b.dataset.id);
    if (!res.ok) s.messages.push(mkMsg(res.msg, 'crit'));
    renderAll();
  });
}

// AI-EXPERIMENT: de OODA-balk gaf voorheen alleen een stoplichtkleur zonder toelichting. Dit
// rapport vertaalt diezelfde s.ooda-staat (nu gevoed door echte sensordata-staleness en
// inlichtingenconflicten, zie updateOoda) naar een leesbare duiding, elke fase opnieuw.
function renderOodaReport(s) {
  const el = document.getElementById('ooda-report');
  if (!el) return;
  const meta = s.ooda.meta || { trackedCount: 0, worstAgeHours: 0, conflicting: false };
  let observeText;
  if (meta.trackedCount === 0) observeText = 'Geen actieve vijandelijke contacten — geen sensordata om te verouderen.';
  else if (meta.worstAgeHours <= 2) observeText = `${meta.trackedCount} contact(en) bevestigd, oudste ${fmt1(meta.worstAgeHours)}u geleden — actueel beeld.`;
  else if (meta.worstAgeHours <= 6) observeText = `Oudste bevestigde contact is ${fmt1(meta.worstAgeHours)}u oud — gedeeltelijk verouderd beeld.`;
  else observeText = `Oudste bevestigde contact is ${fmt1(meta.worstAgeHours)}u oud — ernstig verouderd, posities mogelijk niet meer accuraat.`;
  const orientText = meta.conflicting
    ? 'Tegenstrijdige inlichtingen gemeld deze fase — OLBM-advies draagt verhoogde onzekerheid.'
    : 'Geen tegenstrijdige inlichtingen — OLBM-advies is consistent met waargenomen data.';
  el.innerHTML = `<div class="card" style="margin-bottom:8px;">
    <div class="card-title">🛰️ OBSERVE/ORIENT — Fase ${String(s.phase * CFG.PHASE_HOURS).padStart(2, '0')}:00</div>
    <div class="card-sub">Observe: ${observeText}</div>
    <div class="card-sub">Orient: ${orientText}</div>
  </div>`;
}

function renderOlbm(s) {
  document.getElementById('olbm-phase-label').textContent = `Fase ${String(s.phase * CFG.PHASE_HOURS).padStart(2, '0')}:00`;
  renderOodaReport(s);
  const el = document.getElementById('olbm-advice-list');
  if (!s.aiAdvice.length) { el.innerHTML = '<div class="card-sub">Geen kritieke adviezen deze fase.</div>'; return; }
  let html = '';
  s.aiAdvice.forEach(a => {
    html += `<div class="card advice-card ${a.severity}" data-unit="${a.unitId || ''}" data-node="${a.nodeId || ''}">
      <div class="advice-title">${a.kind === 'critical' ? '⚠️' : a.kind === 'forecast' ? '📊' : a.kind === 'newnode' ? '🗺️' : a.kind === 'order' ? '📦' : a.kind === 'activate' ? '🔧' : a.kind === 'priority' ? '🎖' : a.kind === 'depot' ? '🏭' : '⚡'} ${a.title}</div>
      <div class="advice-body">${a.body}</div>
      <div class="advice-actions">
        <button class="accept" data-id="${a.id}" data-act="accept" ${a.action ? '' : 'disabled'}>ACCEPT</button>
        <button class="adjust" data-id="${a.id}" data-act="adjust" ${a.action ? '' : 'disabled'}>ADJUST</button>
        <button class="ignore" data-id="${a.id}" data-act="ignore">IGNORE</button>
      </div>
    </div>`;
  });
  el.innerHTML = html;
  el.querySelectorAll('button[data-act]').forEach(b => b.onclick = () => handleAdviceAction(b.dataset.id, b.dataset.act));
  el.querySelectorAll('.advice-card').forEach(card => {
    card.addEventListener('mouseenter', () => { UI.highlightedAdviceUnitId = card.dataset.unit || null; UI.highlightedAdviceNodeId = card.dataset.node || null; });
    card.addEventListener('mouseleave', () => { UI.highlightedAdviceUnitId = null; UI.highlightedAdviceNodeId = null; });
  });
}

function handleAdviceAction(adviceId, act) {
  const s = GameState;
  const adv = s.aiAdvice.find(a => a.id === adviceId);
  if (!adv) return;
  const u = s.units.find(un => un.id === adv.unitId);
  const debtEntry = { at: s.day * CFG.PHASES_PER_DAY + s.phase, unitId: adv.unitId, action: act, cls: adv.cls, lossesFracAt: u ? u.lossesFrac : 0, checked: false };
  if (act === 'accept' && adv.action) { adv.action(); s.decisionDebt.accepted++; s.messages.push(mkMsg(`OLBM-advies geaccepteerd: ${adv.title}.`, 'good')); }
  else if (act === 'adjust' && adv.action) { openAdjustModal(adv); s.decisionDebt.adjusted++; }
  else if (act === 'ignore') { s.decisionDebt.ignored++; s.decisionDebt.log.push(debtEntry); s.messages.push(mkMsg(`OLBM-advies genegeerd: ${adv.title}.`, 'warn')); }
  s.aiAdvice = s.aiAdvice.filter(a => a.id !== adviceId);
  renderAll();
}

function renderAlerts(s) {
  const el = document.getElementById('alerts-list');
  const broken = s.corridors.filter(c => c.status === 'onderbroken');
  let html = broken.map(c => `<div class="card advice-card crit"><div class="card-title">${c.name} <span class="tag tag-crit">ONDERBROKEN</span></div>
    <div class="card-sub">&gt;40% uitval in 6u of brug plat — herroutering/escorte aanbevolen.${c.alertAcknowledged ? ' (bevestigd, knippert niet meer)' : ''}</div>
    ${!c.alertAcknowledged ? `<button class="ack-corridor-btn" data-cor="${c.id}" style="width:100%;margin-top:6px;padding:5px 0;font-size:0.7rem;background:var(--bg-3);border:1px solid var(--border);color:var(--text-0);border-radius:4px;">Bevestigen (stopt knipperen)</button>` : ''}
  </div>`).join('');
  const crit = olbmCriticalityScan(s);
  html += crit.map(c => `<div class="card"><div class="card-title">${c.unit.name.split('(')[0].trim()} <span class="tag tag-crit">${c.shortage}</span></div>
    <div class="card-sub">Min. voorraad: ${fmt1(Math.min(c.unit.stock.V, c.unit.stock.III, c.unit.stock.I))} dagen</div></div>`).join('');
  const underAttack = s.nodes.filter(n => n.underAttackUntil > s.day);
  html += underAttack.map(n => `<div class="card"><div class="card-title">${n.name} <span class="tag tag-crit">AANVAL</span></div></div>`).join('');
  el.innerHTML = html || '<div class="card-sub">Geen actieve kritieke alerts.</div>';
  el.querySelectorAll('.ack-corridor-btn').forEach(b => b.onclick = () => {
    const cor = s.corridors.find(c => c.id === b.dataset.cor);
    if (cor) cor.alertAcknowledged = true;
    renderAll();
  });
}

function renderEventLog(s) {
  const el = document.getElementById('event-log-list');
  el.innerHTML = s.eventLog.slice().reverse().slice(0, 30).map(e => `<div class="log-line warn"><span class="t">D${e.day}</span>${e.title} — ${e.text}</div>`).join('') || '<div class="card-sub">Nog geen events.</div>';
}

function renderPolitical(s) {
  const el = document.getElementById('political-panel');
  const pct = s.politicalCapital;
  const cls = pct > 50 ? '' : pct > 20 ? 'warn' : 'crit';
  el.innerHTML = `<div class="card"><div class="card-title">Politiek Krediet</div>
    <div class="bar-row"><div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div><span class="bar-val">${Math.round(pct)}%</span></div>
    <div class="card-sub">Onder 20% wordt u vervangen als J-4.</div></div>
    <div class="card-sub">Directives verschijnen elke 10 dagen. Volgende: dag ${s.lastDirectiveDay + 10}.</div>`;
}

// #map-tooltip is absoluut gepositioneerd t.o.v. #map-wrap (position:relative), dus de
// offset moet t.o.v. dát paneel berekend worden — niet t.o.v. de viewport — anders schuift
// de popup mee met de breedte van het linkerpaneel en kan hij buiten beeld vallen.
// Kiest bovendien de kant die binnen het paneel past, zodat hij altijd dicht bij de cursor
// én volledig zichtbaar blijft.
function positionMapTooltip(clientX, clientY) {
  const tooltip = document.getElementById('map-tooltip');
  const wrap = document.getElementById('map-wrap');
  tooltip.classList.remove('hidden'); // moet zichtbaar zijn om offsetWidth/Height te kunnen meten
  const wrapRect = wrap.getBoundingClientRect();
  const tw = tooltip.offsetWidth || 200, th = tooltip.offsetHeight || 50;
  const localX = clientX - wrapRect.left, localY = clientY - wrapRect.top;
  let x = localX + 16, y = localY + 16;
  if (x + tw > wrapRect.width - 6) x = localX - tw - 16;
  if (y + th > wrapRect.height - 6) y = localY - th - 16;
  x = clamp(x, 6, Math.max(6, wrapRect.width - tw - 6));
  y = clamp(y, 6, Math.max(6, wrapRect.height - th - 6));
  tooltip.style.left = x + 'px';
  tooltip.style.top = y + 'px';
}

function showQuoteTooltip(ev, key) {
  const el = document.getElementById('map-tooltip');
  el.innerHTML = `<span class="tooltip-cite">${QUOTES[key]}</span>`;
  positionMapTooltip(ev.clientX, ev.clientY);
  setTimeout(() => el.classList.add('hidden'), 4500);
}

/* ---------------------------------------------------------------------- */
/* 10. UI / INTERACTIE                                                     */
/* ---------------------------------------------------------------------- */
function openNodeModal(nodeId, presetTargetKey) {
  const s = GameState; const nd = s.nodes.find(n => n.id === nodeId); if (!nd) return;
  if (nd.destroyed) {
    setModal(`
      <h2>${nd.name}</h2>
      <p>☠ Permanent uitgeschakeld — deze node is verwoest en blijft de rest van het offensief onbruikbaar.</p>
      <div class="modal-actions"><button id="modal-close" class="primary">Sluiten</button></div>
    `);
    document.getElementById('modal-close').onclick = closeModal;
    return;
  }
  if (nd.underConstruction) {
    setModal(`
      <h2>${nd.name}</h2>
      <p>🚧 In aanbouw — voltooiing over ${Math.max(0, Math.round((nd.constructionCompletePhase - absPhase(s)) * CFG.PHASE_HOURS))}u.</p>
      <div class="modal-actions"><button id="modal-close" class="primary">Sluiten</button></div>
    `);
    document.getElementById('modal-close').onclick = closeModal;
    return;
  }
  if (nd.planned && !nd.active) {
    const reqs = ACTIVATION_REQ[nd.type] || [];
    const progressRows = reqs.map(r => {
      const have = r.classes.reduce((a, c) => a + (nd.delivered[c] || 0), 0);
      const pct = clamp(have / r.amt * 100, 0, 100);
      return `<div class="bar-row"><span class="bar-label" style="width:170px;">${r.label}</span><div class="bar-track"><div class="bar-fill ${pct >= 100 ? '' : 'warn'}" style="width:${pct}%"></div></div><span class="bar-val">${fmt1(have)}/${r.amt}</span></div>`;
    }).join('');
    setModal(`
      <h2>${nd.name}</h2>
      <p>📋 <strong>Gepland</strong> — nog niet operationeel. Planning ≠ bezit: pas wanneer een konvooi hier voldoende voorraad aflevert, wordt deze locatie actief.</p>
      <h3>Activatievoortgang</h3>
      ${progressRows || '<p class="card-sub">Geen drempel gedefinieerd.</p>'}
      <div class="modal-actions"><button id="modal-activate" class="primary">⚡ Activeer vanaf dichtstbijzijnde hub</button></div>
      <div class="modal-actions"><button id="modal-close">Sluiten</button></div>
    `);
    document.getElementById('modal-close').onclick = closeModal;
    document.getElementById('modal-activate').onclick = () => {
      const res = activatePlannedNode(s, nd.id);
      if (!res.ok) s.messages.push(mkMsg(res.msg, 'crit'));
      closeModal(); renderAll();
    };
    return;
  }
  const rows = Object.keys(nd.stock).map(c => `<tr><td>${CLASS_LABEL[c]}</td><td>${Math.round(nd.stock[c])} / ${Math.round(nd.capacity[c])}</td></tr>`).join('');

  const unitOptions = s.units.filter(u => u.lossesFrac < 1).map(u => `<option value="unit:${u.id}">${u.name.split('(')[0].trim()} (${u.priority})</option>`).join('');
  const nodeOptions = s.nodes.filter(n => n.id !== nd.id && !n.underConstruction && !n.destroyed).map(n => `<option value="node:${n.id}">${n.name}${n.planned && !n.active ? ' (gepland)' : ''}</option>`).join('');
  const classRows = Object.keys(nd.stock).map(c => `
    <div class="send-class-row" data-cls="${c}" style="margin-bottom:6px;padding:6px;background:var(--bg-2);border:1px solid var(--border);border-radius:4px;">
      <label style="display:flex;align-items:center;gap:6px;font-size:0.78rem;cursor:pointer;">
        <input type="checkbox" class="send-cls-check" value="${c}">
        <span style="flex:1;">${CLASS_LABEL[c]}</span>
        <span class="send-cls-pct-val" style="width:38px;text-align:right;color:var(--text-dim);">0%</span>
      </label>
      <input type="range" class="send-cls-pct" min="0" max="100" value="10" disabled style="width:100%;margin-top:4px;">
      <div class="card-sub send-cls-amt" style="font-size:0.68rem;margin:2px 0 0;">0t van capaciteit ${Math.round(nd.capacity[c])} · voorraad beschikbaar ${Math.round(nd.stock[c])}</div>
    </div>
  `).join('');

  setModal(`
    <h2>${nd.name}${nd.isHQ ? ' 🎖 (Kerncommando)' : ''}</h2>
    <p>${NODE_TYPES[nd.type].label} · Kwetsbaarheid ${Math.round(nd.vulnerability * 100)}% ${nd.underAttackUntil > s.day ? '· <strong style="color:#ff3333">ONDER AANVAL</strong>' : ''}${nd.isHQ ? ` · Integriteit ${Math.round(nd.integrity)}%` : ''}</p>
    <table><thead><tr><th>Klasse</th><th>Voorraad / Capaciteit</th></tr></thead><tbody>${rows}</tbody></table>

    <h3>Stuur voorraad</h3>
    <p style="font-size:0.8rem;">Kies bestemming, een of meer klassen en per klasse de hoeveelheid als percentage van de maximale capaciteit. Het systeem toont ETA en risico voordat je verstuurt.</p>
    <label style="font-size:0.75rem;color:var(--text-dim);">Bestemming</label>
    <select id="send-target" style="width:100%;padding:6px;background:var(--bg-2);color:var(--text-0);border:1px solid var(--border);border-radius:4px;margin-bottom:6px;">
      <optgroup label="Eenheden">${unitOptions}</optgroup>
      <optgroup label="Nodes">${nodeOptions}</optgroup>
    </select>
    <label style="font-size:0.75rem;color:var(--text-dim);">Klasse(n) &amp; hoeveelheid (% van max. capaciteit)</label>
    <div id="send-class-rows">${classRows}</div>
    <label style="font-size:0.75rem;color:var(--text-dim);">Transportmodus</label>
    <select id="send-mode" style="width:100%;padding:6px;background:var(--bg-2);color:var(--text-0);border:1px solid var(--border);border-radius:4px;margin-bottom:6px;"></select>
    <p id="send-eta-risk" class="card-sub" style="margin-top:6px;"></p>
    <div class="modal-actions">
      <button id="send-confirm" class="primary">Verstuur</button>
      <button id="pick-target-map">🗺️ Kies bestemming op kaart</button>
      ${nd.type !== 'hub' ? '<button id="node-relocate">Verplaats node</button>' : ''}
    </div>

    <h3>Corridors</h3>
    ${(() => {
      const myCors = s.corridors.filter(c => c.nodeChain.includes(nd.id));
      const list = myCors.length
        ? myCors.map(c => `<div class="bar-row"><span class="bar-label" style="width:auto;flex:1;">${c.name}${c.underConstruction ? ' 🚧' : ''}${c.fixed ? ' 🔒' : ''}</span>${c.fixed ? '' : `<button class="unlink-cor-btn" data-cor="${c.id}" style="padding:2px 8px;font-size:0.68rem;">✂️ Loskoppelen</button>`}</div>`).join('')
        : '<p class="card-sub">Nog geen corridor-verbindingen.</p>';
      return list;
    })()}
    <div class="modal-actions"><button id="node-link-corridor">🔗 Corridor koppelen vanaf hier</button></div>
    <div class="modal-actions"><button id="modal-close">Sluiten</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('node-link-corridor').onclick = () => {
    UI.corridorLinkFromId = nd.id;
    s.messages.push(mkMsg(`Klik een andere node op de kaart om een corridor aan te leggen vanaf ${nd.name}.`));
    closeModal(); renderAll();
  };
  document.querySelectorAll('.unlink-cor-btn').forEach(b => b.onclick = () => {
    removeNodeFromCorridor(s, b.dataset.cor, nd.id);
    closeModal(); renderAll();
  });
  document.getElementById('pick-target-map').onclick = () => {
    UI.pickingSupplyTargetForNodeId = nd.id;
    s.messages.push(mkMsg('Klik een eenheid of node op de kaart als bestemming.'));
    closeModal(); renderAll();
  };

  function currentTarget() {
    const val = document.getElementById('send-target').value;
    if (!val) return null;
    const [type, id] = val.split(':');
    return { targetType: type, target: type === 'unit' ? s.units.find(u => u.id === id) : s.nodes.find(n => n.id === id) };
  }
  function selectedClassAmounts() {
    return Array.from(document.querySelectorAll('.send-class-row')).filter(row => row.querySelector('.send-cls-check').checked).map(row => {
      const cls = row.dataset.cls;
      const pct = Number(row.querySelector('.send-cls-pct').value);
      const amt = clamp(nd.capacity[cls] * pct / 100, 0, nd.stock[cls] || 0);
      return { cls, pct, amt };
    });
  }
  function refreshModes() {
    const { targetType, target } = currentTarget() || {};
    const modeSel = document.getElementById('send-mode');
    if (!target) { modeSel.innerHTML = ''; return; }
    const modes = availableTransportModes(nd, target, targetType);
    modeSel.innerHTML = modes.map(m => `<option value="${m}">${TRANSPORT_MODES[m].label}</option>`).join('');
    refreshEtaRisk();
  }
  function refreshEtaRisk() {
    const { targetType, target } = currentTarget() || {};
    const mode = document.getElementById('send-mode').value;
    document.querySelectorAll('.send-class-row').forEach(row => {
      const cls = row.dataset.cls;
      const checked = row.querySelector('.send-cls-check').checked;
      const pctInput = row.querySelector('.send-cls-pct');
      pctInput.disabled = !checked;
      const pct = Number(pctInput.value);
      row.querySelector('.send-cls-pct-val').textContent = `${pct}%`;
      const amt = clamp(nd.capacity[cls] * pct / 100, 0, nd.stock[cls] || 0);
      row.querySelector('.send-cls-amt').textContent = `${fmt1(amt)}t van capaciteit ${Math.round(nd.capacity[cls])} · voorraad beschikbaar ${Math.round(nd.stock[cls])}`;
    });
    const picks = selectedClassAmounts();
    if (!target || !mode || !picks.length) {
      document.getElementById('send-eta-risk').textContent = picks.length ? '' : 'Selecteer minimaal één klasse.';
      return;
    }
    const { km, eta, risk } = transferEtaRisk(s, nd, target, mode);
    const totalAmt = picks.reduce((a, p) => a + p.amt, 0);
    let txt = `Afstand ${fmt1(km)}km · ETA ${fmt1(eta)}u · risico onderweg ${Math.round(risk * 100)}% · totaal ${fmt1(totalAmt)}t in ${picks.length} klasse${picks.length > 1 ? 's' : ''}`;
    const vp = VEHICLE_POOL[mode];
    if (vp) {
      const vehiclesNeeded = picks.reduce((a, p) => a + Math.max(1, Math.ceil(p.amt / vp.capacityTon)), 0);
      txt += ` · ${vp.label} nodig: ${vehiclesNeeded} (pool: ${s.transport[vp.key]}/${s.transport[vp.maxKey]})`;
    }
    document.getElementById('send-eta-risk').textContent = txt;
  }
  document.getElementById('send-target').oninput = refreshModes;
  document.getElementById('send-mode').oninput = refreshEtaRisk;
  document.querySelectorAll('.send-cls-check').forEach(cb => cb.onchange = refreshEtaRisk);
  document.querySelectorAll('.send-cls-pct').forEach(sl => sl.oninput = refreshEtaRisk);
  if (presetTargetKey && document.querySelector(`#send-target option[value="${presetTargetKey}"]`)) {
    document.getElementById('send-target').value = presetTargetKey;
  }
  refreshModes();

  document.getElementById('send-confirm').onclick = () => {
    const { targetType, target } = currentTarget() || {};
    const mode = document.getElementById('send-mode').value;
    const picks = selectedClassAmounts();
    if (!target || !mode || !picks.length) return;
    picks.forEach(({ cls, amt }) => {
      const res = sendSupply(s, nd.id, target.id, targetType, cls, amt, mode);
      if (!res.ok) s.messages.push(mkMsg(`${CLASS_LABEL[cls]}: ${res.msg}`, 'crit'));
    });
    closeModal(); renderAll();
  };
  const relocBtn = document.getElementById('node-relocate');
  if (relocBtn) relocBtn.onclick = () => {
    UI.relocatingNodeId = nd.id;
    const lossPct = Math.round((NODE_RELOCATE_LOSS[nd.type] || 0.2) * 100);
    s.messages.push(mkMsg(`Klik op de kaart om ${nd.name} te verplaatsen (kost ${lossPct}% voorraad als evacuatieverlies).`));
    closeModal(); renderAll();
  };
}

function openUnitModal(unitId) {
  const s = GameState; const u = s.units.find(x => x.id === unitId); if (!u) return;
  const rows = Object.keys(u.stock).map(c => `<tr><td>${CLASS_LABEL[c]}</td><td>${DAY_CLASSES.includes(c) ? fmt1(u.stock[c]) + ' dagen' : Math.round(u.stock[c]) + '%'}</td></tr>`).join('');
  const prioButtons = Object.keys(PRIORITY_LABEL).map(p => `<button class="prio-btn${u.priority === p ? ' selected' : ''}" data-p="${p}">${PRIORITY_LABEL[p]}</button>`).join('');
  const { node: nearest, km } = nearestNode(s, u, ['I', 'III']);
  const deficiency = computeDeficiencyLines(s, u);
  const deficiencyDesc = deficiency.length
    ? deficiency.map(l => `${CLASS_LABEL[l.cls]}: ${fmt1(l.amount)} nodig vanaf ${l.node.name} (${fmt1(l.km)}km)`).join('<br>')
    : 'Geen actuele tekorten.';
  setModal(`
    <h2>${u.name}</h2>
    <p>Personeel: ${u.personnel.toLocaleString('nl-NL')} · Status: ${u.status} · Moraal: ${Math.round(u.morale)}% · Verliezen: ${Math.round(u.lossesFrac * 100)}%</p>
    <table><thead><tr><th>Klasse</th><th>Voorraad</th></tr></thead><tbody>${rows}</tbody></table>
    <h3>Prioriteit (P1 = kritiek, P4 = laag)</h3>
    <div class="prio-row">${prioButtons}</div>
    <p class="card-sub">Hogere prioriteit krijgt voorrang bij automatische bevoorrading en weegt zwaarder in OLBM-adviezen.</p>
    <h3>Bevoorradingsbeheer</h3>
    <p class="card-sub">Huidige vraag: ${deficiencyDesc}</p>
    <div class="modal-actions">
      <button id="toggle-auto-orders" class="${u.autoOrders ? 'primary' : ''}">${u.autoOrders ? '🤖 AI beheert bestellingen automatisch' : '🙋 Bestellingen vereisen goedkeuring (OLBM)'}</button>
    </div>
    ${nearest ? `<div class="modal-actions"><button id="request-supply">Open handmatige bevoorrading via ${nearest.name} (${fmt1(km)}km)</button></div>` : ''}
    <div class="modal-actions"><button id="modal-close">Sluiten</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.querySelectorAll('.prio-btn').forEach(b => b.onclick = () => { setUnitPriority(s, u.id, b.dataset.p); openUnitModal(u.id); });
  document.getElementById('toggle-auto-orders').onclick = () => {
    u.autoOrders = !u.autoOrders;
    s.messages.push(mkMsg(`${u.name.split('(')[0].trim()}: bevoorrading ${u.autoOrders ? 'overgedragen aan AI (automatisch)' : 'terug naar handmatige goedkeuring'}.`));
    openUnitModal(u.id);
  };
  const reqBtn = document.getElementById('request-supply');
  if (reqBtn) reqBtn.onclick = () => { closeModal(); openNodeModal(nearest.id); };
}

const CORRIDOR_MODE_LABEL = { spoor: 'Spoorweg', weg: 'Weg', water: 'Water (pontonbrug)' };

function openCorridorModal(corridorId) {
  const s = GameState; const cor = s.corridors.find(c => c.id === corridorId); if (!cor) return;
  if (cor.underConstruction) {
    setModal(`
      <h2>${cor.name}</h2>
      <p>🚧 In aanleg (${CORRIDOR_MODE_LABEL[cor.mode] || cor.mode}) — klaar over ${Math.max(0, Math.round((cor.constructionCompletePhase - absPhase(s)) * CFG.PHASE_HOURS))}u.</p>
      <div class="modal-actions"><button id="modal-close" class="primary">Sluiten</button></div>
    `);
    document.getElementById('modal-close').onclick = closeModal;
    return;
  }
  const chainNames = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean).map(n => n.name).join(' → ');
  const bridgeDown = cor.bridgeDownUntil && cor.bridgeDownUntil > s.day;
  const escorted = cor.escortUntil && cor.escortUntil > absPhase(s);
  setModal(`
    <h2>${cor.name}</h2>
    <p>Status: <strong>${cor.frontCut ? 'afgesneden (vijandelijk gebied)' : cor.status}</strong> · Modus: ${CORRIDOR_MODE_LABEL[cor.mode] || cor.mode}${cor.fixed ? ' 🔒 vaste infrastructuur' : ''} · Kwetsbaarheid: ${Math.round(cor.vulnerability * 100)}%${escorted ? ' · 🛡 escorte actief' : ''}${bridgeDown ? ` · brug gesaboteerd tot dag ${cor.bridgeDownUntil}` : ''}</p>
    ${cor.frontCut ? '<p class="card-sub">🚧 Deze route loopt nog door niet-gezuiverd gebied — er is vijandelijke aanwezigheid bij een node in de keten die nog niet door eigen troepen is bezet. Rukt uw mobiele troepen op tot voorbij dat punt om de route te openen.</p>' : ''}
    <p class="card-sub">Keten: ${chainNames}</p>
    <h3>Acties</h3>
    <p style="font-size:0.8rem;">Een escorte verlaagt de kwetsbaarheid direct, maar bindt een pantser/artillerie-eenheid 24u (die kan dan niet oprukken). Herrouteren verdeelt de last over een naburige corridor.</p>
    <div class="modal-actions">
      <button id="cor-escort" class="primary">Wijs escorte toe</button>
      <button id="cor-reroute">Herrouteer via secundaire corridor</button>
    </div>
    ${cor.fixed ? '' : '<div class="modal-actions"><button id="cor-delete" class="danger">🗑 Corridor opheffen</button></div>'}
    <div class="modal-actions"><button id="modal-close">Sluiten</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('cor-escort').onclick = () => { const r = assignEscort(s, cor.id); if (!r.ok) s.messages.push(mkMsg(r.msg, 'crit')); closeModal(); renderAll(); };
  document.getElementById('cor-reroute').onclick = () => { const r = rerouteCorridor(s, cor.id); if (!r.ok) s.messages.push(mkMsg(r.msg, 'crit')); closeModal(); renderAll(); };
  const delBtn = document.getElementById('cor-delete');
  if (delBtn) delBtn.onclick = () => { const r = deleteCorridor(s, cor.id); if (!r.ok) s.messages.push(mkMsg(r.msg, 'crit')); closeModal(); renderAll(); };
}

function openBuildNodeChooser() {
  const options = Object.keys(NODE_BUILD_COST).map(type => {
    const t = NODE_TYPES[type];
    const cost = Object.entries(NODE_BUILD_COST[type]).map(([c, v]) => `${v} ${c}`).join(' + ');
    const hours = NODE_BUILD_PHASES[type] * CFG.PHASE_HOURS;
    return `<button class="opt-btn build-choice" data-type="${type}" style="width:100%;margin-bottom:8px;"><strong>${t.label}</strong>Kost: ${cost} (van dichtstbijzijnde node met genoeg voorraad) · Bouwtijd: ${hours}u</button>`;
  }).join('');
  setModal(`
    <h2>Nieuwe node bouwen</h2>
    <p>Kies een type, klik daarna op de kaart om de locatie te bepalen.</p>
    ${options}
    <div class="modal-actions"><button id="modal-close">Annuleren</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.querySelectorAll('.build-choice').forEach(b => b.onclick = () => {
    UI.buildingNodeType = b.dataset.type;
    GameState.messages.push(mkMsg(`Klik op de kaart om de nieuwe ${NODE_TYPES[b.dataset.type].label} te plaatsen.`));
    closeModal();
  });
}

function openPlanningNodeChooser() {
  const options = Object.keys(ACTIVATION_REQ).map(type => {
    const t = NODE_TYPES[type];
    const reqs = ACTIVATION_REQ[type].map(r => `${r.amt} ${r.classes.join('/')}`).join(' + ');
    return `<button class="opt-btn plan-choice" data-type="${type}" style="width:100%;margin-bottom:8px;"><strong>${t.label}</strong>Activatiedrempel later: ${reqs}</button>`;
  }).join('');
  setModal(`
    <h2>Locatie plannen</h2>
    <p>Kies een type. De locatie wordt gemarkeerd als "gepland" — geen voorraad, geen waarde totdat je tijdens de operatie een konvooi stuurt.</p>
    ${options}
    <div class="modal-actions"><button id="modal-close">Annuleren</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.querySelectorAll('.plan-choice').forEach(b => b.onclick = () => {
    UI.placingPlannedType = b.dataset.type;
    GameState.messages.push(mkMsg(`Klik op de kaart om de geplande ${NODE_TYPES[b.dataset.type].label} te plaatsen.`));
    closeModal();
  });
}

function openRemovePlannedNodeModal(nodeId) {
  const s = GameState; const nd = s.nodes.find(n => n.id === nodeId); if (!nd) return;
  setModal(`
    <h2>${nd.name}</h2>
    <p>${NODE_TYPES[nd.type].label} — geplande locatie. Verwijderen tijdens de planningsfase kost niets.</p>
    <div class="modal-actions">
      <button id="plan-remove" class="danger">Verwijderen</button>
      <button id="modal-close">Sluiten</button>
    </div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('plan-remove').onclick = () => {
    s.nodes = s.nodes.filter(n => n.id !== nodeId);
    s.messages.push(mkMsg(`Geplande locatie verwijderd: ${nd.name}.`));
    closeModal(); renderAll();
  };
}

function finishPlanning() {
  const s = GameState; if (!s || s.stage !== 'planning') return;
  s.corridors = [];
  genCorridors(s);
  s.stage = 'operation';
  s._phaseDecideStart = Date.now();
  UI.paused = false;
  s.messages.push(mkMsg('Planningsfase afgerond. Operatie gestart — Dag 1.', 'good'));
  renderAll();
}

function openAdjustModal(advice) {
  UI.paused = true;
  setModal(`
    <h2>Advies aanpassen</h2>
    <p>${advice.title}</p>
    <p>${advice.body}</p>
    <p>Pas de hoeveelheid aan als percentage van het voorgestelde advies:</p>
    <input id="adjust-range" type="range" min="25" max="150" value="100" style="width:100%;">
    <p><span id="adjust-val">100</span>%</p>
    <div class="modal-actions">
      <button id="adjust-confirm" class="primary">Uitvoeren</button>
      <button id="adjust-cancel">Annuleren</button>
    </div>
  `);
  document.getElementById('adjust-range').oninput = (e) => { document.getElementById('adjust-val').textContent = e.target.value; };
  document.getElementById('adjust-confirm').onclick = () => {
    const factor = document.getElementById('adjust-range').value / 100;
    advice.action(factor);
    GameState.messages.push(mkMsg(`OLBM-advies aangepast uitgevoerd (${Math.round(factor * 100)}%): ${advice.title}.`, 'good'));
    closeModal(); UI.paused = false; renderAll();
  };
  document.getElementById('adjust-cancel').onclick = () => { closeModal(); UI.paused = false; };
}

function showDirectiveModal(dir) {
  setModal(`
    <h2>STRATEGISCH DIRECTIVE — Hoger Commando</h2>
    <p class="quote">${dir.text}</p>
    <p>${dir.riskNote}</p>
    <div class="modal-actions">
      <button id="dir-accept" class="primary">Accepteren</button>
      <button id="dir-decline" class="danger">Weigeren</button>
    </div>
  `);
  document.getElementById('dir-accept').onclick = () => { dir.onAccept(GameState); GameState.messages.push(mkMsg(`Directive geaccepteerd: ${dir.title}.`, 'good')); closeModal(); UI.paused = false; renderAll(); };
  document.getElementById('dir-decline').onclick = () => { dir.onDecline(GameState); GameState.messages.push(mkMsg(`Directive geweigerd: ${dir.title}.`, 'warn')); closeModal(); UI.paused = false; renderAll(); };
}

function setModal(html) { document.getElementById('modal-content').innerHTML = html; document.getElementById('modal-overlay').classList.remove('hidden'); }
function closeModal() { document.getElementById('modal-overlay').classList.add('hidden'); }

function wireTabs() {
  document.querySelectorAll('.panel-tabs').forEach(tabs => {
    tabs.querySelectorAll('.tab-btn').forEach(btn => {
      btn.onclick = () => {
        tabs.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const panel = tabs.closest('.panel');
        panel.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        panel.querySelector('#tab-' + btn.dataset.tab).classList.add('active');
      };
    });
  });
}

function wireSpeedControl() {
  document.querySelectorAll('.speed-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const sp = Number(btn.dataset.speed);
      UI.speed = sp; UI.paused = sp === 0;
    };
  });
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function hitTestMap(s, mx, my) {
  for (const nd of s.nodes) { const { px, py } = mapToPx(s, nd.x, nd.y); if (Math.hypot(px - mx, py - my) < 8) return { type: 'node', obj: nd }; }
  for (const u of s.units) { if (u.lossesFrac >= 1) continue; const { px, py } = mapToPx(s, u.x, u.y); if (Math.hypot(px - mx, py - my) < 7) return { type: 'unit', obj: u }; }
  for (const cor of s.corridors) {
    const chain = cor.nodeChain.map(id => s.nodes.find(n => n.id === id)).filter(Boolean);
    for (let i = 0; i < chain.length - 1; i++) {
      const a = mapToPx(s, chain[i].x, chain[i].y), b = mapToPx(s, chain[i + 1].x, chain[i + 1].y);
      if (distToSegment(mx, my, a.px, a.py, b.px, b.py) < 5) return { type: 'corridor', obj: cor };
    }
  }
  return null;
}

function pxToGrid(s, mx, my) {
  const canvas = document.getElementById('map-canvas');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cellW = (w - MAP_PAD.l - MAP_PAD.r) / s.gridW, cellH = (h - MAP_PAD.t - MAP_PAD.b) / s.gridH;
  return { gx: clamp((mx - MAP_PAD.l) / cellW, 0, s.gridW - 1), gy: clamp((my - MAP_PAD.t) / cellH, 0, s.gridH - 1) };
}

/* ---- Rechtsklik-contextmenu op een node: corridor koppelen/loskoppelen ---- */
function removeContextMenu() {
  const el = document.getElementById('ctx-menu'); if (el) el.remove();
  document.removeEventListener('click', removeContextMenuOnce, { capture: true });
}
function removeContextMenuOnce() { removeContextMenu(); }

function showNodeContextMenu(ev, nodeId) {
  removeContextMenu();
  const s = GameState; const nd = s.nodes.find(n => n.id === nodeId); if (!nd) return;
  let html = `<div class="ctx-title">${nd.name}</div>`;
  if (nodeUsable(nd)) html += `<button data-act="link">🔗 Corridor koppelen vanaf hier</button>`;
  const myCors = s.corridors.filter(c => c.nodeChain.includes(nodeId));
  myCors.forEach(c => { html += `<button data-act="unlink" data-cor="${c.id}">✂️ Loskoppelen van ${c.name}</button>`; });
  if (!nodeUsable(nd) && !myCors.length) html += `<div class="ctx-empty">Geen acties beschikbaar</div>`;
  const menu = document.createElement('div');
  menu.id = 'ctx-menu'; menu.className = 'ctx-menu';
  menu.innerHTML = html;
  document.body.appendChild(menu);
  const wrapRect = document.getElementById('map-wrap').getBoundingClientRect();
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left = ev.clientX, top = ev.clientY;
  if (left + mw > wrapRect.right - 6) left = ev.clientX - mw;
  if (top + mh > wrapRect.bottom - 6) top = ev.clientY - mh;
  menu.style.left = left + 'px'; menu.style.top = top + 'px';
  menu.querySelector('[data-act="link"]')?.addEventListener('click', () => {
    UI.corridorLinkFromId = nodeId;
    s.messages.push(mkMsg(`Klik een andere node op de kaart om een corridor aan te leggen vanaf ${nd.name}.`));
    removeContextMenu(); renderAll();
  });
  menu.querySelectorAll('[data-act="unlink"]').forEach(b => b.addEventListener('click', () => {
    removeNodeFromCorridor(s, b.dataset.cor, nodeId);
    removeContextMenu(); renderAll();
  }));
  setTimeout(() => document.addEventListener('click', removeContextMenuOnce, { capture: true }), 0);
}

function wireCanvasInteraction() {
  const canvas = document.getElementById('map-canvas');
  const tooltip = document.getElementById('map-tooltip');
  canvas.addEventListener('contextmenu', (ev) => {
    ev.preventDefault();
    const s = GameState; if (!s || s.stage !== 'operation') return;
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
    const hit = hitTestMap(s, mx, my);
    if (hit && hit.type === 'node') showNodeContextMenu(ev, hit.obj.id);
  });
  canvas.addEventListener('mousemove', (ev) => {
    const s = GameState; if (!s) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;
    const hit = hitTestMap(s, mx, my);
    UI.hoveredNodeId = (hit && hit.type === 'node') ? hit.obj.id : null;
    UI.hoveredUnitId = (hit && hit.type === 'unit') ? hit.obj.id : null;
    if (UI.relocatingNodeId || UI.buildingNodeType || UI.placingPlannedType) {
      canvas.style.cursor = 'crosshair';
      const { gx, gy } = pxToGrid(s, mx, my);
      const terrain = terrainAt(s, gx, gy);
      const river = terrain === 'rivier';
      const estVuln = terrainVulnerability(s, gx, gy);
      const hubDist = nearestNode(s, { x: gx, y: gy }, null);
      let html = `<strong>${TERRAIN[terrain].label}</strong>`;
      html += river ? `<br><span style="color:#ff3333;">⛔ Niet geldig — kies een oeverpunt.</span>` :
        `<br>Geschatte kwetsbaarheid: ~${Math.round(estVuln * 100)}%<br>Dichtstbijzijnde node: ${hubDist.node ? `${hubDist.node.name} (${fmt1(hubDist.km)}km)` : '—'}`;
      tooltip.innerHTML = html;
      positionMapTooltip(ev.clientX, ev.clientY);
      return;
    }
    if (UI.corridorLinkFromId || UI.pickingSupplyTargetForNodeId) canvas.style.cursor = 'crosshair';
    if (hit) {
      if (hit.type === 'node') {
        let html = `<strong>${hit.obj.name}</strong><br>${NODE_TYPES[hit.obj.type].label}${hit.obj.destroyed ? ' · ☠ verwoest' : hit.obj.planned && !hit.obj.active ? ' · 📋 gepland' : hit.obj.underConstruction ? ' · 🚧 in aanbouw' : ''}`;
        if (nodeUsable(hit.obj)) {
          const served = nodeServedUnits(s, hit.obj);
          if (served.length) {
            const names = served.slice(0, 5).map(x => `${x.unit.name.split('(')[0].trim()}${x.inTransit ? ' 🚚' : ''}`);
            html += `<br><em>Bevoorraadt:</em><br>${names.join('<br>')}${served.length > 5 ? `<br>+${served.length - 5} meer` : ''}`;
          } else html += `<br><em>Bevoorraadt momenteel geen eenheden.</em>`;
        }
        tooltip.innerHTML = html;
      }
      else if (hit.type === 'unit') {
        const remainingKm = dist(hit.obj, hit.obj.destination);
        const etaDays = fmt1(remainingKm / Math.max(5, UNIT_TYPES[hit.obj.type].speedKmDag));
        tooltip.innerHTML = `<strong>${hit.obj.name}</strong><br>Status: ${hit.obj.status} · Moraal: ${Math.round(hit.obj.morale)}% · Prio: ${hit.obj.priority}<br><em>Objectief:</em> ${remainingKm >= 1 ? `${fmt1(remainingKm)}km resterend, ETA ±${etaDays}d` : 'bereikt'}`;
      }
      else tooltip.innerHTML = `<strong>${hit.obj.name}</strong><br>Status: ${hit.obj.status} · Kwetsbaarheid ${Math.round(hit.obj.vulnerability * 100)}%`;
      positionMapTooltip(ev.clientX, ev.clientY);
      canvas.style.cursor = 'pointer';
    } else { tooltip.classList.add('hidden'); canvas.style.cursor = 'crosshair'; }
  });
  canvas.addEventListener('click', (ev) => {
    const s = GameState; if (!s) return;
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left, my = ev.clientY - rect.top;

    if (UI.corridorLinkFromId) {
      const fromId = UI.corridorLinkFromId;
      UI.corridorLinkFromId = null;
      const hit = hitTestMap(s, mx, my);
      if (hit && hit.type === 'node') {
        const res = completeCorridorLink(s, fromId, hit.obj.id);
        if (!res.ok) s.messages.push(mkMsg(res.msg, 'crit'));
      } else {
        s.messages.push(mkMsg('Corridor-aanleg geannuleerd.'));
      }
      renderAll();
      return;
    }
    if (UI.pickingSupplyTargetForNodeId) {
      const sourceId = UI.pickingSupplyTargetForNodeId;
      UI.pickingSupplyTargetForNodeId = null;
      const hit = hitTestMap(s, mx, my);
      if (hit && (hit.type === 'node' || hit.type === 'unit') && hit.obj.id !== sourceId) {
        openNodeModal(sourceId, (hit.type === 'node' ? 'node:' : 'unit:') + hit.obj.id);
      } else {
        s.messages.push(mkMsg('Bestemmingskeuze geannuleerd.'));
        openNodeModal(sourceId);
      }
      return;
    }

    if (s.stage === 'planning') {
      if (UI.placingPlannedType) {
        const { gx, gy } = pxToGrid(s, mx, my);
        if (isRiverTile(s, gx, gy)) { s.messages.push(mkMsg('Kan geen node op een rivier plaatsen — kies een oeverpunt.', 'crit')); return; }
        const nd = mkPlannedNode(s, UI.placingPlannedType, gx, gy, s.nodes.length + 1);
        s.messages.push(mkMsg(`Locatie gepland: ${nd.name}.`));
        UI.placingPlannedType = null;
        renderAll();
        return;
      }
      const hit = hitTestMap(s, mx, my);
      if (hit && hit.type === 'node') {
        if (hit.obj.type === 'hub') { openNodeModal(hit.obj.id); return; }
        openRemovePlannedNodeModal(hit.obj.id);
      } else {
        openPlanningNodeChooser();
      }
      return;
    }

    if (UI.placingPlannedType) {
      const { gx, gy } = pxToGrid(s, mx, my);
      if (isRiverTile(s, gx, gy)) { s.messages.push(mkMsg('Kan geen node op een rivier plaatsen — kies een oeverpunt.', 'crit')); return; }
      const nd = mkPlannedNode(s, UI.placingPlannedType, gx, gy, s.nodes.length + 1);
      s.messages.push(mkMsg(`Locatie gepland: ${nd.name}. Stuur er tijdens de operatie voorraad heen om te activeren.`));
      UI.placingPlannedType = null;
      renderAll();
      return;
    }
    if (UI.relocatingNodeId) {
      const { gx, gy } = pxToGrid(s, mx, my);
      relocateNode(s, UI.relocatingNodeId, gx, gy);
      UI.relocatingNodeId = null;
      renderAll();
      return;
    }
    if (UI.buildingNodeType) {
      const { gx, gy } = pxToGrid(s, mx, my);
      const res = buildNewNodeAt(s, UI.buildingNodeType, gx, gy);
      if (!res.ok) GameState.messages.push(mkMsg(res.msg, 'crit'));
      UI.buildingNodeType = null;
      renderAll();
      return;
    }

    const hit = hitTestMap(s, mx, my);
    if (!hit) return;
    if (hit.type === 'node') { UI.selectedNodeId = hit.obj.id; openNodeModal(hit.obj.id); }
    else if (hit.type === 'unit') { UI.selectedUnitId = hit.obj.id; openUnitModal(hit.obj.id); }
    else if (hit.type === 'corridor') { UI.selectedCorridorId = hit.obj.id; openCorridorModal(hit.obj.id); }
  });
}

/* ---------------------------------------------------------------------- */
/* 11. DEBRIEFING                                                          */
/* ---------------------------------------------------------------------- */
function computeDebrief(s) {
  const daysUsed = s.day;
  const transportLossPct = s.stats.transportTotalTon > 0 ? 100 * s.stats.transportLossesTon / s.stats.transportTotalTon : 0;
  const totalLossesFrac = s.units.reduce((a, u) => a + u.lossesFrac * u.personnel, 0) / s.totalPersonnelStart;
  const efficiency = s.stats.enemyEliminated > 0 ? (s.stats.transportTotalTon / s.stats.enemyEliminated) : s.stats.transportTotalTon;
  const totalDebt = s.decisionDebt.accepted + s.decisionDebt.adjusted + s.decisionDebt.ignored;
  const debtAccuracy = s.decisionDebt.ignored > 0 ? 100 * (1 - s.decisionDebt.ignoredBad / s.decisionDebt.ignored) : 100;
  const avgDecideMs = s.stats.decideDurations.length ? s.stats.decideDurations.reduce((a, b) => a + b, 0) / s.stats.decideDurations.length : 0;
  return { daysUsed, transportLossPct, totalLossesFrac, efficiency, totalDebt, debtAccuracy, avgDecideMs };
}

function showDebrief() {
  const s = GameState;
  const d = computeDebrief(s);
  const verdict = s.gameOver.result === 'WIN' ? 'MISSIE VOLBRACHT' : 'MISSIE NIET VOLBRACHT';
  setModal(`
    <h2>${verdict} — POST-OPERATIE DEBRIEFING</h2>
    <p>${s.gameOver.reason}</p>
    <h3>Kernstatistieken</h3>
    <table>
      <tr><td>Operationele duur</td><td class="stat-big">${d.daysUsed}</td><td>dagen</td></tr>
      <tr><td>Transportverlies</td><td>${fmt1(d.transportLossPct)}%</td><td>van totaal getransporteerd volume</td></tr>
      <tr><td>Personeelsverlies</td><td>${fmt1(d.totalLossesFrac * 100)}%</td><td>van startsterkte</td></tr>
      <tr><td>Logistieke efficiëntie</td><td>${fmt1(d.efficiency)}</td><td>ton per uitgeschakelde tegenstanderseenheid</td></tr>
    </table>
    <h3>Decision Debt Analyse</h3>
    <p>Adviezen geaccepteerd: ${s.decisionDebt.accepted} · aangepast: ${s.decisionDebt.adjusted} · genegeerd: ${s.decisionDebt.ignored}.
    Van de genegeerde adviezen pakte ${s.decisionDebt.ignoredBad} slecht uit (nauwkeurigheid AI-advies bij negeren: ${fmt1(d.debtAccuracy)}%).</p>
    <p class="quote">${QUOTES.decisionDebt}</p>
    <h3>OODA-loop Compressie</h3>
    <p>Gemiddelde besluitvormingstijd per fase: ${fmt1(d.avgDecideMs / 1000)}s reële tijd. Snelheid is geen doel op zich — accuratesse in "orient" telt zwaarder dan tempo in "act".</p>
    <h3>Historische Vergelijking</h3>
    <p>Uw opmars naar Objectief OMEGA ${s.gameOver.result === 'WIN' ? `duurde ${d.daysUsed} dagen met ${fmt1(d.transportLossPct)}% transportverlies` : 'werd niet voltooid'}.<br>
    Ter vergelijking — Duitse opmars naar Smolensk (1941): 60 dagen, ~18% verlies.<br>
    Amerikaanse opmars naar Bagdad (2003): 21 dagen, ~5% verlies (met totale luchtsuperioriteit).</p>
    <div class="modal-actions">
      <button id="debrief-restart" class="primary">Nieuw spel</button>
      <button id="debrief-menu">Terug naar menu</button>
    </div>
  `);
  document.getElementById('debrief-restart').onclick = () => { closeModal(); startGame(s.scenarioId, s.difficultyId, null); };
  document.getElementById('debrief-menu').onclick = () => { closeModal(); goToMenu(); };
}

/* ---------------------------------------------------------------------- */
/* 12. SAVE / LOAD                                                         */
/* ---------------------------------------------------------------------- */
const SAVE_KEY = 'theatercommand_save_v1';
function saveGame() {
  if (!GameState) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(GameState)); GameState.messages.push(mkMsg('Spel opgeslagen.', 'good')); renderAll(); }
  catch (e) { GameState.messages.push(mkMsg('Opslaan mislukt: ' + e.message, 'crit')); renderAll(); }
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (e) { return false; } }
function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    GameState = JSON.parse(raw);
    goToGameScreen();
    return true;
  } catch (e) { return false; }
}

/* ---------------------------------------------------------------------- */
/* 13. BOOT / MENU / UITLEG / DEMO                                         */
/* ---------------------------------------------------------------------- */
function showRulesModal() {
  setModal(`
    <h2>Spelregels — TheaterCommand</h2>
    <p>Je bent Operationeel Logistiek Commandant (J-4) van ~500.000 personeelsleden die 400km moeten overbruggen naar Objectief OMEGA binnen 90 dagen. Je wint niet door zelf te schieten — je wint door de logistieke pijplijn overeind te houden terwijl alles erop uit is om die te breken.</p>
    <h3>Fase 0 — Planning ≠ bezit</h3>
    <p>Vóór dag 1 zijn alleen de 3-5 strategische hubs gevuld (via spoor uit het thuisland — de "ijzeren berg"). Alle andere nodes zijn slechts <strong>geplande locaties</strong>: gestippeld op de kaart, zonder voorraad, zonder logistieke waarde. In de planningsfase markeer je zelf extra locaties (klik een lege tegel) of verwijder je voorgestelde locaties (klik erop). Klik "START OPERATIE" om te beginnen. Een geplande node wordt pas <strong>actief</strong> wanneer jij tijdens de operatie genoeg van de juiste klassen (per type verschillend, bv. Class IV + I/III/V voor een distributiepunt) per konvooi hebt afgeleverd — planning is geen bezit.</p>
    <h3>Tijd &amp; de OODA-loop</h3>
    <p>1 speldag = 1 minuut reële tijd bij 1× snelheid (instelbaar tot 10×, of pauze). Elke dag heeft 6 fases van 4u. Elke fase doorloopt: <strong>Observe</strong> (sensoren onthullen info) → <strong>Orient</strong> (OLBM genereert advies) → <strong>Decide</strong> (jouw beslistijd — de aftellende klok rechtsboven) → <strong>Act</strong> (het systeem voert alles uit en toont het resultaat).</p>
    <h3>Vraag-gestuurde bevoorrading</h3>
    <p>Eenheden bevoorraden zichzelf niet stilzwijgend meer. Zodra een klasse onder de norm zakt, genereert de eenheid een <strong>bestelling</strong> — vaak meerdere klassen tegelijk — die automatisch wordt gericht op de dichtstbijzijnde node die kan leveren. Standaard verschijnt die bestelling als een 📦 BEVOORRADINGSAANVRAAG in het OLBM-paneel: jij accepteert, past aan (percentage) of negeert. Zet in het eenheidsvenster "🤖 AI beheert bestellingen automatisch" aan om dat per eenheid te delegeren — dan wordt er direct verzonden zodra er een tekort ontstaat, zonder tussenkomst.</p>
    <h3>Zes soorten besluiten</h3>
    <p><strong>A. Voorraden verplaatsen</strong> — klik een node op de kaart, vink één of meer klassen aan en kies per klasse de hoeveelheid als percentage van de maximale capaciteit, en kies een transportmodus. Voor de bestemming kun je uit een lijst kiezen óf op "🗺️ Kies bestemming op kaart" klikken en de bestemming direct aanwijzen (geldige doelen lichten geel op). ETA en onderweg-risico worden live getoond voordat je verstuurt; elke aangevinkte klasse wordt als apart konvooi verstuurd. Dit is ook hoe je een geplande node activeert. Hover over een node om te zien welke eenheden hij momenteel bevoorraadt.</p>
    <p><strong>B. Depots bouwen of verplaatsen</strong> — twee routes, ook tijdens de operatie: "📍 Locatie plannen" (gratis, activeer later via een konvooi — net als in de planningsfase) of "🏗 Nieuwe node bouwen" (directe kost + gegarandeerde bouwtijd, voor een spoedlocatie). Terrein telt mee: bos/heuvel geven dekking (lagere kwetsbaarheid), open veld is blootgesteld, en op een rivier kun je niet bouwen. Tijdens het plaatsen zie je een live preview (terrein, geschatte kwetsbaarheid, afstand tot dichtstbijzijnde node). Elke geactiveerde node (behalve de vaste spoorweghubs) kan verplaatst worden mét resterende voorraad — evacuatieverlies hangt af van het type (mobiele micro-depots verplaatsen het makkelijkst).</p>
    <p><strong>C. Prioriteiten stellen</strong> — klik een eenheid en zet P1 (kritiek) t/m P4 (laag). Hogere prioriteit krijgt voorrang bij schaarse transportcapaciteit en weegt zwaarder in AI-adviezen. Hover over een eenheid om zijn objectief (bestemming, resterende afstand, ETA) te zien.</p>
    <p><strong>D. Corridors aanleggen, beveiligen of herrouteren</strong> — <strong>rechtsklik</strong> een node voor een contextmenu: "Corridor koppelen vanaf hier" (klik daarna een tweede node om te verbinden — modus weg/water wordt automatisch bepaald) of "Loskoppelen" van een bestaande corridor. Zelfde acties staan ook als knoppen in het node-venster. Het <strong>spoorwegnetwerk</strong> (🔒) ligt vooraf getekend vast tussen alle strategische hubs en distributiepunten — spelers kunnen het niet uitbreiden of ontmantelen, enkel escorteren of (passief) zien afgesneden raken. Een handmatig aangelegde weg/water-corridor kost tijd en materiaal (net als het bouwen van een node); de gratis basisverbinding die een nieuwe node automatisch krijgt bij activatie is puur minimale bereikbaarheid. Linkerklik op een corridorlijn: wijs een escorte toe, herrouteer, of hef de corridor op (niet mogelijk voor vaste spoorlijnen).</p>
    <p><strong>E. AI-advies beoordelen</strong> — het OLBM-paneel rechts geeft elke fase adviezen, inclusief bevoorradingsaanvragen. Hover over een adviescard om de betrokken eenheid/node te laten oplichten op de kaart. Per advies: <strong>Accept</strong> (exact uitvoeren), <strong>Adjust</strong> (percentage aanpassen), of <strong>Ignore</strong>. Genegeerde adviezen tellen mee in je Decision Debt, geëvalueerd in de einddebriefing.</p>
    <p><strong>F. Strategische directives</strong> — elke 10 dagen een keuze van hoger commando. Accepteren geeft politiek krediet maar verhoogt logistiek risico; weigeren is veiliger maar kost krediet. Onder 20% krediet word je vervangen als J-4.</p>
    <h3>Transportcapaciteit</h3>
    <p>Vrachtwagens, helikopters en treinstellen putten elk uit hun eigen gedeelde, eindige pool (Transport-tab). Vrachtwagen ~20 ton/wagen, helikopter ~2 ton, treinstel ~400 ton — elk groeit geleidelijk via productie in het thuisland (vrachtwagens het snelst, treinstellen het traagst). Vijandelijke aanvallen op corridors, nodes of konvooien-in-transit schakelen voertuigen permanent uit — de pool krimpt dan blijvend. Zonder beschikbare voertuigen in een modus wordt een verzending in die modus geweigerd (probeer een andere modus of wacht op capaciteit). Strategische hubs krijgen bovendien een vaste dagelijkse aanvoer vanuit het thuisland (+1,1% van de capaciteit per klasse, los van het corridornetwerk) — ze raken dus nooit permanent leeg.</p>
    <h3>Spoorwegnetwerk, frontlijn en bruggen</h3>
    <p>Het spoorwegnetwerk ligt vanaf dag 1 vast getekend en verandert niet van vorm. Een corridor-segment kan wel <strong>tijdelijk afgesneden</strong> raken: door sabotage van een brug (7 dagen onbruikbaar, zie kaartmarkering 🌉→✕) of doordat een node in de keten nog niet door eigen troepen is "gezuiverd" terwijl er vijandelijke eenheden in de buurt zitten (grijze gestippelde lijn met 🚧 op de kaart). Zodra je troepen een gebied binnentrekken, telt het blijvend als gezuiverd. Bruggen zijn altijd zichtbaar op de kaart (geografisch kenmerk, geen inlichting) en laten eenheden vlakbij een rivier bijna op normale snelheid oversteken. Zonder werkende brug kan een eenheid zelfstandig oversteken door Class IX (pioniersmateriaal) te spenderen — trager dan via een brug, en zonder Class IX vrijwel tot stilstand.</p>
    <h3>Degradatie zonder bevoorrading</h3>
    <p>&gt;24u zonder Class I (rantsoenen): moraal daalt, desertierisico. &gt;24u zonder Class III (brandstof): voertuigen en drones staan stil. &gt;12u zonder Class V (munitie) in contact: eenheid moet terugvallen. &gt;6u zonder Class VIII (medisch) met gewonden: verliezen lopen op. Elke vijandelijke actie (op een corridor, node of eenheid) wordt minstens 1 speldag op de kaart gemarkeerd; een eigen eenheid die volledig is uitgeschakeld, een gedetecteerde vijandelijke eenheid die wordt vernietigd, of een node die is verwoest, blijft daarna <strong>permanent</strong> gemarkeerd op de kaart — dat verlies is definitief voor de rest van het offensief. Een onderbroken corridor knippert op de kaart totdat je hem bevestigt in de Alerts-tab (hij blijft daarna rood zolang hij écht kapot is, maar knippert niet meer).</p>
    <h3>Win- en verliesvoorwaarden</h3>
    <p><strong>Winnen:</strong> Objectief OMEGA bereikt binnen 90 dagen, mét &lt;30% logistiek transportverlies, &lt;50% personeelsverlies, en politiek krediet &gt;20%.<br>
    <strong>Verliezen:</strong> 90 dagen verstreken zonder OMEGA · &gt;50% personeelsverlies · politiek krediet ≤20% (vervangen als J-4) · kerncommando (HQ) vernietigd · OMEGA bereikt maar met te hoog transportverlies (Pyrrusoverwinning).</p>
    <p class="quote">${QUOTES.classIII}</p>
    <div class="modal-actions"><button id="modal-close" class="primary">Begrepen</button></div>
  `);
  document.getElementById('modal-close').onclick = closeModal;
}

function legendRow(swatchHtml, title, desc) {
  return `<div class="legend-row"><div class="legend-swatch-wrap">${swatchHtml}</div><div class="legend-text"><strong>${title}</strong><span>${desc}</span></div></div>`;
}

function showLegendModal() {
  let html = `<h2>Legenda — Beeldelementen</h2><p class="card-sub">Alles wat je op de kaart en in de panelen ziet, op een rij.</p>`;

  html += `<div class="legend-section-title">Terrein &amp; zicht</div><div class="legend-grid">`;
  Object.values(TERRAIN).forEach(t => { html += legendRow(`<div class="legend-swatch" style="background:${t.color}"></div>`, t.label, `Snelheidsmodifier voor eenheden: ${Math.round(t.speedMod * 100)}%.`); });
  html += legendRow(`<div class="legend-swatch" style="background:#161712;opacity:.7"></div>`, 'Grijze waas (fog of war)', 'Onverkend gebied — wordt onthuld door sensoren van je eenheden (drones zien het verst).');
  html += `</div>`;

  html += `<div class="legend-section-title">Nodes (logistieke knooppunten)</div><div class="legend-grid">`;
  Object.values(NODE_TYPES).forEach(t => { html += legendRow(`<div class="legend-swatch round" style="background:${t.color};width:${Math.max(10, t.radius * 1.6)}px;height:${Math.max(10, t.radius * 1.6)}px;"></div>`, t.label, `Voert klassen: ${t.classes.join(', ')}.`); });
  html += legendRow(`<div class="legend-swatch round" style="background:#4caf50"></div>`, 'Vulkleur groen / oranje / rood', 'Gemiddelde voorraad t.o.v. capaciteit: &gt;40% groen, 15–40% oranje, &lt;15% rood.');
  html += legendRow(`<div class="legend-swatch round" style="border:2px dashed #6fa8dc;background:transparent"></div>`, '📋 Gepland (gestippeld, leeg)', 'Vooraf gemarkeerde locatie zonder voorraad. Amber boogje = activatievoortgang; volledig gevuld = bijna operationeel. Stuur voorraad vanaf een actieve node om te activeren.');
  html += legendRow(`<div class="legend-swatch round" style="border:2px dashed #ffbf00;background:transparent"></div>`, '🚧 In aanbouw', 'Speler-geïmproviseerde node, nog niet operationeel (tijdgebonden, kost is al betaald).');
  html += legendRow(`<div class="legend-swatch" style="position:relative;width:16px;height:16px;">✕</div>`, '☠ Verwoest (rood kruis)', 'Permanent uitgeschakeld — blijft de rest van het offensief onbruikbaar, geen herstel mogelijk.');
  html += legendRow(`<div class="legend-swatch round" style="border:2px solid #ff3333;background:transparent"></div>`, 'Knipperende rode ring', 'Node staat onder vijandelijke aanval.');
  html += legendRow(`<div class="legend-swatch round" style="border:2px solid #ffbf00;background:transparent"></div>`, 'HQ-ring + label', 'Kerncommando — valt dit weg, dan is de operatie direct verloren.');
  html += `</div>`;

  html += `<div class="legend-section-title">Corridors</div><div class="legend-grid">`;
  html += legendRow(`<div class="legend-swatch line" style="background:#4caf50"></div>`, 'Groen — veilig', 'Normale doorvoer, lage kwetsbaarheid.');
  html += legendRow(`<div class="legend-swatch line" style="background:#ffbf00"></div>`, 'Oranje — onder druk', 'Kwetsbaarheid &gt;35% — merkbaar transportverlies.');
  html += legendRow(`<div class="legend-swatch line" style="background:#ff3333"></div>`, 'Rood, knipperend', 'Onderbroken (&gt;40% uitval in 6u) — knippert tot bevestigd in de Alerts-tab; blijft daarna rood staan zolang echt kapot.');
  html += legendRow(`<div class="legend-swatch line" style="background:#c8c8c8;height:5px;"></div>`, 'Dikke effen lijn 🔒', 'Spoorweg — vast netwerk tussen alle hubs/distributiepunten, niet uitbreidbaar/ontmantelbaar.');
  html += legendRow(`<div class="legend-swatch line" style="background:#a87d4f;height:3px;"></div>`, 'Dunne effen lijn', 'Weg — door spelers aan te leggen, overal mogelijk.');
  html += legendRow(`<div class="legend-swatch line" style="background:#4aa3d1;height:4px;border-top:2px dashed #0c0d0a;"></div>`, 'Gestippelde blauwe lijn', 'Water/pontonbrug — speler-aangelegde oversteek waar geen vaste brug ligt, lage capaciteit.');
  html += legendRow(`<div class="legend-swatch line" style="background:#ffbf00;height:3px;opacity:.5;"></div>`, 'Gedimd + gestippeld amber', 'Corridor in aanleg — nog niet operationeel.');
  html += legendRow(`<div class="legend-swatch line" style="background:#777777;height:3px;opacity:.5;"></div>`, 'Grijze gestippelde lijn 🚧', 'Afgesneden door vijandelijke aanwezigheid — een node in de keten is nog niet door eigen troepen gezuiverd.');
  html += legendRow(`🌉`, 'Brugicoon op de kaart', 'Vaste brug waar een corridor een rivier kruist — altijd zichtbaar, versnelt oversteken van nabije eenheden. Rood ✕ = gesaboteerd (7 dagen onbruikbaar).');
  html += legendRow(`🛡`, 'Schild-icoon op de lijn', 'Escorte actief — kwetsbaarheid verlaagd, één eenheid 24u gebonden.');
  html += legendRow(`<div class="legend-swatch round" style="background:#4caf50;width:6px;height:6px;"></div>`, 'Kleine gedimde stip langs een lijn', 'Achtergrondstroom — automatische hub→node-doorvoer, kleur = klasse.');
  html += legendRow(`🖱️`, 'Rechtsklik op een node', 'Contextmenu: corridor koppelen vanaf hier, of loskoppelen van een bestaande corridor (niet voor vaste spoorlijnen). Tijdens het koppelen lichten geldige doelen geel op.');
  html += `</div>`;

  html += `<div class="legend-section-title">Eenheden</div><div class="legend-grid">`;
  html += legendRow(`<div class="legend-swatch" style="background:#87ceeb"></div>`, 'Blauw blokje', 'Eigen eenheid, bewegend of statisch.');
  html += legendRow(`<div class="legend-swatch" style="background:#ff9955"></div>`, 'Oranje blokje', 'Eenheid in gevecht (engaged) met vijand in de buurt.');
  html += legendRow(`<div class="legend-swatch" style="background:#7ec8e3"></div>`, 'Lichtblauw blokje', 'Eenheid toegewezen als corridor-escorte (staat stil, 24u).');
  html += legendRow(`<div class="legend-swatch" style="clip-path:polygon(50% 0,100% 100%,0 100%);background:#ff3333"></div>`, 'Rode driehoek', 'Bekende (gedetecteerde) vijandelijke eenheid — onbekende blijven onzichtbaar in de waas.');
  html += legendRow(`<span style="color:#ff3333;font-weight:bold;font-size:14px;">!</span>`, 'Rood uitroepteken', 'Eenheid is gedegradeerd — geen brandstof of munitie meer.');
  html += legendRow(`<div class="legend-swatch" style="background:#ff3333;width:8px;height:8px;"></div>`, 'Rood hoekje op eenheid', 'Prioriteit P1 (kritiek). Amber = P2, grijs = P4, geen hoekje = P3.');
  html += legendRow(`<span style="color:#6b6b6b;font-weight:bold;font-size:14px;">✕</span>`, 'Grijs kruis', 'Eigen eenheid volledig uitgeschakeld — permanent, blijft zichtbaar op de plek waar dit gebeurde.');
  html += legendRow(`<span style="color:#7a1f1f;font-weight:bold;font-size:14px;">✕</span>`, 'Donkerrood kruis', 'Gedetecteerde vijandelijke eenheid vernietigd — permanent zichtbaar.');
  html += legendRow(`<div class="legend-swatch" style="border:2px dashed #87ceeb;background:transparent;"></div>`, 'Stippellijnen bij hover op node', 'Toont welke eenheden deze node bevoorraadt: blauw = primaire leverancier, amber (🚚) = konvooi nu onderweg.');
  html += legendRow(`<div class="legend-swatch" style="border-bottom:2px dotted #87ceeb;background:transparent;height:8px;"></div>`, 'Stippellijn bij hover op eenheid', 'Toont het objectief (bestemming) van de eenheid, met een puntje op de eindbestemming.');
  html += legendRow(`<div class="legend-swatch round" style="border:2px solid #87ceeb;background:transparent;"></div>`, 'Pulserende lichtblauwe ring', 'Deze eenheid of node wordt genoemd in het OLBM-advies waarover je hovert.');
  html += `</div>`;

  html += `<div class="legend-section-title">Event- &amp; aanvalsmarkeringen</div><div class="legend-grid">`;
  html += legendRow(`⚡`, 'Bliksem (amber)', 'Vijandelijke actie op een corridor — minimaal 1 speldag zichtbaar.');
  html += legendRow(`💥`, 'Explosie (rood)', 'Node onder aanval — minimaal 1 speldag zichtbaar.');
  html += legendRow(`🌉`, 'Brug (rood)', 'Event: brug opgeblazen — zichtbaar tot herstel (3-5 dagen).');
  html += legendRow(`🛸`, 'Drone (amber)', 'Event: drone-zwermaanval op een corridor.');
  html += legendRow(`⛑ / 📉`, 'Overig (amber)', 'Medische crisis resp. corruptie-onthulling op een specifieke node.');
  html += legendRow(`<em style="font-size:0.68rem;">knipperend = tijdelijk</em>`, 'Knipperende vs. vaste marker', 'Tijdelijke markeringen knipperen zachtjes; permanente markeringen (☠, ✕) staan vast en blijven de rest van het offensief.');
  html += `</div>`;

  html += `<div class="legend-section-title">Konvooien, coördinaten &amp; overig</div><div class="legend-grid">`;
  html += legendRow(`<div class="legend-swatch round" style="background:#ff3333;width:8px;height:8px;"></div>`, 'Kleine bewegende stip', 'Konvooi onderweg tussen bron en bestemming — kleur = vervoerde klasse.');
  html += legendRow(`<div class="legend-swatch" style="border-right:3px dashed #ffbf00;background:transparent;height:16px;"></div>`, 'Stippellijn "OMEGA"', 'Rechterrand van de kaart: het operationele doel.');
  html += legendRow(`<span style="font-family:monospace;font-size:0.7rem;color:#8a8d80;">0 50 100…</span>`, 'Coördinaatassen (boven/links)', 'Afstand in km vanaf de startlijn — boven horizontaal (opmarsrichting), links verticaal.');
  html += legendRow(`<span style="font-style:italic;font-size:0.7rem;color:#b4b6a8;">Velburg</span>`, 'Kleine cursieve plaatsnamen', 'Fictieve nederzettingen, puur decoratief — geen echte locaties.');
  html += legendRow(`🚚`, 'Vrachtwagenpool (Transport-tab)', 'Beperkte, gedeelde capaciteit voor alle vrachtwagen-konvooien. Groeit langzaam door productie, krimpt permanent bij vijandelijke aanvallen.');
  html += `</div>`;

  html += `<div class="legend-section-title">OODA-statusbalk</div><div class="legend-grid">`;
  html += legendRow(`<div class="legend-swatch round" style="background:#4caf50"></div>`, 'Groen', 'Observe/Orient: informatie is actueel en betrouwbaar.');
  html += legendRow(`<div class="legend-swatch round" style="background:#ffbf00"></div>`, 'Oranje', 'Verouderd of tegenstrijdig — wees voorzichtiger met snelle besluiten.');
  html += legendRow(`<div class="legend-swatch round" style="background:#ff3333"></div>`, 'Rood', 'Sterk verouderd/onbetrouwbaar.');
  html += `</div>`;

  html += `<div class="modal-actions"><button id="modal-close" class="primary">Sluiten</button></div>`;
  setModal(html);
  document.getElementById('modal-close').onclick = () => { closeModal(); removeTourUI(); };
}

/* ---- Demo & rondleiding ---- */
const TOUR_STEPS = [
  { sel: '#planning-banner', title: 'Fase 0 — Planning', text: 'Vóór dag 1 zijn alleen de strategische hubs gevuld. Alle andere nodes zijn hier al "gepland" (gestippeld op de kaart) maar leeg — die activeer je pas tijdens de operatie door er zelf konvooien heen te sturen.' },
  { sel: '#header', title: 'Header', text: 'Dag, fase, weer, scenario en politiek krediet. Rechts: de "?"-knop (deze legenda), pauze, opslaan en terug naar menu.' },
  { sel: '#ooda-bar', title: 'OODA-statusbalk', text: 'Observe/Orient tonen hoe vers en betrouwbaar je informatiebeeld is. Decide is jouw beslistijd per fase — de aftellende klok. Act toont de uitvoering.' },
  { sel: '#panel-left', title: 'Linkerpaneel — de pijplijn', text: 'Supply Flow, het Class I–X dashboard, transportcapaciteit per corridor, en de nodelijst — hier bouw je ook nieuwe depots.' },
  { sel: '#map-wrap', title: 'De kaart', text: 'Klik een node om voorraad te sturen, een eenheid om een prioriteit te zetten, of een corridorlijn om escorte/herroutering te regelen. Rechtsklik een node om een corridor te koppelen of los te koppelen. Gestippelde cirkels zijn geplande, nog niet geactiveerde nodes. Boven en links staan coördinaatassen in km vanaf de startlijn. Grijze waas = onverkend gebied.' },
  { sel: '#panel-right', title: 'Rechterpaneel — OLBM', text: 'AI-advies per fase: Accept, Adjust (percentage aanpassen) of Ignore. Genegeerde adviezen tellen mee in je Decision Debt, terug te zien in de eindrapportage.' },
  { sel: '#footer', title: 'Footer', text: 'Berichtenstream met recente gebeurtenissen, en de snelheidsregelaar (pauze t/m 10×).' },
];

function removeTourUI() {
  const spot = document.getElementById('tour-spot'); if (spot) spot.remove();
  const card = document.getElementById('tour-card'); if (card) card.remove();
}

function runTour(i) {
  removeTourUI();
  if (i >= TOUR_STEPS.length) { showLegendModal(); return; }
  if (i === 1 && GameState && GameState.stage === 'planning') finishPlanning();
  const step = TOUR_STEPS[i];
  const el = document.querySelector(step.sel);
  if (!el) { runTour(i + 1); return; }
  const r = el.getBoundingClientRect();

  const spot = document.createElement('div');
  spot.id = 'tour-spot'; spot.className = 'tour-spot';
  spot.style.left = (r.left - 4) + 'px'; spot.style.top = (r.top - 4) + 'px';
  spot.style.width = (r.width + 8) + 'px'; spot.style.height = (r.height + 8) + 'px';
  document.body.appendChild(spot);

  const card = document.createElement('div');
  card.id = 'tour-card'; card.className = 'tour-card';
  card.innerHTML = `<div class="tour-step">STAP ${i + 1}/${TOUR_STEPS.length}</div><h4>${step.title}</h4><p>${step.text}</p>
    <div class="tour-actions"><button id="tour-skip">Tour overslaan</button><button id="tour-next" class="primary">${i === TOUR_STEPS.length - 1 ? 'Legenda tonen' : 'Volgende'}</button></div>`;
  document.body.appendChild(card);

  let top = r.bottom + 12;
  if (top + card.offsetHeight > window.innerHeight - 10) top = Math.max(8, r.top - card.offsetHeight - 12);
  let left = clamp(r.left, 10, Math.max(10, window.innerWidth - card.offsetWidth - 10));
  card.style.top = top + 'px'; card.style.left = left + 'px';

  document.getElementById('tour-next').onclick = () => runTour(i + 1);
  document.getElementById('tour-skip').onclick = () => removeTourUI();
}

function startDemo() {
  GameState = newGameState('lange_mars', 'cadet', null);
  GameState.demoMode = true;
  UI = { activeLeftTab: 'flow', activeRightTab: 'olbm', selectedNodeId: null, selectedUnitId: null, selectedCorridorId: null, relocatingNodeId: null, buildingNodeType: null, placingPlannedType: null, hoveredNodeId: null, hoveredUnitId: null, corridorLinkFromId: null, pickingSupplyTargetForNodeId: null, highlightedAdviceUnitId: null, highlightedAdviceNodeId: null, speed: 0, paused: true, lastTick: 0, phaseElapsed: 0 };
  GameState._phaseDecideStart = Date.now();
  goToGameScreen();
  setTimeout(() => runTour(0), 250);
}

let selectedScenario = 'lange_mars', selectedDifficulty = 'officier';

function buildMenu() {
  const scList = document.getElementById('scenario-list');
  scList.innerHTML = SCENARIOS.map(sc => `<button class="opt-btn${sc.id === selectedScenario ? ' selected' : ''}" data-sc="${sc.id}">
    <strong>${sc.name}</strong>${sc.desc}<br><em>${sc.learn}</em></button>`).join('');
  scList.querySelectorAll('button').forEach(b => b.onclick = () => { selectedScenario = b.dataset.sc; buildMenu(); });

  const diffList = document.getElementById('difficulty-list');
  diffList.innerHTML = DIFFICULTIES.map(d => `<button class="opt-btn${d.id === selectedDifficulty ? ' selected' : ''}" data-d="${d.id}">
    <strong>${d.name}</strong>${d.desc}</button>`).join('');
  diffList.querySelectorAll('button').forEach(b => b.onclick = () => { selectedDifficulty = b.dataset.d; buildMenu(); });

  document.getElementById('btn-load-save').disabled = !hasSave();
}

function startGame(scenarioId, difficultyId, sandboxOpts) {
  GameState = newGameState(scenarioId, difficultyId, sandboxOpts);
  UI = { activeLeftTab: 'flow', activeRightTab: 'olbm', selectedNodeId: null, selectedUnitId: null, selectedCorridorId: null, relocatingNodeId: null, buildingNodeType: null, placingPlannedType: null, hoveredNodeId: null, hoveredUnitId: null, corridorLinkFromId: null, pickingSupplyTargetForNodeId: null, highlightedAdviceUnitId: null, highlightedAdviceNodeId: null, speed: 1, paused: false, lastTick: 0, phaseElapsed: 0 };
  GameState._phaseDecideStart = Date.now();
  goToGameScreen();
}

function goToGameScreen() {
  document.getElementById('screen-menu').classList.remove('active');
  document.getElementById('screen-game').classList.add('active');
  document.getElementById('demo-badge').classList.toggle('hidden', !(GameState && GameState.demoMode));
  resizeCanvas();
  renderAll();
}
function goToMenu() {
  removeTourUI();
  document.getElementById('screen-game').classList.remove('active');
  document.getElementById('screen-menu').classList.add('active');
  buildMenu();
}

function wireMenu() {
  document.getElementById('btn-start').onclick = () => startGame(selectedScenario, selectedDifficulty, null);
  document.getElementById('btn-load-save').onclick = () => { loadGame(); };
  document.getElementById('btn-rules').onclick = () => showRulesModal();
  document.getElementById('btn-demo').onclick = () => startDemo();
}
function wireHeader() {
  document.getElementById('btn-pause').onclick = () => { UI.paused = !UI.paused; document.getElementById('btn-pause').textContent = UI.paused ? '▶' : '⏸'; };
  document.getElementById('btn-save').onclick = () => saveGame();
  document.getElementById('btn-legend').onclick = () => showLegendModal();
  document.getElementById('btn-menu').onclick = () => { UI.paused = true; goToMenu(); };
  document.getElementById('node-filter').addEventListener('input', () => renderNodeList(GameState));
  document.getElementById('btn-plan-node').addEventListener('click', () => openPlanningNodeChooser());
  document.getElementById('btn-build-node').addEventListener('click', () => openBuildNodeChooser());
  document.getElementById('btn-start-operation').addEventListener('click', () => finishPlanning());
}

window.addEventListener('resize', () => { if (GameState) resizeCanvas(); });

document.addEventListener('DOMContentLoaded', () => {
  buildMenu();
  wireMenu();
  wireTabs();
  wireSpeedControl();
  wireCanvasInteraction();
  wireHeader();
  requestAnimationFrame(gameLoop);
});
