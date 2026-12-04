/*
 * PRISM lunar rover surface simulator
 * A fun project for anyone to drive a lunar rover on real terrain, test their own
 * rover design and do research in an interactive way.
 *
 * Every constant in the MISSION block below is taken from the Prism design's
 * working numbers. Nothing here is invented to make the game easier.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROVER_GLB, LANDER_GLB } from './models.js';
import { Wings, WING, linkage } from './wings.js';
import { createOps, NISA } from './ops.js';
import { createRocks, rockGeometries, N_SHAPE } from './rocks.js';
import { Core } from './core.js';
import { Tracks } from './tracks.js';
import { buildSite, ephemAt, hoursAt, msAt, inTable, surfaceK } from './site.js';
import { loadDesign, isPrism } from './rover.js';
import { addHeritage, keepFor } from './heritage.js';
import { createMinimap } from './minimap.js';
import { makeRegolithMap, makeFoilMap, lunarMaterial, applyLunarDiffuse,
         buildComposer, sunVis, applySunVisibility, applyInstanceSun, patchLog, trackUniforms } from './look.js';

// ---------------------------------------------------------------------------
// The rover comes from a design (rover.js): Prism unless the player loaded
// another one. The mission and the site constants below it stay Nobile Rim 2.
// ---------------------------------------------------------------------------
const DESIGN = loadDesign();
const D = DESIGN;
const C2K = (c) => c + 273.15;
const M = {
  G: 1.625,                               // m/s2, lunar surface gravity
  MASS: D.body.mass_kg,

  // mobility
  SPEED: D.mobility.speed_mps,
  SPEED_PSR: D.mobility.speed_shadow_mps,
  TURN: D.mobility.turn_dps,
  WHEEL_R: D.wheels.diameter_m / 2,
  WHEEL_W: D.wheels.width_m,
  TRACK: D.wheels.track_m,
  WHEELBASE: D.wheels.wheelbase_m,
  GEAR_TQ: D.mobility.gear_torque_Nm,
  P_MOB_PEAK: D.mobility.peak_W,
  CRR: D.mobility.rolling_resistance,
  MU: D.mobility.traction,
  ETA_DRIVE: D.mobility.efficiency,
  P_MOB_BASE: D.mobility.electronics_W,
  H_CG: D.body.cg_height_m,
  TILT_WARN: D.mobility.tilt_warn_deg,
  SLIP_STOP: D.mobility.slip_stop,
  CLEAR: D.body.clearance_m,
  BODY_L: D.body.length_m, BODY_W: D.body.width_m, BODY_H: D.body.height_m,
  ROCK_K: 0.0125,                         // rock abundance, set on the briefing screen (Chang'e 3 measured about 1.25 percent)
  MU_ROCK: D.mobility.rock_friction,

  // loads, watts at the load; the distribution loss is added on top
  P_BASE: D.loads.computer_W + D.loads.watchdog_W + D.loads.network_W
    + D.loads.charge_controller_W + D.loads.power_boards_W,
  P_RADIO_RX: D.loads.radio_rx_W,
  P_RADIO_TX: D.loads.radio_tx_W,
  P_LIGHTS: D.loads.lights_W,
  P_CAMERA: D.loads.cameras_W,
  PDU_LOSS: D.loads.pdu_loss,
  P_HIBERNATE: D.loads.hibernate_W,
  P_DRILL: D.science.drill_W,
  P_DRILL_PEAK: D.science.drill_peak_W,
  P_SCIENCE: D.science.instruments_W,
  P_MS: D.science.analysis_W,
  ANALYSE_S: D.science.analysis_s,

  // array: two panels, from first principles, then the array regulator
  SOLAR: 1361,                            // W/m2, solar constant at 1 AU
  CELLS: D.solar.cells_per_panel,
  CELL_A: D.solar.cell_length_mm * D.solar.cell_width_mm * 1e-6,
  EFF: D.solar.efficiency,
  DUST_ALLOW: D.solar.dust,
  REG_EFF: D.solar.regulator_eff,
  HINGE_DEG: D.solar.hinge_deg,
  P_HINGE: D.solar.hinge_W,
  HINGE_S: D.solar.hinge_s,
  P_BRUSH: D.solar.brush_W,
  BRUSH_V: D.solar.brush_mm_s / 1000,
  BRUSH_EFF: D.solar.brush_eff,

  // battery: the cells hold E_NOM; the bottom (1 minus DoD) is never used; what
  // reaches the bus is that window times the discharge efficiency (BATT_WH)
  E_NOM: D.battery.cells * D.battery.cell_Wh,
  DOD: D.battery.dod,
  ETA_CH: D.battery.charge_eff,
  ETA_DIS: D.battery.discharge_eff,
  SERIES: D.battery.series,
  CH_MIN_K: C2K(D.battery.charge_min_C),
  CH_MAX_K: C2K(D.battery.charge_max_C),
  DIS_MIN_K: C2K(D.battery.discharge_min_C),
  BATT_LOW: D.battery.return_frac,        // at 30 percent the trip ends and the rover returns
  BATT_SHED: D.battery.shed_frac,
  BATT_CRIT: D.battery.critical_frac,

  // thermal: a warm box under MLI, heat pipes to a roof radiator through a switch,
  // a backup TEC and heaters (Prism thermal design, 12/2026)
  BOX_A: D.thermal.box_area_m2,
  MLI_E: D.thermal.mli_emittance,
  HEAT_CAP: D.thermal.heat_capacity_kJK * 1000,
  PIPE_G: D.thermal.pipe_WK,
  RAD_A: D.thermal.radiator_m2,
  RAD_E: D.thermal.radiator_emittance,
  RAD_ABS: D.thermal.radiator_absorptance,
  SKY_VIEW: D.thermal.sky_view,
  TEC_W: D.thermal.tec_W,
  TEC_LIFT: D.thermal.tec_lift_W,
  TEC_ON_K: C2K(D.thermal.tec_on_C),
  TEC_OFF_K: C2K(D.thermal.tec_on_C - 2),
  PLATE_MAX_K: C2K(D.thermal.plate_max_C),
  HEATER_MAX: D.thermal.heater_W,
  HOLD_K: C2K(D.thermal.hold_C),
  SW_OPEN_K: C2K(D.thermal.switch_open_C),
  SW_CLOSE_K: C2K(D.thermal.switch_close_C),
  T_SURV_LO: C2K(D.thermal.survival_C),
  T_SOIL_SUN: 231,                        // K, sunlit regolith at the site (Prism thermal analysis)
  T_SOIL_PSR: 86,                         // K, PSR floor (Thermal night case)
  T_SOIL_SHADOW: 100,                     // K, shadowed ground outside a PSR
  T_START: 293,

  // drill and data
  DRILL_TARGET: D.science.depth_m,
  RATE_LOOSE: D.science.rate_loose_mm_min / 1000 / 60,
  RATE_HARD: D.science.rate_hard_mm_min / 1000 / 60,
  HOLE_LIMIT: D.science.hole_limit_h * 3600,
  WOB_FRAC: 0.40,         // assumed share of rover weight the mast can put on the bit
  DATA_HOLE: D.science.data_GB,
  DL_RATE: D.science.downlink_Mbps * 1e6 / 8 / 1e9,   // GB/s
  OWLT: 1.28,             // s, Earth to Moon one way light time

  // site
  ROUTE_LEN: 241.39,      // m to the PSR edge, from the site DEM profile
  BASE_X: 200,            // the 200m Base, where the rover recharges and downlinks
  SITE1_S: 246.39, SITE2_S: 251.44,   // path distance to each drill site (DEM)
  // PSR from the DEM: centre 10.05 m from the edge on a leg that turns 53.4 deg
  // right of the route. 20 m along that leg by 40 m across (site plan), so the
  // leg is the short axis. Edge to centre drops 0.95 m.
  PSR_CX: 247.38, PSR_CY: -8.07, PSR_A: 10.05, PSR_B: 20, PSR_ANG: -53.4,
  LIMIT_RANGE: 250,       // m, the requirement the route is measured against
  SHADOW_X: 236,          // approaching the PSR edge
  SUN_EL: 2.77,           // deg, set per trip from the ephemeris (setEphem)
  // Sun 82 deg left of the route, about 353 deg true: low in the north, a little
  // off local noon. The sun circles the sky every lunar day; this azimuth puts the
  // DEM PSR in shadow and the whole route in light, as the site analysis
  // describes.
  SUN_AZ: 82,
};

M.E_FLOOR = M.E_NOM * (1 - M.DOD);
M.BATT_WH = (M.E_NOM - M.E_FLOOR) * M.ETA_DIS;       // usable energy delivered to the bus
const DEG = Math.PI / 180;
// Route bearing from the site coordinates: landing site 83.68346 S 57.00097 E to
// the PSR edge 83.68144 S 57.07072 E is 61 m north and 233 m east, 240.7 m at
// 75.2 deg azimuth. Sim +X runs along that line.
let ROUTE_AZ = 75.31;     // computed from the site's polar stereographic X, Y; 90 (x east) when exploring
const $ = (id) => document.getElementById(id);

// Two ways in. The mission runs at Nobile Rim 2 on the site DEM. Explore mode
// (?site=lat,lon) drops the same rover anywhere on the Moon, on terrain built in
// the browser from LRO data (site.js). ?globe opens the whole Moon to pick a site.
const QS = new URLSearchParams(location.search);
const SITE = (() => {
  const v = QS.get('site');
  if (!v) return null;
  const [la, lo] = v.split(',').map(Number);
  if (!isFinite(la) || !isFinite(lo) || Math.abs(la) > 90) return null;
  return { lat: la, lon: ((lo + 540) % 360) - 180, name: (QS.get('name') || '').slice(0, 80),
    t: QS.has('t') && isFinite(+QS.get('t')) && +QS.get('t') > 1e12 ? +QS.get('t') : undefined };
})();
const EXPLORE = !!SITE;
// Time. A run starts at a UTC moment and the Moon's clock runs with the sim, at
// the time rate. Live means it started from the reader's own clock: the sun,
// the Earth and the ground temperature are where they really are right now.
const TIME = { t0: Date.now(), live: true, last: 0, eph: null };
const PRISM_SITE = { lat: -83.68346, lon: 57.00097, h: 1021.76 };
let TABLE = null;                       // sun and Earth seen from the Moon, 2026 to 2030
const simMs = () => TIME.t0 + S.t * 1000;
// a finger rather than a mouse: phones and tablets get the touch pad, pinch zoom,
// full screen on start and a lighter rock field
const COARSE = matchMedia('(pointer: coarse)').matches;
const GLOBE = !EXPLORE && QS.has('globe');
let XS = null;                     // the explore site once built
let VISITS = [];                   // every spacecraft on the Moon (assets/moon/visits.json)
let HERITAGE = null, HMOVE = null; // Apollo and other hardware near an explore site
let NAMES = { f: [] }, MINI = null;  // IAU names (assets/moon/names.json) and the explore mini map
let ELEV0 = 1021.7565;             // metres above 1737.4 km at the lander (mission: DM2)
if (EXPLORE || GLOBE) document.body.classList.add(EXPLORE ? 'xmode' : 'gmode');
const esc = (t) => String(t).replace(/[<>&"]/g, '');
const fmtLL = (la, lo, d = 4) => Math.abs(la).toFixed(d) + (la < 0 ? ' S  ' : ' N  ') + Math.abs(lo).toFixed(d) + (lo < 0 ? ' W' : ' E');
if (EXPLORE) {
  // the landing card shows while the ground is built
  document.querySelector('#screen .card').innerHTML =
    '<div class="kicker">Explore mode &nbsp;/&nbsp; ' + esc(DESIGN.name) + '</div>'
    + '<div class="title" style="font-size:clamp(26px,4.4vw,46px)">' + esc(SITE.name || 'Landing site') + '</div>'
    + '<div class="tsub">' + fmtLL(SITE.lat, SITE.lon) + '</div><div class="rule"></div>'
    + '<p class="pitch">Reading LRO terrain for this spot from the Lunaserv map server at ASU and building the ground around the lander.</p>'
    + '<div><button id="go" disabled>Land and drive</button><div id="loadMsg" class="xphint"></div></div>';
}

// ---------------------------------------------------------------------------
// state
// ---------------------------------------------------------------------------
let SINK = 0.008;                // m the rover rides into the soil (set by the soil physics once it runs)
const S = {
  t: 0, warp: 10, running: false, over: false,
  x: 0, z: 0, yaw: 0, speed: 0, odo: 0,
  pitch: 0, roll: 0, slope: 0,
  wh: M.BATT_WH, dust: 0, tin: M.T_START, heater: 0, tec: 0, tout: 232,
  ecell: M.E_NOM,                  // Wh held in the cells
  sw: 1, tecOn: false, trad: 280,  // radiator switch closed, backup cooler off, radiator K
  busW: 0, battW: 0, charging: true, chgWhy: '', inboxW: 0, pipeW: 0, mliW: 0, cold: 1,
  panels: 0, mechW: 0,             // wings: 0 stowed to 1 open; wing motor power
  lights: false, cam: 0,           // 0 front NISA, 1 rear NISA
  slip: 0, wheelTq: 0, mobW: 0, fReq: 0, wob: 0, holeT: 0, depths: [],
  drill: 0, drilling: false, drillDepth: 0, drillJam: false, drillHard: false,
  analysing: 0, lastDrill: null,
  samples: 0, analysed: 0, buffer: 0, downlinked: 0,
  link: 1, onLander: true, sunVis: 1, genWh: 0, yTarget: 0,
  pan: [{ inc: 90, lit: 1, w: 0, cos: 0 }, { inc: 90, lit: 1, w: 0, cos: 0 }],
  phase: 0,
  loadW: 0, arrayW: 0,
  flags: {}, worst: {},
  log: [],
};

// The two solar wings: screw actuators, brushes, end switches and the stow
// interlock (wings.js, from the Prism sketch "Panel hinge and brush").
const WINGS = new Wings({ openDeg: M.HINGE_DEG, hingeS: M.HINGE_S, hingeW: M.P_HINGE,
  brushW: M.P_BRUSH, brushV: M.BRUSH_V, brushEff: M.BRUSH_EFF });
const cellMats = [[], []];
let PANE = 1;                    // panel stretch along its length for a design with more or fewer cells

const PHASES = [
  { g: 'Clear the landing pad',
    s: 'Egress is complete. Follow the cyan line away from the lander' },
  { g: 'Transit past the 200m Base to the PSR edge',
    s: 'Follow the cyan line, 241.39 m to the edge at ' + M.SPEED.toFixed(2) + ' m/s. The ground tilts up to 8.9 deg near the edge' },
  { g: 'Enter the PSR',
    s: 'Lights on. Speed drops to 0.05 m/s inside, heaters come up' },
  { g: 'Turn right down the leg: site 1 at 246.4 m, site 2 at the centre, 251.4 m',
    s: 'Stop on each amber beacon and drill to ' + M.DRILL_TARGET.toFixed(3) + ' m. Each hole is capped at ' + (M.HOLE_LIMIT / 3600).toFixed(1).replace(/\.0$/, '') + ' hours' },
  { g: 'Climb back out of the PSR',
    s: 'Follow the green line out. At 30 percent the trip ends and the rover returns' },
  { g: 'Recharge and downlink at the 200m Base',
    s: 'Stop on the green beacon, panels on the sun, charge to 98 percent for the next trip and empty the buffer' },
  { g: 'PSR trip complete', s: 'Both holes drilled, analysed and downlinked' },
];

// Earth communication table from the operations plan: hours Earth is in view from the 0.9 m
// antenna at each drill site, per lunar day. Trip 3 (Lunar Day 4) has no drill
// site link, so its data is stored and sent after leaving the PSR.
const TRIPS = [
  { n: 1, day: 2, dates: 'Mar 20 to 22, 2029', edge: 94, s1: 82, s2: 72 },
  { n: 2, day: 3, dates: 'Apr 18, 2029', edge: 49, s1: 37, s2: 26 },
  { n: 3, day: 4, dates: 'May 2029, no drill site link', edge: 17, s1: 3, s2: 0 },
  { n: 4, day: 5, dates: 'Jun 26 to 28, 2029', edge: 76, s1: 65, s2: 56 },
  { n: 5, day: 6, dates: 'Jul 24 to 28, 2029', edge: 141, s1: 130, s2: 120 },
  { n: 6, day: 7, dates: 'Aug 20 to 27, 2029', edge: 209, s1: 198, s2: 188 },
];
let TRIP = TRIPS[0];

// ---------------------------------------------------------------------------
// scene
// ---------------------------------------------------------------------------
// The terrain now runs out to the real horizon 20 km away, so depth needs a
// logarithmic buffer to stay sharp from 3 cm to 40 km.
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance',
  logarithmicDepthBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The scene is static and the sun does not move, so the shadow map only needs
// redrawing when the rover has travelled far enough to matter.
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05070b);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.03, 45000);

// sun, 2.6 deg above the horizon, behind the rover as it drives toward the PSR
// Sun and Earth come from the JPL DE421 ephemeris and the lunar orientation
// kernel, computed for the landing site at each PSR trip's date (see setEphem).
const sunDir = new THREE.Vector3(1, 0.05, 0).normalize();
const earthDir = new THREE.Vector3(-1, 0.1, 0).normalize();
let EPH = null;
const sun = new THREE.DirectionalLight(0xfff3dd, 3.45);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 900;
// The terrain shadows itself through the bake, so the map only has to hold the
// rover, the lander and nearby rocks. A tight frustum keeps it razor sharp, the
// way shadows look with no atmosphere to soften them.
sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
sun.shadow.bias = -0.00018;
sun.shadow.normalBias = 0.012;
scene.add(sun, sun.target);

// regolith bounce only. No atmosphere, so the shadows stay nearly black.
scene.add(new THREE.HemisphereLight(0x39445c, 0x1b1710, 0.38));

// star field, in three layers so brightness varies the way a real sky does
for (const [n, size, col, op] of [[3400, 1.5, 0xaebbcf, 0.75],
                                  [900, 2.4, 0xdfe8f5, 0.95],
                                  [120, 3.6, 0xffffff, 1.0]]) {
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(40000);
    if (v.y < 0) v.y = -v.y * 0.3;
    p.set([v.x, v.y, v.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({
    size, sizeAttenuation: false, color: col, transparent: true, opacity: op,
    depthWrite: false }));
  pts.frustumCulled = false;
  scene.add(pts);
}

// the sun itself. It subtends about half a degree, and it is bright enough that
// the bloom pass turns it into glare rather than a white dot.
const sunDisc = new THREE.Mesh(
  new THREE.SphereGeometry(8.6 * 21, 24, 16),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 14.4, 11.6) }));
sunDisc.frustumCulled = false;
scene.add(sunDisc);
{
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g2 = cv.getContext('2d').createRadialGradient(64, 64, 0, 64, 64, 64);
  g2.addColorStop(0.0, 'rgba(255,246,228,0.85)');
  g2.addColorStop(0.22, 'rgba(255,238,206,0.30)');
  g2.addColorStop(1.0, 'rgba(255,230,190,0)');
  const c2 = cv.getContext('2d');
  c2.fillStyle = g2;
  c2.fillRect(0, 0, 128, 128);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending,
    depthWrite: false, depthTest: false, transparent: true }));
  halo.scale.setScalar(260 * 21);
  halo.frustumCulled = false;
  scene.add(halo);
  var sunHalo = halo;
}
let sunSeen = 0, sunSeenT = 0;
// How much of the sun's disc an eye at p can see, 0 to 1: the top, middle and
// bottom of the disc, each a ray over the heightfield toward the sun.
function sunSeenAt(p) {
  if (!HF || !(M.SUN_EL > -8)) return 0;
  let n = 0;
  for (const d of [-0.0046, 0, 0.0046]) {
    if (!blocked(p.x, -p.z, p.y, SUN_STEP_X, SUN_STEP_Y, Math.tan(M.SUN_EL * DEG + d), 1.04)) n++;
  }
  return n / 3;
}

// Earth, low over the horizon as it is from the south pole, lit by the same sun
// so it shows a real phase
{
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#16407e'; c.fillRect(0, 0, 512, 256);
  const blob = (x, y, w, h, col, a) => {
    c.globalAlpha = a; c.fillStyle = col;
    c.beginPath(); c.ellipse(x, y, w, h, Math.random() * 3, 0, 6.3); c.fill();
  };
  for (let i = 0; i < 34; i++) {
    blob(Math.random() * 512, 40 + Math.random() * 176,
      14 + Math.random() * 54, 10 + Math.random() * 34,
      ['#4f6a32', '#6d6238', '#3f5a2c', '#7d7048'][i & 3], 0.85);
  }
  for (let i = 0; i < 70; i++) {
    blob(Math.random() * 512, Math.random() * 256,
      18 + Math.random() * 60, 6 + Math.random() * 16, '#ffffff', 0.5);
  }
  c.globalAlpha = 0.9; c.fillStyle = '#eef4ff';
  c.fillRect(0, 0, 512, 14); c.fillRect(0, 242, 512, 14);
  c.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  // NASA Blue Marble Next Generation with clouds (NASA/GSFC Scientific
  // Visualization Studio, SVS 3615), swapped in once it loads
  new THREE.TextureLoader().load('./assets/earth_2048.jpg', (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    earthMesh.material.map = t; earthMesh.material.needsUpdate = true;
  });
  // Earth subtends 1.9 deg from the Moon. 21 m at 1280 m does the same.
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(1, 48, 32),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.0 }));
  // Earth sits low in the west northwest, 295 to 310 deg azimuth, at most
  // 10.3 deg up. The route runs from the landing site at about 75 deg azimuth
  // (from the site coordinates), so Earth is behind and to the left: 300 deg
  // azimuth is 225 deg clockwise of the route. Shown at 6 deg elevation.
  earth.frustumCulled = false;
  earth.rotation.z = 0.41;
  scene.add(earth);
  var earthMesh = earth;
}

// ---------------------------------------------------------------------------
// heightfield
// ---------------------------------------------------------------------------
let HF = null;
let regolith = null, foil = null;
// Three nested grids from LOLA: the core at 1.5 m around the route, the mid
// field at 8 m over 4 x 4 km (both drivable), and the far field at 168 m out to
// the horizon. Heights already include the curvature of the Moon.
function gridH(G, sx, sy, out) {
  const fi = (sx - G.x0) / G.step, fj = (sy - G.y0) / G.step;
  if (fi < 0 || fj < 0 || fi > G.nx - 1.001 || fj > G.ny - 1.001) return out;
  const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j;
  const h = G.h, ny = G.ny;
  const a = h[i * ny + j], b = h[(i + 1) * ny + j];
  const c = h[i * ny + j + 1], d = h[(i + 1) * ny + j + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
// the height of the ground as drawn: each cell is two triangles split from
// (i, j) to (i+1, j+1), so this can differ from gridH by a few cm on rough ground
function meshH(G, sx, sy, out) {
  const fi = (sx - G.x0) / G.step, fj = (sy - G.y0) / G.step;
  if (fi < 0 || fj < 0 || fi > G.nx - 1.001 || fj > G.ny - 1.001) return out;
  const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j, h = G.h, ny = G.ny;
  const a = h[i * ny + j], b = h[(i + 1) * ny + j], c = h[i * ny + j + 1], d = h[(i + 1) * ny + j + 1];
  return u >= v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u;
}
function drawnH(wx, wz) {
  if (!HF) return 0;
  const sx = wx, sy = -wz;
  const h = meshH(HF, sx, sy, NaN);
  if (h === h) return h;
  const m = meshH(HF.mid, sx, sy, NaN);
  if (m === m) return m;
  return FAR ? meshH(FAR, sx, sy, -999) : -999;
}
function terrainH(wx, wz) {
  if (!HF) return 0;
  const sx = wx, sy = -wz;
  const h = gridH(HF, sx, sy, NaN);
  if (h === h) return h;
  const m = gridH(HF.mid, sx, sy, NaN);
  if (m === m) return m;
  return FAR ? gridH(FAR, sx, sy, -999) : -999;
}
let SUN_STEP_X = 1, SUN_STEP_Y = 0, SUN_RISE = 0.05;
let EARTH_X = -1, EARTH_Y = 0, EARTH_RISE = 0.1;
// Point the sun and Earth for a trip. Azimuths are true (from north, clockwise)
// and the sim's +X runs at ROUTE_AZ, its +Y to the left, so an object at true
// azimuth A sits (ROUTE_AZ - A) counterclockwise of +X.
function setEphem(e) {
  EPH = e;
  M.SUN_EL = e.sun_el; M.SUN_AZ = ROUTE_AZ - e.sun_az;
  M.SOLAR = 1361 / (e.sun_au * e.sun_au);
  M.OWLT = e.earth_km / 299792.458;
  M.EARTH_EL = e.earth_el; M.EARTH_AZ = ROUTE_AZ - e.earth_az;
  const sa = M.SUN_AZ * DEG, se = M.SUN_EL * DEG;
  sunDir.set(Math.cos(se) * Math.cos(sa), Math.sin(se), -Math.cos(se) * Math.sin(sa)).normalize();
  SUN_STEP_X = Math.cos(sa); SUN_STEP_Y = Math.sin(sa); SUN_RISE = Math.tan(se);
  const ea = M.EARTH_AZ * DEG, ee = M.EARTH_EL * DEG;
  earthDir.set(Math.cos(ee) * Math.cos(ea), Math.sin(ee), -Math.cos(ee) * Math.sin(ea)).normalize();
  EARTH_X = Math.cos(ea); EARTH_Y = Math.sin(ea); EARTH_RISE = Math.tan(ee);
  if (typeof earthMesh !== 'undefined') earthMesh.scale.setScalar(37000 * Math.tan(6371 / e.earth_km));
  shadowCache.clear(); linkCache.clear();
  if (e.earth_pole) orientEarth(e);
}

// Turn the Earth so the side that faces the Moon at this moment faces the rover,
// with its north pole where it really points in this sky (DE421 and ITRS, see
// ephem.json). The sun lights it, so its phase is real too.
const _ex = new THREE.Vector3(), _ey = new THREE.Vector3(), _en = new THREE.Vector3(), _ev = new THREE.Vector3();
const _em = new THREE.Matrix4();
function localToSim(e, n, u, out) {
  const az = Math.atan2(e, n) / DEG, el = Math.asin(Math.max(-1, Math.min(1, u))) / DEG;
  const a = (ROUTE_AZ - az) * DEG, h = el * DEG;
  return out.set(Math.cos(h) * Math.cos(a), Math.sin(h), -Math.cos(h) * Math.sin(a));
}
function orientEarth(e) {
  if (typeof earthMesh === 'undefined' || !e.earth_pole) return;
  localToSim(e.earth_pole[0], e.earth_pole[1], e.earth_pole[2], _en).normalize();
  _ev.copy(earthDir).negate();                          // from Earth toward the Moon
  _ex.copy(_ev).addScaledVector(_en, -_ev.dot(_en)).normalize();   // the sub lunar meridian
  _ey.crossVectors(_en, _ex);
  const lam = e.sublunar[1] * DEG;
  const x0 = _ex.clone().multiplyScalar(Math.cos(lam)).addScaledVector(_ey, -Math.sin(lam));   // longitude 0
  const y0 = new THREE.Vector3().crossVectors(_en, x0);                                        // 90 E
  _em.makeBasis(x0, _en, y0.negate());
  earthMesh.quaternion.setFromRotationMatrix(_em);
}

// The clock: once a second, the sun and Earth for the current sim moment. The
// Earth turns every tick; the sun moves the shading once it has moved enough to
// show, and the terrain shading is traced again over a few frames.
function siteNow() {
  return EXPLORE && XS ? { lat: XS.lat, lon: XS.lon, h: XS.e0 } : PRISM_SITE;
}
function clockTick(now) {
  if (!TABLE || now - TIME.last < 1000) return;
  TIME.last = now;
  const st = siteNow();
  const e = ephemAt(TABLE, st.lat, st.lon, st.h, hoursAt(TABLE, simMs()));
  TIME.eph = e;
  if (!EPH) return;
  const daz = Math.abs(((e.sun_az - EPH.sun_az + 540) % 360) - 180);
  if (Math.abs(e.sun_el - EPH.sun_el) > 0.15 || daz > 0.4 || Math.abs(e.earth_el - EPH.earth_el) > 0.3) {
    setEphem(e);
    renderer.shadowMap.needsUpdate = true;
    bakeJob = { b: 0, k: 0 };
  } else {
    const ea = (ROUTE_AZ - e.earth_az) * DEG, ee = e.earth_el * DEG;
    earthDir.set(Math.cos(ee) * Math.cos(ea), Math.sin(ee), -Math.cos(ee) * Math.sin(ea)).normalize();
    orientEarth(e);
  }
}
// trace the terrain shading again a slice at a time, inside a few ms a frame
let bakeJob = null;
function bakeStep(budget) {
  if (!bakeJob) return;
  const t0 = performance.now();
  while (bakeJob && performance.now() - t0 < budget) {
    const B = BAKES[bakeJob.b];
    if (!B) { bakeJob = null; updateRockMeshes(true); renderer.shadowMap.needsUpdate = true; break; }
    const end = Math.min(B.n, bakeJob.k + 1500);
    for (let k = bakeJob.k; k < end; k++) B.arr[k] = B.fn(k);
    bakeJob.k = end;
    if (end >= B.n || (end / 1500 | 0) % 40 === 0) { if (B.attr) B.attr.needsUpdate = true; }
    if (end >= B.n) { bakeJob.b++; bakeJob.k = 0; }
  }
}
// The mission card offers the real sky over Nobile Rim 2 right now.
function nowOption() {
  const box = document.querySelector('input[name=trip][value="1"]');
  if (!box || !TABLE || document.querySelector('input[name=trip][value="0"]')) return;
  const ms = Date.now();
  if (!inTable(TABLE, ms)) return;
  const e = ephemAt(TABLE, PRISM_SITE.lat, PRISM_SITE.lon, PRISM_SITE.h, hoursAt(TABLE, ms));
  const lab = document.createElement('label');
  lab.title = 'The real sun and Earth over Nobile Rim 2 at this moment: sun '
    + e.sun_el.toFixed(1) + ' deg, Earth ' + e.earth_el.toFixed(1) + ' deg';
  lab.innerHTML = '<input type="radio" name="trip" value="0"><b>Now</b>' + (e.sun_el > 0 ? 'sun up' : 'night');
  box.closest('.battpick').prepend(lab);
  // live by default when the sun is up at the site; at night, trip 1, with the hint
  if (e.sun_el > 0.5) lab.querySelector('input').checked = true;
  else $('loadMsg').textContent = 'It is night at Nobile Rim 2 right now (sun ' + e.sun_el.toFixed(1)
    + ' deg). Pick Now to try the trip in the dark';
}

let FAR = null;
const anyH = (sx, sy) => terrainH(sx, -sy);
// Is the line from a point toward a direction blocked by terrain? Marches out to
// the far field's edge, about 20 km, in growing steps.
function blocked(sx, sy, z0, dx, dy, rise, growth) {
  let last = null, dl = 0;
  for (let d = 2.5; d <= 21000; d *= growth) {
    const hh = anyH(sx + dx * d, sy + dy * d);
    if (hh < -900) break;
    if (hh > z0 + rise * d) return true;
    last = hh; dl = d;
  }
  // Past the edge of the terrain the Moon goes on as a sphere. A ray that dips
  // below the horizontal meets its limb unless it leaves the terrain high above
  // the ground there (the heights already carry the curvature), so a sun below
  // the horizon does not light the far rims through the edge of the map.
  if (rise >= 0 || last === null) return false;
  return rise < -Math.sqrt(2 * Math.max(0, z0 + rise * dl - last) / 1737400);
}

/**
 * Terrain self shadowing, baked once per vertex by marching toward the sun.
 * A shadow map cannot do this: the sun sits 4.5 deg up, so a 1 m drop throws a
 * 50 m shadow and a distant massif throws one a kilometre long, far outside any
 * practical shadow camera. Two samples a fraction of a degree apart give the
 * soft edge the half degree solar disc actually produces.
 */
function sunFrac(sx, sy, z0) {
  let lit = 0;
  for (const tilt of [-0.0046, 0.0046]) {
    if (!blocked(sx, sy, z0, SUN_STEP_X, SUN_STEP_Y, Math.tan(M.SUN_EL * DEG + tilt), 1.05)) lit++;
  }
  return lit / 2;
}

// Per panel array output. The cell face normal comes from the rendered panel, so
// it follows the rover's real heading, pitch and roll on the slope and the hinge
// angle as it swings, and each panel gets its own ray traced sun test.
const _pq = new THREE.Quaternion(), _pn = new THREE.Vector3(), _pc = new THREE.Vector3();
function panelPower() {
  rover.updateMatrixWorld(true);
  const area = M.CELLS * M.CELL_A;
  let total = 0;
  for (const [k, t] of [[0, 'L'], [1, 'R']]) {
    const node = nodes['Hinge_' + t];
    node.getWorldQuaternion(_pq);
    _pn.set(0, 0, t === 'L' ? -1 : 1).applyQuaternion(_pq);
    _pc.set(0.66, 0, t === 'L' ? -0.0285 : 0.0285);
    node.localToWorld(_pc);
    const cosI = _pn.dot(sunDir);
    const lit = cosI > 0 ? sunFrac(_pc.x, -_pc.z, _pc.y) : 0;
    // dust column by column, and the brush's shadow while it is over the cells
    const w = M.SOLAR * area * M.EFF * Math.max(0, cosI) * lit * WINGS.factor(k, cosI > 0);
    const P = S.pan[k];
    P.inc = Math.acos(Math.max(-1, Math.min(1, cosI))) / DEG;
    P.lit = lit; P.w = w; P.cos = cosI;
    total += w;
  }
  return total;
}

// The power and thermal model with every live term, for reviewers (P).
const OCV = [[0, 3.0], [0.05, 3.3], [0.1, 3.45], [0.2, 3.55], [0.4, 3.65], [0.6, 3.8], [0.8, 3.95], [1, 4.15]];
function cellV(soc) {
  for (let i = 1; i < OCV.length; i++) {
    if (soc <= OCV[i][0]) { const [a, va] = OCV[i - 1], [b, vb] = OCV[i]; return va + (vb - va) * (soc - a) / (b - a); }
  }
  return OCV[OCV.length - 1][1];
}
function powerCard() {
  const r = (k, v) => '<div class="row"><span class="k">' + k + '</span><b>' + v + '</b></div>';
  const w = (x) => x.toFixed(1) + ' W', c = (k) => (k - 273.15).toFixed(1) + ' °C';
  const tx = S.link > 0.5 && S.buffer > 0.01;
  const area = M.CELLS * M.CELL_A, pan = S.pan[0].w + S.pan[1].w;
  const sci = S.sciW || 0;
  const soc = S.ecell / M.E_NOM;
  return '<p class="ttl">Power and thermal model. P or tap to close</p><div class="pw2"><div>'
    + '<div class="sh">Array</div>'
    + '<div class="eq">P = S &times; A &times; &eta; &times; cos &theta; &times; sunlit &times; (1 &minus; dust) &times; regulator</div>'
    + r('S, sunlight at today\'s distance', M.SOLAR.toFixed(0) + ' W/m2')
    + r('A, ' + M.CELLS + ' cells a panel', area.toFixed(3) + ' m2')
    + r('&eta;, panel, clean', (M.EFF * 100).toFixed(1) + ' %')
    + r('cos &theta;, left / right', S.pan[0].cos.toFixed(3) + ' / ' + S.pan[1].cos.toFixed(3))
    + r('Sunlit, left / right', S.pan[0].lit.toFixed(2) + ' / ' + S.pan[1].lit.toFixed(2))
    + r('Dust on the glass, left / right', (WINGS.dustLoss(0) * 100).toFixed(1) + ' / ' + (WINGS.dustLoss(1) * 100).toFixed(1) + ' %')
    + r('Panels, left / right', w(S.pan[0].w) + ' / ' + w(S.pan[1].w))
    + r('At the bus, regulator ' + (M.REG_EFF * 100).toFixed(0) + ' %', w(pan * M.REG_EFF))
    + r('Generated this run', S.genWh.toFixed(1) + ' Wh')
    + '<div class="sh">Loads at the bus</div>'
    + r('Avionics, always on', w(M.P_BASE))
    + r('Radio, ' + (tx ? 'transmitting' : 'listening'), w(tx ? M.P_RADIO_TX : M.P_RADIO_RX))
    + r('Cameras and lights', w((S.drilling ? 0 : M.P_CAMERA) + (S.lights ? M.P_LIGHTS : 0)))
    + r('Mobility', w(S.mobW))
    + r('Drill and instruments', w(Math.max(0, sci)))
    + r('Wing motor, hinge or brush, one at a time', w(S.mechW))
    + r('Heater / backup cooler', w(S.heater) + ' / ' + w(S.tec))
    + r('Distribution loss, ' + (M.PDU_LOSS * 100).toFixed(1) + ' %', w(S.loadW * M.PDU_LOSS / (1 + M.PDU_LOSS)))
    + r('Total', w(S.loadW))
    + '</div><div>'
    + '<div class="sh">Battery</div>'
    + r('Cells', DESIGN.battery.cells + ' x ' + DESIGN.battery.cell_Wh + ' Wh = ' + (M.E_NOM / 1000).toFixed(2) + ' kWh')
    + r('Usable window, ' + (M.DOD * 100).toFixed(0) + ' % depth', ((M.E_NOM - M.E_FLOOR) / 1000).toFixed(2) + ' kWh in the cells')
    + r('Usable at the bus, ' + (M.ETA_DIS * 100).toFixed(0) + ' % out', (M.BATT_WH / 1000).toFixed(2) + ' kWh')
    + r('In the cells now', S.ecell.toFixed(0) + ' Wh, ' + (soc * 100).toFixed(1) + ' %')
    + r('Usable left', S.wh.toFixed(0) + ' Wh, ' + (S.wh / M.BATT_WH * 100).toFixed(1) + ' %')
    + r('At the cells', (S.battW >= 0 ? '+' : '') + w(S.battW) + (S.battW > 0 ? ', ' + (M.ETA_CH * 100).toFixed(0) + ' % in' : ''))
    + r('Pack voltage, ' + M.SERIES + ' in series', (M.SERIES * cellV(soc)).toFixed(1) + ' V')
    + r('Charging', S.charging ? 'allowed, ' + c(M.CH_MIN_K) + ' to ' + c(M.CH_MAX_K) : S.chgWhy)
    + r('Capacity at this temperature', (S.cold * 100).toFixed(0) + ' %')
    + '<div class="sh">Thermal, warm box</div>'
    + r('Box and battery', c(S.tin))
    + r('Heat in: avionics, losses, heater', w(S.inboxW))
    + r('Out through the blanket', w(S.mliW))
    + r('Out through the pipes', S.sw ? w(S.pipeW) : 'switch open')
    + r('Radiator', c(S.trad))
    + r('Backup cooler', S.tec > 0 ? 'on, lifts ' + M.TEC_LIFT + ' W' : 'off, on at ' + c(M.TEC_ON_K))
    + r('Ground under the rover', S.tout.toFixed(0) + ' K')
    + '</div></div>'
    + '<p class="src">Rover: ' + esc(DESIGN.name) + '. Loads are itemized from the design and its parts list; efficiencies '
    + 'and set points marked assumed in the design file. The battery charges only inside its temperature '
    + 'limits, and the backup cooler and heaters draw from the same bus. Not modelled: cell temperature on the '
    + 'array, ageing, self shading by the mast, the string split, and the 3 percent yearly change in sun distance.</p>';
}

function bakeShade(sx, sy, z0, fine = true) {
  if (!fine) return blocked(sx, sy, z0, SUN_STEP_X, SUN_STEP_Y, SUN_RISE, 1.09) ? 0.045 : 1;
  return 0.045 + 0.955 * sunFrac(sx, sy, z0);
}

function psrE(sx, sy) {
  const a = M.PSR_ANG * DEG, dx = sx - M.PSR_CX, dy = sy - M.PSR_CY;
  const u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a);
  return Math.hypot(u / M.PSR_A, v / M.PSR_B);
}
function inPSR(sx, sy) { return psrE(sx, sy) < 1.0; }
// Distance along the planned path (route, then the leg into the PSR) and the DEM
// slope and its error at that point, from the site elevation profile.
function pathS(sx, sy) {
  if (sx <= M.ROUTE_LEN) return Math.max(0, sx);
  const lx = M.PSR_CX - M.ROUTE_LEN, ly = M.PSR_CY, L = Math.hypot(lx, ly);
  const t = Math.max(0, Math.min(L, ((sx - M.ROUTE_LEN) * lx + sy * ly) / L));
  return M.ROUTE_LEN + t;
}
function demAt(s) {
  const D = HF && HF.dem;
  if (!D) return null;
  let i = 0;
  while (i < D.s.length - 2 && D.s[i + 1] < s) i++;
  const t = Math.max(0, Math.min(1, (s - D.s[i]) / (D.s[i + 1] - D.s[i])));
  const L = (k) => D[k][i] + (D[k][i + 1] - D[k][i]) * t;
  return { slope: L('slope'), err: L('err'), elev: L('elev') };
}
// True shadow test: march toward the sun across the heightfield and see whether
// any terrain between here and the horizon blocks it. With the sun 4.5 deg up, a
// 5 m rim throws a shadow about 50 m long, which is what puts the PSR in the dark.
const shadowCache = new Map(), linkCache = new Map();
function inShadow(sx, sy) {
  const k = Math.round(sx * 4) + ',' + Math.round(sy * 4);
  let v = shadowCache.get(k);
  if (v === undefined) {
    v = blocked(sx, sy, terrainH(sx, -sy) + 0.3, SUN_STEP_X, SUN_STEP_Y, SUN_RISE, 1.05);
    if (shadowCache.size > 20000) shadowCache.clear();
    shadowCache.set(k, v);
  }
  return v;
}
// Direct to Earth line of sight from the antenna, 0.9 m up, over the real
// terrain toward Earth's computed position.
function earthInView(sx, sy) {
  const k = Math.round(sx * 4) + ',' + Math.round(sy * 4);
  let v = linkCache.get(k);
  if (v === undefined) {
    v = M.EARTH_EL > -0.5 && !blocked(sx, sy, terrainH(sx, -sy) + 0.9, EARTH_X, EARTH_Y, EARTH_RISE, 1.05);
    if (linkCache.size > 20000) linkCache.clear();
    linkCache.set(k, v);
  }
  return v;
}

// ---------------------------------------------------------------------------
// assets
// ---------------------------------------------------------------------------
let rover = null, lander = null;
let coreMesh = null, midMesh = null;
const hideInCapture = [];
const nodes = {};
const headlights = [];
const dustable = [];
const DUSTCOL = new THREE.Color(0.33, 0.30, 0.26);
let fill = null;

const loader = new GLTFLoader();
function b64buf(s) {
  const bin = atob(s), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b.buffer;
}
const parse = (b64) => new Promise((res, rej) =>
  loader.parse(b64buf(b64), '', res, rej));

// Deterministic hash noise, used for regolith shading and boulder placement.
function hash2(i, j) {
  let h = i * 374761393 + j * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

// The visible surface is built from the same heightfield the rover drives on,
// so what you see and what the wheels touch can never drift apart.
function buildTerrain() {
  const { nx, ny, step, x0, y0, h } = HF;
  const pos = new Float32Array(nx * ny * 3);
  const col = new Float32Array(nx * ny * 3);
  const uvs = new Float32Array(nx * ny * 2);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const k = (i * ny + j) * 3;
      pos[k] = x0 + i * step;
      pos[k + 1] = h[i * ny + j];
      pos[k + 2] = -(y0 + j * step);
      // regolith is dark and slightly mottled. Albedo near 0.12. Anchored to the
      // ground, so the pattern stays put when the patch is rebuilt elsewhere.
      const gi = i + Math.round(x0 / step), gj = j + Math.round(y0 / step);
      const n = 0.88 + 0.22 * hash2(gi, gj) + 0.13 * hash2(gi >> 2, gj >> 2);
      col[k] = 0.330 * n; col[k + 1] = 0.323 * n; col[k + 2] = 0.312 * n;
      const u = (i * ny + j) * 2;
      uvs[u] = pos[k] / 5.5;
      uvs[u + 1] = pos[k + 2] / 5.5;
    }
  }
  const shade = new Float32Array(nx * ny);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      shade[i * ny + j] = bakeShade(x0 + i * step, y0 + j * step,
        h[i * ny + j] + 0.05);
    }
  }

  const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let t = 0;
  for (let i = 0; i < nx - 1; i++) {
    for (let j = 0; j < ny - 1; j++) {
      const a = i * ny + j, b = (i + 1) * ny + j, c = i * ny + j + 1, d = (i + 1) * ny + j + 1;
      idx[t++] = a; idx[t++] = b; idx[t++] = d;
      idx[t++] = a; idx[t++] = d; idx[t++] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  BAKES.push({ grid: HF, attr: null, fn: (k) => bakeShade(HF.x0 + ((k / ny) | 0) * step, HF.y0 + (k % ny) * step, h[k] + 0.05), n: nx * ny, arr: shade });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
  BAKES[BAKES.length - 1].attr = g.attributes.aShade;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, lunarMaterial({
    map: regolith, normalScale: 0.60, bakedShade: true, tracks: true }));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  scene.add(mesh);
  coreMesh = mesh;

  // A marker on the PSR rim. The boundary matters to the player because the drill
  // sites have to be inside it and the comms link dies there.
  if (!EXPLORE) {
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const r = M.PSR_ANG * DEG, cu = Math.cos(a) * M.PSR_A, cv = Math.sin(a) * M.PSR_B;
      const sx = M.PSR_CX + cu * Math.cos(r) - cv * Math.sin(r);
      const sy = M.PSR_CY + cu * Math.sin(r) + cv * Math.cos(r);
      pts.push(new THREE.Vector3(sx, terrainH(sx, -sy) + 0.12, -sy));
    }
    const rg = new THREE.BufferGeometry().setFromPoints(pts);
    scene.add(new THREE.Line(rg, new THREE.LineBasicMaterial({
      color: 0x4a9fc8, transparent: true, opacity: 0.28 })));
    for (let i = 0; i < 96; i += 8) {
      const p = pts[i];
      if (Math.abs(p.z) < 4 || Math.hypot(p.x - 244.4, p.z - 4.0) < 4) continue;   // keep the path clear
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6),
        new THREE.MeshStandardMaterial({ color: 0x1a2430, emissive: 0x2a7aa8,
          emissiveIntensity: 0.45, roughness: 0.6 }));
      pole.position.set(p.x, p.y + 0.35, p.z);
      scene.add(pole);
    }
  }

  // rocks are streamed around the rover, see updateRockMeshes
}

// Coarse terrain out to 1.5 km. Without it the heightfield ends in a straight cut
// against the stars, which is the first thing that gives a scene away.
const BAKES = [];
// baked sunlight at any point, from whichever grid covers it
function shadeAt(sx, sy) {
  for (const b of BAKES) {
    const G = b.grid;
    const fi = (sx - G.x0) / G.step, fj = (sy - G.y0) / G.step;
    if (fi < 0 || fj < 0 || fi > G.nx - 1.001 || fj > G.ny - 1.001) continue;
    const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j, a = b.arr, ny = G.ny;
    return (a[i * ny + j] * (1 - u) + a[(i + 1) * ny + j] * u) * (1 - v)
      + (a[i * ny + j + 1] * (1 - u) + a[(i + 1) * ny + j + 1] * u) * v;
  }
  return 1;
}
function rebake() {
  for (const b of BAKES) {
    for (let k = 0; k < b.n; k++) b.arr[k] = b.fn(k);
    if (b.attr) b.attr.needsUpdate = true;
  }
}
function buildFarField(F, drawn, uvScale, order) {
  const n = F.nx || F.n, m = F.ny || F.n;
  const { step, x0, y0 } = F;
  const h = drawn || F.h;
  const pos = new Float32Array(n * m * 3);
  const uvs = new Float32Array(n * m * 2);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const k = (i * m + j) * 3;
      pos[k] = x0 + i * step;
      pos[k + 1] = h[i * m + j];
      pos[k + 2] = -(y0 + j * step);
      const u = (i * m + j) * 2;
      uvs[u] = pos[k] / uvScale;
      uvs[u + 1] = pos[k + 2] / uvScale;
    }
  }
  const shade = new Float32Array(n * m);
  // vertices pushed under a finer grid are never seen, so skip their bake
  BAKES.push({ grid: { x0, y0, step, nx: n, ny: m }, attr: null, n: n * m, arr: shade, fn: (k) => (h[k] < F.h[k] - 1
    ? 1 : bakeShade(x0 + ((k / m) | 0) * step, y0 + (k % m) * step, h[k] + 0.3, false)) });

  const idx = new Uint32Array((n - 1) * (m - 1) * 6);
  let t = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = (i + 1) * m + j;
      const c = i * m + j + 1, d = (i + 1) * m + j + 1;
      idx[t++] = a; idx[t++] = b; idx[t++] = d;
      idx[t++] = a; idx[t++] = d; idx[t++] = c;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));
  BAKES[BAKES.length - 1].attr = g.attributes.aShade;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mat = lunarMaterial({ map: regolith, normalScale: 0.48, vertexColors: false,
    bakedShade: true });
  mat.color = new THREE.Color(0.330, 0.323, 0.312);
  mat.polygonOffset = true; mat.polygonOffsetFactor = order; mat.polygonOffsetUnits = order * 2;
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = -order;
  scene.add(mesh);
  return mesh;
}


// ---------------------------------------------------------------------------
// route guide: the planned path drawn on the ground, waypoint beacons, and a
// distance and turn readout. G toggles it.
// ---------------------------------------------------------------------------
// Drill site 1 is 5 m inside the edge at 246.4 m, drill site 2 is the PSR
// centre at 251.4 m, and the rover recharges at the 200m Base.
// DEM: drill site 1 is the leg point 5 m inside the edge, site 2 the PSR centre
const SITES = [[244.37, -4.01], [247.38, -8.07]];
let PAD = [200, 0];
const siteDone = [false, false];
const guide = { on: true, paths: {}, sites: [], pad: null,
  uTime: { value: 0 }, uRover: { value: new THREE.Vector3() } };

const RIBBON_VS = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute float aDist;
  varying float vDist; varying float vAcross; varying vec3 vW;
  void main() {
    vDist = aDist; vAcross = uv.y;
    vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
    #include <logdepthbuf_vertex>
  }`;
const RIBBON_FS = `
  #include <logdepthbuf_pars_fragment>
  uniform float uTime, uLen, uOn, uFrom; uniform vec3 uColor, uRover;
  varying float vDist; varying float vAcross; varying vec3 vW;
  void main() {
    #include <logdepthbuf_fragment>
    float across = abs( vAcross - 0.5 ) * 2.0;
    float ch = fract( vDist / 1.8 - across * 0.55 - uTime * 0.5 );
    float chev = smoothstep( 0.0, 0.06, ch ) * ( 1.0 - smoothstep( 0.24, 0.32, ch ) );
    float edge = smoothstep( 0.80, 0.92, across ) * ( 1.0 - smoothstep( 0.96, 1.0, across ) );
    float d = distance( vW.xz, uRover.xz );
    float fade = ( 1.0 - smoothstep( 60.0, 150.0, d ) ) * smoothstep( 0.8, 2.6, d );
    float ends = smoothstep( 0.0, 2.5, vDist ) * ( 1.0 - smoothstep( uLen - 1.5, uLen, vDist ) );
    ends *= smoothstep( uFrom - 4.0, uFrom + 0.5, vDist );   // only the way ahead
    float a = ( chev * 0.80 + edge * 0.50 + 0.08 * ( 1.0 - across ) ) * fade * ends * uOn;
    gl_FragColor = vec4( uColor, a );
  }`;

function ribbon(pts, width, color) {
  const P = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.6));
    for (let k = 0; k < n; k++) P.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  P.push(pts[pts.length - 1]);
  const pos = [], uv = [], dist = [], idx = [];
  let acc = 0;
  for (let i = 0; i < P.length; i++) {
    const [x, y] = P[i];
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1];
    const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
    if (i > 0) acc += Math.hypot(x - P[i - 1][0], y - P[i - 1][1]);
    for (const sd of [-1, 1]) {
      const sx = x - ty * sd * width / 2, sy = y + tx * sd * width / 2;
      pos.push(sx, terrainH(sx, -sy) + 0.05, -sy);
      uv.push(acc, sd < 0 ? 0 : 1);
      dist.push(acc);
    }
    if (i < P.length - 1) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(dist, 1));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS,
    uniforms: { uTime: guide.uTime, uRover: guide.uRover, uLen: { value: acc }, uFrom: { value: -10 },
      uOn: { value: 0 }, uColor: { value: new THREE.Color(...color) } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.userData.samples = P.map((q, i) => [q[0], q[1], dist[i * 2]]);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

const PILLAR_FS = `
  #include <logdepthbuf_pars_fragment>
  uniform vec3 uColor; uniform float uA; varying vec2 vUv;
  void main() {
    #include <logdepthbuf_fragment>
    float a = pow( 1.0 - vUv.y, 1.7 ) * uA;
    gl_FragColor = vec4( uColor, a );
  }`;
const PILLAR_VS = `#include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 vUv; void main() { vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  #include <logdepthbuf_vertex>
  }`;

function beacon(sx, sy, color, height = 14) {
  const g = new THREE.Group();
  const col = { value: new THREE.Color(...color) };
  const a = { value: 0 };
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, height, 12, 1, true),
    new THREE.ShaderMaterial({ vertexShader: PILLAR_VS, fragmentShader: PILLAR_FS,
      uniforms: { uColor: col, uA: a }, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  pillar.position.y = height / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.74, 56),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), transparent: true,
      opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  g.add(pillar, ring);
  g.position.set(sx, terrainH(sx, -sy), -sy);
  g.renderOrder = 3;
  scene.add(g);
  return { g, col, a, ring, base: new THREE.Color(...color) };
}

function buildGuide() {
  // the plan recharges about 30 m outside the PSR, so put the stop at the first
  // sunlit ground back along the route from there
  for (let x = M.ROUTE_LEN - 30; x > 120; x -= 1) {
  }
  const CYAN = [0.38, 0.86, 1.35], AMBER = [1.45, 0.92, 0.32], GREEN = [0.45, 1.35, 0.62];
  guide.paths.out = ribbon([[6.5, 0], [M.ROUTE_LEN, 0], [SITES[0][0], SITES[0][1]]], 0.62, CYAN);
  guide.paths.sci = ribbon(SITES, 0.48, AMBER);
  guide.paths.back = ribbon([[SITES[1][0], SITES[1][1]], [M.ROUTE_LEN, 0], PAD], 0.62, GREEN);
  guide.sites = SITES.map(([x, y]) => beacon(x, y, AMBER));
  guide.pad = beacon(PAD[0], PAD[1], GREEN);
}

function nextTarget() {
  if (S.phase <= 3) {
    const i = siteDone.indexOf(false);
    if (i >= 0) return { name: 'Drill site ' + (i + 1), p: SITES[i], i };
  }
  if (S.phase >= 4 && S.phase < 6) return { name: '200m Base', p: PAD, pad: true };
  return null;
}

function updateGuide(now, dt) {
  if (!guide.paths.out) return;
  guide.uTime.value = now * 0.001;
  guide.uRover.value.copy(rover.position);
  const on = guide.on && S.running && !S.over ? 1 : 0;
  const ease = (u, v) => { u.value += (v - u.value) * Math.min(1, dt * 3); };
  ease(guide.paths.out.material.uniforms.uOn, on && S.phase <= 2 ? 1 : 0);
  ease(guide.paths.sci.material.uniforms.uOn, on && S.phase === 3 ? 1 : 0);
  ease(guide.paths.back.material.uniforms.uOn, on && S.phase >= 4 ? 1 : 0);
  // progress along each path is the nearest sample to the rover
  for (const key of ['out', 'sci', 'back']) {
    const pm = guide.paths[key];
    let best = 1e9, at = 0;
    for (const [x, y, d] of pm.userData.samples) {
      const e = (x - S.x) ** 2 + (y + S.z) ** 2;
      if (e < best) { best = e; at = d; }
    }
    // stay off the line and it shows the whole path again, so you can find it
    pm.material.uniforms.uFrom.value = best < 36 ? at : -10;
  }

  const tgt = nextTarget();
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
  guide.sites.forEach((b, i) => {
    const show = on && S.phase <= 3;
    const isNext = tgt && tgt.i === i;
    b.col.value.copy(siteDone[i] ? new THREE.Color(0.45, 1.35, 0.62) : b.base);
    const want = show ? (siteDone[i] ? 0.18 : isNext ? 0.75 : 0.32) : 0;
    b.a.value += (want - b.a.value) * Math.min(1, dt * 3);
    b.ring.material.opacity = b.a.value * (isNext ? 0.55 + 0.45 * pulse : 0.6);
    b.ring.material.color.copy(b.col.value);
  });
  const pw = on && S.phase >= 4 ? 0.75 : 0;
  guide.pad.a.value += (pw - guide.pad.a.value) * Math.min(1, dt * 3);
  guide.pad.ring.material.opacity = guide.pad.a.value * (0.55 + 0.45 * pulse);
}

function waypointText() {
  const tgt = nextTarget();
  if (!tgt || !guide.on) return '';
  const tx = tgt.p[0], tz = -tgt.p[1];
  const dx = tx - S.x, dz = tz - S.z;
  const d = Math.hypot(dx, dz);
  if (tgt.pad && d < 4.5) {
    // rear to the sun: face away from it
    const ideal = Math.atan2(-sunDir.z, -sunDir.x);
    let e = (ideal - S.yaw) / DEG;
    e = ((e + 540) % 360) - 180;
    if (S.panels > 0.98) return 'At the recharge stop. Panels out, hold until 98 percent';
    if (Math.abs(e) < 12) return 'At the recharge stop. Rear is to the sun, press E';
    return 'At the recharge stop. Turn ' + Math.abs(e).toFixed(0) + ' deg '
      + (e > 0 ? 'right' : 'left') + ' to put the rear to the sun';
  }
  if (tgt.i !== undefined && d < 2.0) return tgt.name + ' reached. Stop and press R';
  let b = (Math.atan2(dz, dx) - S.yaw) / DEG;
  b = ((b + 540) % 360) - 180;
  const turn = Math.abs(b) < 6 ? 'ahead' : Math.abs(b).toFixed(0) + ' deg ' + (b > 0 ? 'right' : 'left');
  return tgt.name + '  ·  ' + d.toFixed(0) + ' m  ·  ' + turn;
}

async function boot() {
  const msg = $('loadMsg');
  if (EXPLORE) {
    msg.textContent = 'loading the sun and Earth table';
    const [E, V, NM] = await Promise.all([fetch('./assets/moon/ephem.json').then((r) => r.json()),
      fetch('./assets/moon/visits.json').then((r) => r.json()).catch(() => ({ v: [] })),
      fetch('./assets/moon/names.json').then((r) => r.json()).catch(() => ({ f: [] }))]);
    TABLE = E; VISITS = V.v || []; NAMES = NM;
    HMOVE = keepClear(SITE, VISITS);
    TIME.live = !SITE.t; TIME.t0 = SITE.t || Date.now();
    if (!inTable(E, TIME.t0)) { TIME.live = false; TIME.t0 = Date.UTC(2029, 2, 21, 12); }
    XS = await buildSite({ lat: SITE.lat, lon: SITE.lon, ephem: E, t: hoursAt(E, TIME.t0) }, (m) => { msg.textContent = m; });
    XS.E = E; XS.name = SITE.name;
    HF = XS.HF; FAR = XS.FAR; ELEV0 = XS.e0;
    ROUTE_AZ = 90;
    M.ROCK_K = XS.rock.k;
    setEphem(XS.eph);
  } else {
    msg.textContent = 'loading terrain';
    HF = await (await fetch('./assets/heightfield.json')).json();
    FAR = await (await fetch('./assets/farfield.json')).json();
    // heights ship as whole centimetres
    const cm = (a) => Float32Array.from(a, (v) => v / 100);
    HF.h = cm(HF.h); HF.mid.h = cm(HF.mid.h); HF.mid.hd = cm(HF.mid.hd);
    FAR.h = cm(FAR.h); FAR.nx = FAR.ny = FAR.n;
    TABLE = await (await fetch('./assets/moon/ephem.json')).json();
    setEphem(HF.ephem[0]);
    nowOption();
  }

  msg.textContent = 'generating regolith';
  regolith = makeRegolithMap(1024, 3);
  foil = makeFoilMap(512, 5);

  msg.textContent = 'building surface';
  buildTerrain();

  msg.textContent = EXPLORE ? 'building 4 km of terrain' : 'building 4 km of LOLA terrain';
  midMesh = buildFarField(HF.mid, HF.mid.hd, 9, 1);
  msg.textContent = 'building the horizon, 20 km out';
  const farMesh = buildFarField(FAR, null, 60, 2);
  msg.textContent = 'tracing sunlight over the terrain';
  await new Promise((r) => setTimeout(r, 0));
  rebake();
  if (!EXPLORE) buildGuide();

  if (EXPLORE && VISITS.length) {
    msg.textContent = 'placing the hardware already on the Moon';
    HERITAGE = addHeritage({ THREE, scene, XS, terrainH: drawnH, visits: VISITS });
  }
  if (EXPLORE && $('mm')) {
    MINI = createMinimap({ root: $('mm'), XS, grids: () => [HF, HF.mid, FAR], heritage: HERITAGE,
      visits: VISITS, names: NAMES, lander: [-2.4, 3.6] });
    addEventListener('resize', layoutMini);
  }
  msg.textContent = 'seeding the rock field';
  makeRocks();
  buildRockMeshes();
  // explore: mare is darker than the highland ground the mission is drawn for
  if (EXPLORE && XS.albedo && XS.albedo.tint !== 1) {
    const t = XS.albedo.tint;
    for (const o of [coreMesh, midMesh, farMesh]) if (o) o.material.color.multiplyScalar(t);
    const seen = new Set();
    for (const r of rockMeshes) if (!seen.has(r.material)) { seen.add(r.material); r.material.color.multiplyScalar(t); }
  }
  msg.textContent = 'loading rover';
  const gr = await parse(ROVER_GLB);
  rover = gr.scene;
  rover.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    nodes[o.name] = o;
  });
  // In the model the instrument bay plate and its lens rings sit exactly in the
  // plane of the bay frame (x = 0.669 m), so the two surfaces fight over the
  // same depth and the front of the rover shimmers. Stand them 1.5 and 3 mm proud.
  if (nodes.BayFace) nodes.BayFace.position.x += 0.0015;
  if (nodes.ApertureRings) nodes.ApertureRings.position.x += 0.003;
  // The model is the Prism rover as built in Blender: 1.30 x 1.08 x 0.40 m
  // chassis, 150 x 130 mm wheels, 0.15 m clearance, 1.26 m track, 0.92 m
  // wheelbase. It is stretched to the design: the body to its chassis size and
  // clearance, the wheels to their size, and the wheels, beams and panels moved
  // to the track and wheelbase. Prism only lifts the body 25 mm.
  {
    const sx = M.BODY_L / MODEL.L, sz = M.BODY_W / MODEL.W, sy = M.BODY_H / MODEL.H;
    const ws = M.WHEEL_R / MODEL.R, wz = M.WHEEL_W / MODEL.WW;
    const pane = (M.CELLS * M.CELL_A) / (128 * 0.0032);
    for (const o of (nodes.Rover || rover).children) {
      const n = o.name;
      if (n.startsWith('Wheel_') || n.startsWith('Arm_')) {
        if (n.startsWith('Wheel_')) { o.scale.x *= ws; o.scale.y *= ws; o.scale.z *= wz; }
        o.position.z = Math.sign(o.position.z) * M.TRACK / 2;
        continue;
      }
      if (n.startsWith('Beam_')) {
        o.scale.x *= M.WHEELBASE / MODEL.WB;
        o.position.z = Math.sign(o.position.z) * (M.TRACK / 2 - MODEL.BEAM_IN);
        o.position.y = PIVOT_Y;
        continue;
      }
      o.position.x *= sx; o.position.z *= sz;
      if (n.startsWith('WingMount_')) {
        // A wing keeps its cell face 60 mm above the wheel crown, so it rises
        // with the wheel size, and its panel stretches to the cell area on the
        // design. The hinge, lug and actuator keep their size.
        o.position.y = 2 * M.WHEEL_R + (o.position.y - 2 * MODEL.R);
        const hinge = o.children.find((c) => c.name.startsWith('Hinge_'));
        if (hinge) for (const ch of hinge.children) {
          if (ch.name.startsWith('Knuckles_') || ch.name.startsWith('Brush_')) continue;
          ch.scale.x *= pane;
        }
        PANE = pane;
        continue;
      }
      o.position.y = M.CLEAR + (o.position.y - MODEL.CLEAR) * sy;
      o.scale.x *= sx; o.scale.y *= sy; o.scale.z *= sz;
    }
  }
  scene.add(rover);

  // surface detail on the built hardware, and the dust that will settle on it
  rover.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mt = o.material;
    if (mt.userData.tuned) return;
    mt.userData.tuned = true;
    if (mt.name === 'MLI') {
      mt.normalMap = foil;
      mt.normalScale = new THREE.Vector2(0.85, 0.85);
      mt.roughness = 0.42;
      mt.color.multiplyScalar(0.86);
      foil.repeat.set(3, 3);
    } else if (mt.name === 'Body' || mt.name === 'Body2' || mt.name === 'Radiator') {
      mt.normalMap = foil;
      mt.normalScale = new THREE.Vector2(0.10, 0.10);
      mt.color.multiplyScalar(0.84);
    }
    if (!mt.emissive || mt.emissive.getHex() === 0) {
      mt.userData.base = mt.color.clone();
      dustable.push(mt);
    }
    applySunVisibility(mt);
  });
  // each cell column gets its own material, so its dust can differ from its neighbours'
  for (let k = 0; k < 2; k++) for (let i = 0; i < WING.COLS; i++) {
    const m = nodes['Cells_' + 'LR'[k] + '_' + String(i).padStart(2, '0')];
    if (!m) continue;
    const c = m.material.clone();
    c.userData = { tuned: true, base: (m.material.userData.base || m.material.color).clone() };
    applySunVisibility(c);
    m.material = c;
    cellMats[k].push(c);
  }
  poseWings();

  // Two Sierra Space LED lights on the front of the chassis, offset from the
  // lenses to limit dust backscatter. 4.3 W each. The beam angle is not
  // published, 76 deg full is used here (TBR).
  for (const tag of ['L', 'R']) {
    const sp = new THREE.SpotLight(0xfff2dd, 0, 26, 38 * DEG, 0.70, 1.30);
    sp.castShadow = true;
    sp.shadow.mapSize.set(1024, 1024);
    sp.shadow.camera.near = 0.08;
    sp.shadow.camera.far = 26;
    sp.shadow.bias = -0.0004;
    sp.shadow.normalBias = 0.02;
    sp.position.set(0.02, 0, 0);
    sp.target.position.set(4.0, -0.9, 0);
    nodes['LightMount_' + tag].add(sp, sp.target);
    headlights.push(sp);
  }
  // Contact occlusion. Skylight is blocked where the wheels meet the ground and
  // under the belly, so the rover sits in the regolith instead of hovering over it.
  {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    const mk = (x, z, sx, sz, op) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: op, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -4 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.035, z);
      m.scale.set(sx, sz, 1);
      m.renderOrder = 1;
      rover.add(m);
    };
    mk(0, 0, 1.75 * M.BODY_L / MODEL.L, 1.55 * M.TRACK / MODEL.TRACK, 0.55);
    for (const fx of [1, -1]) for (const fz of [1, -1]) {
      mk(fx * M.WHEELBASE / 2, fz * M.TRACK / 2, 0.30 * M.WHEEL_R / MODEL.R, 0.24 * M.WHEEL_W / MODEL.WW, 0.85);
    }
  }
  // a little bounce off the lit regolith, so the rover is readable in the dark
  fill = new THREE.PointLight(0xcfd8e6, 0, 4.5, 1.8);
  fill.position.set(0.05, 0.22 + BODY_LIFT, 0);
  rover.add(fill);

  msg.textContent = 'loading lander';
  const gl = await parse(LANDER_GLB);
  lander = gl.scene;
  lander.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  lander.position.set(-2.4, terrainH(-2.4, -3.6), -3.6);
  lander.rotation.y = -0.22;
  scene.add(lander);

  // start at the foot of the ramp, nose down route, clear of the lander bus so the
  // chase camera is not sitting inside it
  S.x = 4.2; S.z = 0; S.yaw = 0;
  placeRover(true);

  POST = buildComposer(renderer, scene, camera);
  OPS = createOps(renderer, scene);
  // overlays the real sensor would never record: guide ribbons and beacons
  // (additive), the star field, and the sun halo sprite
  scene.traverse((o) => {
    const m = o.material;
    if (!m || o === dustPts) return;
    if (o.isSprite || o.isLine || m.blending === THREE.AdditiveBlending ||
        (o.isPoints && m.sizeAttenuation === false)) hideInCapture.push(o);
  });

  msg.textContent = EXPLORE ? '' : isPrism(DESIGN) ? 'One PSR trip at Nobile Rim 2 with the Prism rover'
    : 'One PSR trip at Nobile Rim 2 with ' + DESIGN.name;
  if (EXPLORE) siteBrief();
  $('go').disabled = false;
}

// ---------------------------------------------------------------------------
// rover placement: four wheel contact, plane fit for pitch and roll
// ---------------------------------------------------------------------------
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
let _dt = 0;
// ---------------------------------------------------------------------------
// rocks: contact, suspension and clearance
// ---------------------------------------------------------------------------
let ROCKS = null;
function makeRocks() {
  const keep = HERITAGE ? HERITAGE.hard : [];
  ROCKS = createRocks({ k: M.ROCK_K, terrainH,
    // the lander chose a clear spot; nothing is placed under its legs, nor
    // under any hardware already on the ground
    exclude: (sx, sy, D) => sx * sx + sy * sy < 49
      || keep.some((o) => (sx - o.x) ** 2 + (sy + o.z) ** 2 < (o.r + 0.6 + D) ** 2) });
  rockFrom = null;
}
// Rock meshes are streamed: every rock 4 cm and up within 30 m of the rover,
// and rocks 20 cm and up out to 170 m. Each one is the same shape the wheels hit.
const rockMeshes = [];
let rockFrom = null;
function buildRockMeshes() {
  const geos = rockGeometries();
  // fresh rock faces are a little brighter than the weathered soil around them;
  // the subangular and blocky shapes are drawn with flat facets
  const mats = [false, true, true].map((flat) => applyInstanceSun(applyLunarDiffuse(new THREE.MeshStandardMaterial({
    color: 0x7d776f, roughness: 0.94, metalness: 0.0, flatShading: flat }), 0.80, 0.55)));
  for (const [v, g] of geos.entries()) {
    const m = new THREE.InstancedMesh(g, mats[v], 7000);
    m.castShadow = true; m.receiveShadow = true;
    m.count = 0; m.frustumCulled = false;
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(7000 * 3), 3);
    scene.add(m);
    rockMeshes.push(m);
  }
}
const _rm = new THREE.Matrix4(), _rq = new THREE.Quaternion(), _rs = new THREE.Vector3(), _rp = new THREE.Vector3();
const _ry = new THREE.Vector3(0, 1, 0), _rc = new THREE.Color();
const ROCK_SLOT = new Map();     // rock id -> [shape, instance] as drawn now
function updateRockMeshes(force) {
  if (!ROCKS || !rockMeshes.length) return;
  const sx = S.x, sy = -S.z;
  if (!force && rockFrom && Math.hypot(sx - rockFrom[0], sy - rockFrom[1]) < 4) return;
  rockFrom = [sx, sy];
  // In a dense field (a fresh crater floor can run past 5 percent cover) the
  // smallest rocks are drawn closer in and the mid sizes out to 60 m, nearest
  // first, so the rocks under and around the wheels are always on screen.
  const dense = ROCKS.k > 0.02;
  const r1 = dense ? 15 : 30, r2 = dense ? 60 : (COARSE ? 110 : 170);
  const d2 = (r) => (r.sx - sx) ** 2 + (r.sy - sy) ** 2;
  const near = ROCKS.near(sx, sy, 30, 0.04, []).filter((r) => r.D >= 0.1 || d2(r) <= r1 * r1);
  const far = ROCKS.near(sx, sy, 170, 0.2, []).filter((r) => d2(r) > 900 && (r.D >= 0.5 || d2(r) <= r2 * r2));
  let list = near.concat(far);
  const cap = COARSE ? 7000 : 20000;
  if (list.length > cap) { list.sort((a, b) => d2(a) - d2(b)); list.length = cap; }
  const counts = [0, 0, 0];
  ROCK_SLOT.clear();
  for (const r of list) {
    const m = rockMeshes[r.v], i = counts[r.v];
    if (i >= 7000) continue;
    _rp.set(r.sx, r.z, -r.sy);
    if (r.q) _rq.set(r.q[0], r.q[1], r.q[2], r.q[3]); else _rq.setFromAxisAngle(_ry, r.rot);
    ROCK_SLOT.set(r.id, [r.v, i]);
    _rs.set(r.a, r.h, r.b);
    _rm.compose(_rp, _rq, _rs);
    m.setMatrixAt(i, _rm);
    // red: sun visibility from the terrain bake; green: albedo spread of +/- 14 %
    const sh = shadeAt(r.sx, r.sy + 0.0);
    const u = Math.abs(Math.sin(r.sx * 12.9898 + r.sy * 78.233) * 43758.5453) % 1;
    _rc.setRGB(sh, 0.86 + 0.28 * u, 0);
    m.setColorAt(i, _rc);
    counts[r.v]++;
  }
  rockMeshes.forEach((m, v) => {
    m.count = counts[v];
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  });
  S.rocksDrawn = counts[0] + counts[1] + counts[2];
}

// ---------------------------------------------------------------------------
// soil physics: the wheels press tracks into deformable regolith and push or
// press the rocks they meet. A Rust core (WebAssembly) runs a soil contact
// model (Bekker and Wong pressure, Janosi shear, plastic sinkage kept as the
// track, berms beside it) and rigid body rocks; this simulator still drives
// the rover, and the core follows its wheels.
// ---------------------------------------------------------------------------
let SOIL = null, TRACKS = null, soilRocks = null, soilTried = false, soilRockT = 0, soilPoseT = 0, soilCompressed = false;
function prismToml() {
  const hw = M.TRACK / 2, hl = M.WHEELBASE / 2, R = M.WHEEL_R, piv = M.CLEAR + 0.045;
  const by = hw - MODEL.BEAM_IN, wm = 2.0, bm = 5.0, cm = Math.max(20, M.MASS - 4 * wm - 2 * bm);
  const f = (v) => Number(v).toFixed(4);
  const link = (n, y) => `[[link]]\nname = "${n}"\nparent = "chassis"\npivot_m = [0.0, ${f(y)}, ${f(piv)}]\naxis = [0.0, 1.0, 0.0]\n`
    + `mass_kg = ${f(bm)}\nsize_m = [${f(2 * hl)}, 0.04, 0.05]\ncenter_m = [0.0, ${f(y)}, ${f(piv - 0.03)}]\nlimit_deg = [-30.0, 30.0]\n`;
  const wheel = (n, p, x, y) => `[[wheel]]\nname = "${n}"\nparent = "${p}"\naxle_m = [${f(x)}, ${f(y)}, ${f(R)}]\n`
    + `radius_m = ${f(R)}\nwidth_m = ${f(M.WHEEL_W)}\nmass_kg = ${f(wm)}\n`;
  return `name = "${(DESIGN.name || 'Prism').replace(/"/g, '')}"\n[drive]\nmax_speed_mps = ${f(M.SPEED)}\nmax_turn_dps = ${f(M.TURN)}\n`
    + `max_torque_nm = ${f(Math.max(1, M.GEAR_TQ))}\n[chassis]\nmass_kg = ${f(cm)}\nsize_m = [${f(M.BODY_L)}, ${f(M.BODY_W)}, ${f(M.BODY_H)}]\n`
    + `center_m = [0.0, 0.0, ${f(M.CLEAR + M.BODY_H / 2)}]\n` + link('beam_L', by) + link('beam_R', -by)
    + `[[differential]]\nlinks = ["beam_L", "beam_R"]\nstiffness_nm_per_rad = 3000.0\ndamping_nms_per_rad = 80.0\n`
    + wheel('FL', 'beam_L', hl, hw) + wheel('FR', 'beam_R', hl, -hw) + wheel('RL', 'beam_L', -hl, hw) + wheel('RR', 'beam_R', -hl, -hw);
}
async function startSoil() {
  soilTried = true;
  try {
    const j = await (await fetch('assets/core.json')).json();
    const bin = atob(j.wasm_b64), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const site = { start: { x: S.x, y: -S.z, heading_deg: 90, utc: '2029-03-21T12:00:00Z' } };
    SOIL = await Core.load(bytes, (x, y) => terrainH(x, -y), site, null, prismToml(), S.x, -S.z, 90);
    SINK = SOIL.hostMode();
    soilRocks = ROCKS;
    TRACKS = new Tracks(renderer, SOIL, COARSE ? 512 : 1024);
    trackUniforms.uTrack.value = TRACKS.tex;
    trackUniforms.uTrackN.value = TRACKS.n;
    trackUniforms.uTrackWin.value = TRACKS.win;
    placeRover(true);
  } catch (e) {
    console.warn('soil physics off: ' + (e && e.message ? e.message : e));
    SOIL = null;
  }
}
// a new site or a new rover design: start the soil again
function resetSoil() {
  if (!SOIL) return;
  try {
    SOIL.reset(S.x, -S.z, 90, null, prismToml());
    SINK = SOIL.hostMode();
    soilRocks = ROCKS;
    TRACKS.ti0 = null;
  } catch (e) { console.warn('soil reset: ' + e.message); }
}
// after the frame's simulation steps: move the core's rover to where this one is
function soilTick(simDt) {
  if (!SOIL || !rover || !S.wc[0] || S.wc[0].px === undefined) return;
  if (soilRocks !== ROCKS) resetSoil();
  const p = [S.x, -S.z, S.yTarget + SINK, -S.yaw, S.pitch, S.roll, -(S.beamL || 0), -(S.beamR || 0)];
  for (const w of S.wc) p.push(w.px, -w.pz, w.zc);
  // physics in real time up to 80 steps a frame; faster time rates compress it,
  // and past four times the rocks are left alone so they are never thrown
  let n = Math.round(simDt / SOIL.dt);
  if (n < 1) return;
  soilCompressed = n > 320;
  n = Math.min(80, n);
  SOIL.kin(p, n);
  soilRockT -= simDt;
  if (soilRockT <= 0 && ROCKS) {
    soilRockT = 0.25;
    const list = soilCompressed ? [] : ROCKS.near(S.x, -S.z, 2.4, 0.04, []).map((r) => ({ id: r.id, x: r.sx, y: r.sy, z: r.z, a: r.a, b: r.b, h: r.h, rot: r.rot, n: N_SHAPE[r.v] }));
    SOIL.hostRocks(list);
  }
  soilPoseT -= simDt;
  if (soilPoseT <= 0) {
    soilPoseT = 0.1;
    let touched = false;
    for (const m of SOIL.rocks()) {
      if (!m.id.startsWith('h')) continue;
      const r = ROCKS.move(Number(m.id.slice(1)), m.pos, m.quat);
      const slot = r && ROCK_SLOT.get(r.id);
      if (!slot) continue;
      _rp.set(r.sx, r.z, -r.sy);
      _rq.set(r.q[0], r.q[1], r.q[2], r.q[3]);
      _rs.set(r.a, r.h, r.b);
      _rm.compose(_rp, _rq, _rs);
      rockMeshes[slot[0]].setMatrixAt(slot[1], _rm);
      rockMeshes[slot[0]].instanceMatrix.needsUpdate = true;
      touched = true;
    }
    if (touched) renderer.shadowMap.needsUpdate = true;
  }
  TRACKS.update(S.x, -S.z);
  trackUniforms.uSunW.value.copy(sun.position).sub(sun.target.position).normalize();
}

// Run log: one row every 5 mission seconds, saved as CSV with K or from the
// end screen, so a drive can be analysed afterwards.
const RUNLOG = [];
let logNext = 0;
function logRun() {
  if (S.t < logNext) return;
  logNext = S.t + 5;
  const sx = S.x, sy = -S.z;
  RUNLOG.push([S.t.toFixed(1), sx.toFixed(2), sy.toFixed(2), (EXPLORE ? Math.hypot(sx, sy) : pathS(sx, sy)).toFixed(2),
    (ELEV0 + terrainH(sx, -sy)).toFixed(2), S.speed.toFixed(3),
    (S.pitch / DEG).toFixed(2), (S.roll / DEG).toFixed(2), (S.slip * 100).toFixed(1),
    S.wheelTq.toFixed(2), (S.rockUnder * 100).toFixed(1), (S.minClear * 100).toFixed(1),
    S.blocked || '', (S.wh / M.BATT_WH * 100).toFixed(2), S.arrayW.toFixed(1), S.loadW.toFixed(1),
    S.link, inShadow(sx, sy) ? 1 : 0, S.tin.toFixed(1), S.drillDepth.toFixed(3), S.analysed]);
}
function saveRunLog() {
  const head = 'mission_s,x_m,y_m,path_m,elev_m,speed_mps,pitch_deg,roll_deg,slip_pct,wheel_torque_Nm,'
    + 'rock_under_wheel_cm,belly_clearance_cm,blocked,soc_pct,array_W,load_W,link,in_shadow,'
    + 'internal_K,drill_depth_m,holes_analysed';
  const csv = head + '\n' + RUNLOG.map((r) => r.join(',')).join('\n') + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'prism_run_log_trip' + TRIP.n + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}
const surfH = (sx, sy) => (ROCKS ? ROCKS.surfH(sx, sy) : terrainH(sx, -sy));
const CONTACT_ANG = [];
for (let a = -85; a <= 85; a += 8.5) CONTACT_ANG.push(a * DEG);
const WHEELS = [['FL', 1, -1], ['FR', 1, 1], ['RL', -1, -1], ['RR', -1, 1]];
const PIVOT_Y = M.CLEAR + 0.045, BEAM_Z = 0.556;
// the Blender model's own dimensions, which the design is scaled from
const MODEL = { L: 1.30, W: 1.08, H: 0.40, CLEAR: 0.15, R: 0.075, WW: 0.13, WB: 0.92, TRACK: 1.26, BEAM_IN: 0.074 };
const BODY_LIFT = M.CLEAR - MODEL.CLEAR;
// Wheel centre height over terrain and rocks: the highest point the 100 mm radius wheel
// can rest on, found across its width and around its front and back. The
// contact angle says where on the wheel the load is carried: 0 straight down,
// near 90 a rock face at axle height.
// Wheel centre height and contact angle: the highest point the wheel rim must
// clear, over 21 angles across the rim and 3 lines across the 130 mm tread,
// then refined to about 2 deg around the best angle.
const FINE_ANG = [-6.4, -4.25, -2.1, 2.1, 4.25, 6.4].map((d) => d * DEG);
function wheelContact(wx, wz, fx, fz, rx, rz, out) {
  const R = M.WHEEL_R;
  let best = -1e9, bestA = 0, bestY = 0, rock = null;
  const probe = (a, wy) => {
    const dx = R * Math.sin(a);
    const z = surfH(wx + fx * dx + rx * wy, -(wz + fz * dx + rz * wy)) + R * Math.cos(a);
    if (z > best + 1e-6 || (Math.abs(z - best) < 1e-6 && Math.abs(a) < Math.abs(bestA))) {
      best = z; bestA = a; bestY = wy; rock = ROCKS ? ROCKS.hit.rock : null;
    }
  };
  for (const wy of [-0.05, 0, 0.05]) for (const a of CONTACT_ANG) probe(a, wy);
  if (Math.abs(bestA) > 1e-3) {
    const a0 = bestA, y0 = bestY;
    for (const da of FINE_ANG) if (Math.abs(a0 + da) < 89 * DEG) probe(a0 + da, y0);
  }
  out.zc = best; out.ang = bestA; out.rock = rock;
  return out;
}
const _wc = { zc: 0, ang: 0, rock: null };
S.wc = WHEELS.map(() => ({ zc: 0, ang: 0, rock: null }));
S.bellyPen = -1; S.bellyX = 0; S.minClear = M.CLEAR; S.rockUnder = 0;

function placeRover(snap) {
  const c = Math.cos(S.yaw), s = Math.sin(S.yaw);
  const fx = c, fz = s, rx = -s, rz = c;
  const hw = M.TRACK / 2, hl = M.WHEELBASE / 2;
  WHEELS.forEach(([t, fwd, side], k) => {
    const wx = S.x + fwd * hl * c - side * hw * s;
    const wz = S.z + fwd * hl * s + side * hw * c;
    const w = S.wc[k], z0 = w.zc, x0 = w.px, q0 = w.pz;
    wheelContact(wx, wz, fx, fz, rx, rz, w);
    w.onset = w.ang;
    // The wheel rose more than 3 mm in one step: find where along the step it
    // first touched, because the contact is steepest at first touch and that
    // is the angle that decides whether it can climb.
    if (!snap && x0 !== undefined && w.zc - z0 > 0.003) {
      let lo = 0, hi = 1;
      for (let it = 0; it < 7; it++) {
        const m = (lo + hi) / 2;
        wheelContact(x0 + (wx - x0) * m, q0 + (wz - q0) * m, fx, fz, rx, rz, _wc);
        if (_wc.zc > z0 + 0.0015) hi = m; else lo = m;
      }
      wheelContact(x0 + (wx - x0) * hi, q0 + (wz - q0) * hi, fx, fz, rx, rz, _wc);
      w.onset = _wc.ang;
    }
    w.px = wx; w.pz = wz;
  });
  const [FL, FR, RL, RR] = S.wc;
  // Walking beams: each side's beam carries its two wheels and pivots on the
  // body. The equalizer makes the body take the mean of the two beam angles, so
  // all four wheels stay loaded and a rock under one wheel tilts the body half
  // as much as a rigid chassis would.
  const aL = Math.atan((FL.zc - RL.zc) / M.WHEELBASE), aR = Math.atan((FR.zc - RR.zc) / M.WHEELBASE);
  const mL = (FL.zc + RL.zc) / 2, mR = (FR.zc + RR.zc) / 2;
  S.pitch = (aL + aR) / 2;
  S.roll = Math.atan((mL - mR) / M.TRACK);
  S.slope = Math.atan(Math.hypot(Math.tan(S.pitch), Math.tan(S.roll))) / DEG;
  S.beamL = aL - S.pitch; S.beamR = aR - S.pitch;
  S.yTarget = (mL + mR) / 2 - M.WHEEL_R - SINK;
  S.rockUnder = 0;
  for (const w of S.wc) if (w.rock) S.rockUnder = Math.max(S.rockUnder, w.rock.h);

  // Chassis and beam undersides, at the belly clearance. A rock taller than the clearance
  // between the wheels strikes the belly.
  let pen = -1, penX = 0, penRock = null;
  const sp = Math.sin(S.pitch), sr = Math.sin(S.roll);
  const bx = M.BODY_L / 2 - 0.03, bz = M.TRACK / 2 - MODEL.BEAM_IN;
  for (const fx of [-1, -0.66, -0.33, 0, 0.33, 0.66, 1]) {
    for (const fz of [-1, -0.49, 0, 0.49, 1]) {
      const lx = fx * bx, lz = fz * bz;
      const wx = S.x + lx * c - lz * s, wz = S.z + lx * s + lz * c;
      const bottom = S.yTarget + M.CLEAR + lx * sp - lz * sr;
      const p = surfH(wx, -wz) - bottom;
      if (p > pen) { pen = p; penX = lx; penRock = ROCKS ? ROCKS.hit.rock : null; }
    }
  }
  S.bellyPen = pen; S.bellyX = penX; S.minClear = -pen; S.bellyRock = penRock;

  rover.position.x = S.x;
  rover.position.z = S.z;
  if (snap) { pose.y = S.yTarget; pose.pitch = S.pitch; pose.roll = S.roll; pose.bL = S.beamL; pose.bR = S.beamR; }
  applyPose();

  // wheels roll with ground speed
  const spin = (S.speed * (snap ? 0 : 1)) / M.WHEEL_R;
  for (const t of ['FL', 'FR', 'RL', 'RR']) nodes['Wheel_' + t].rotation.z -= spin * _dt;
}

// The wings as the mechanism has them: hinge angle, the actuator turning about
// its body pin and its nut tube sliding out, the brush along its rails and the
// strip lifted on the return.
function poseWings() {
  for (let k = 0; k < 2; k++) {
    const t = 'LR'[k], sy = k ? -1 : 1, w = WINGS.w[k];
    const h = nodes['Hinge_' + t], a = nodes['Act_' + t], rod = nodes['ActRod_' + t];
    const b = nodes['Brush_' + t], st = nodes['BrushStrip_' + t];
    if (!h) continue;
    h.rotation.set(0, sy * w.th, 0);
    const lk = linkage(w.th);
    if (a) a.rotation.set(0, sy * lk.heading, 0);
    if (rod) rod.position.x = lk.L;
    if (b) b.position.x = (WING.HOME + w.s) * PANE;
    if (st) st.position.z = -sy * w.lift;
  }
}

// Swing each beam and carry its wheels and drive units with it.
function poseBeams() {
  for (const [side, b] of [['L', pose.bL], ['R', pose.bR]]) {
    const beam = nodes['Beam_' + side];
    if (beam) beam.rotation.z = b;
    const cb = Math.cos(b), sb = Math.sin(b);
    for (const f of ['F', 'R']) {
      const t = f + side;
      const x0 = (f === 'F' ? 1 : -1) * M.WHEELBASE / 2, y0 = M.WHEEL_R - PIVOT_Y;
      const x = x0 * cb - y0 * sb, y = PIVOT_Y + x0 * sb + y0 * cb;
      for (const nm of ['Wheel_', 'Arm_']) {
        const o = nodes[nm + t];
        if (o) { o.position.x = x; o.position.y = y; }
      }
    }
  }
}

// What a wheel contact costs the drive, and whether it can be climbed at all.
// For a driven wheel against an edge at contact angle th, with the other three
// wheels pushing with force P, quasi static balance needs a wheel to rock
// friction of tan(th - atan(p)), p = P / wheel load. So the wheel climbs while
// th <= atan(mu) + atan(p). The extra push the edge asks of the other wheels is
// wheel load x tan(th - atan(mu)).
// Each wheel is checked in the direction it is actually rolling: with skid
// steering, a turn in place drives one side forward and the other side back.
// turnW is that extra wheel speed, m/s, positive for the right side forward.
function climbState(dir, turnW = 0, moving = false) {
  const W = M.MASS * M.G, Ww = W / 4;
  const grade = Math.sin(S.pitch) * dir;
  const P = 3 * Ww * (M.MU * Math.cos(S.slope * DEG) - M.CRR) - W * Math.max(0, grade);
  const p = Math.max(0, P / Ww);
  let force = 0, worst = null;
  S.wc.forEach((w, k) => {
    const v = (moving ? S.speed : dir * 0.05) + WHEELS[k][2] * turnW;
    if (Math.abs(v) < 1e-5) return;
    const sg = Math.sign(v), on = w.onset ?? w.ang;
    const th = (sg > 0 ? Math.max(w.ang, on) : Math.min(w.ang, on)) * sg;
    if (th <= 0) return;
    const mu = w.rock ? M.MU_ROCK : M.MU;
    const lim = Math.atan(mu) + Math.atan(p);
    if (th > Math.atan(mu)) force += Ww * Math.tan(Math.min(th, 1.5) - Math.atan(mu));
    if (th > lim && (!worst || th - lim > worst.over)) {
      worst = { k, th, lim, over: th - lim, h: w.rock ? w.rock.h : 0 };
    }
  });
  return { force, blocked: worst };
}

// The visible pose is eased in real time, so the body settles over the terrain
// instead of snapping cell to cell when the time rate is high. Tip over checks
// still use the raw pitch and roll.
const pose = { y: 0, pitch: 0, roll: 0, bL: 0, bR: 0 };
function applyPose() {
  rover.position.y = pose.y;
  // rover local axes after the glTF Y up conversion: +X forward, +Y up, +Z right
  _q.setFromEuler(new THREE.Euler(0, -S.yaw, 0, 'YXZ'));
  const tilt = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(pose.roll, 0, pose.pitch, 'XYZ'));
  rover.quaternion.copy(_q).multiply(tilt);
  poseBeams();
}
function easePose(dt) {
  const k = 1 - Math.exp(-dt * 7);
  pose.y += (S.yTarget - pose.y) * k;
  pose.pitch += (S.pitch - pose.pitch) * k;
  pose.roll += (S.roll - pose.roll) * k;
  pose.bL += ((S.beamL || 0) - pose.bL) * k;
  pose.bR += ((S.beamR || 0) - pose.bR) * k;
  applyPose();
}

// world heading: yaw 0 points along +X. three.js rotation about Y is clockwise
// looking down, so the mapping above uses -yaw.
function fwdVec() { return new THREE.Vector3(Math.cos(S.yaw), 0, Math.sin(S.yaw)); }

// ---------------------------------------------------------------------------
// input
// ---------------------------------------------------------------------------
const keys = {};
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = true;
  // Enter takes the button on the briefing card
  const go = $('go');
  if (k === 'enter' && !S.running && go && !go.disabled && go.offsetParent !== null && e.target !== go && !(e.target instanceof HTMLInputElement)) { go.click(); return; }
  if (!S.running) return;
  if (k === 'e') togglePanels();
  if (k === 'b') brushPanels();
  if (k === 'l') { S.lights = !S.lights; note(S.lights ? 'Lights on' : 'Lights off'); }
  if (k === 'r') toggleDrill();
  if (k === 'q') switchCam();
  if (k === 'k') saveRunLog();
  if (EXPLORE && k === 'm') toGlobe();
  // the sun crosses the sky in 29.5 days: a day per press moves it about 12 deg
  if (EXPLORE && (k === '[' || k === ']')) shiftSun(k === ']' ? 24 : -24);
  if (EXPLORE && (k === '{' || k === '}')) shiftSun(k === '}' ? 120 : -120);
  if (k === 'n') backToNow();
  if (k === 'f') toggleLight();
  if (k === 'p') $('pwr').classList.toggle('on');
  if (k === 'g') { guide.on = !guide.on; note(guide.on ? 'Route guide on' : 'Route guide off'); }
  if (k === 'c') { camMode = (camMode + 1) % 3; }
  if (k === ' ') e.preventDefault();
  if ('1234'.includes(k)) S.warp = WARPS[+k - 1];
}, { passive: false });
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (POST) {
    POST.composer.setSize(innerWidth, innerHeight);
    POST.bloom.setSize(innerWidth, innerHeight);
    POST.smaa.setSize(innerWidth, innerHeight);
  }
});
let POST = null;

// Touch controls, so the simulator works on a phone as well as a laptop.
const WARPS = [1, 10, 60, 300];
function applyLayout() {
  const cmp = innerHeight < 560 || innerWidth < 820;
  document.body.classList.toggle('cmp', cmp);
  return cmp;
}
addEventListener('resize', applyLayout);

function setupTouch() {
  applyLayout();
  if (!('ontouchstart' in window) && navigator.maxTouchPoints < 1) return;
  $('pad').classList.add('on');
  $('tl').style.pointerEvents = 'auto';
  $('tl').addEventListener('click', () => $('pwr').classList.toggle('on'));
  $('pwr').style.pointerEvents = 'auto';
  $('pwr').addEventListener('click', () => $('pwr').classList.remove('on'));
  for (const el of document.querySelectorAll('#pad .btn')) {
    const hold = el.dataset.k, tap = el.dataset.t;
    const down = (e) => {
      e.preventDefault();
      if (!S.running || S.over) return;
      if (hold) { keys[hold] = true; el.classList.add('hot'); return; }
      if (tap === 'e') togglePanels();
      else if (tap === 'b') brushPanels();
      else if (tap === 'l') { S.lights = !S.lights; note(S.lights ? 'Lights on' : 'Lights off'); }
      else if (tap === 'r') toggleDrill();
      else if (tap === 'q') switchCam();
      else if (tap === 'c') camMode = (camMode + 1) % 3;
      else if (tap === 'sunm') shiftSun(-24);
      else if (tap === 'sunp') shiftSun(24);
      else if (tap === 'globe') toGlobe();
      else if (tap === 'warp') {
        S.warp = WARPS[(WARPS.indexOf(S.warp) + 1) % WARPS.length];
        note('Time rate ' + S.warp + ' x');
      }
    };
    const up = (e) => {
      e.preventDefault();
      if (hold) { keys[hold] = false; el.classList.remove('hot'); }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
}

function switchCam() {
  S.cam = S.cam ? 0 : 1;
  if (OPS) OPS.reset();
  note(S.cam ? 'Rear NISA camera selected' : 'Front NISA camera selected');
}
function togglePanels() {
  if (Math.abs(S.speed) > 0.001) { alert_('Stop before moving the panels'); return; }
  const out = WINGS.toggle();
  const brushOut = [0, 1].some((k) => !WINGS.homeSw(k));
  note(out ? 'Deploying: left wing then right, ' + M.HINGE_S.toFixed(0) + ' s each on the screw, one motor at a time'
    : 'Stowing' + (brushOut ? ': brushes home first, lifted, then right wing and left' : ': right wing then left') + '. The rover drives once both STOWED switches read true');
}
function brushPanels() {
  if (Math.abs(S.speed) > 0.001) { alert_('Stop before brushing the panels'); return; }
  if (!WINGS.brush()) return;
  note('Brushing: left wing then right, ' + (WING.STROKE / M.BRUSH_V).toFixed(0) + ' s out with the strip down, '
    + (WING.STROKE / M.BRUSH_V).toFixed(0) + ' s back lifted. Dust falls off the free edge');
}
// Contingency: if the drill stalls or reaches its 4 hour limit, the rover
// retracts, records the depth reached and moves on to the next drill site.
function endHole(why) {
  const d = S.drillDepth;
  S.drilling = false; S.drillJam = false; S.drillHard = false;
  S.samples++; S.depths.push(d);
  S.drillDepth = 0; S.holeT = 0;
  S.analysing = M.ANALYSE_S;
  S.lastDrill = [S.x, S.z];
  note('Hole ' + S.samples + (EXPLORE ? '' : ' of 2') + ': ' + why + ' at ' + d.toFixed(3) +
    ' m. Depth recorded, mass spectrometer running');
}
function toggleDrill() {
  if (S.drillJam || S.drillHard) { endHole('retracted'); return; }
  if (S.drilling) { S.drilling = false; note('Drill paused, hole held'); return; }
  if (Math.abs(S.speed) > 0.001) { alert_('The rover must be stopped to drill'); return; }
  if (!EXPLORE && S.samples >= 2) { alert_('Both holes for this trip are drilled'); return; }
  if (!EXPLORE && !inPSR(S.x, -S.z)) { alert_('Drill sites are inside the PSR'); return; }
  if (S.lastDrill && Math.hypot(S.x - S.lastDrill[0], S.z - S.lastDrill[1]) < 4) {
    alert_('Move to the next drill site, 5 m on'); return;
  }
  if (S.lights) note('Cameras and lights off while drilling');
  S.lights = false;
  S.drilling = true; note('Drill running. Cameras and lights off while drilling');
}

// ---------------------------------------------------------------------------
// simulation step. dt is mission seconds.
// ---------------------------------------------------------------------------
function step(dt) {
  _dt = dt;
  const sx = S.x, sy = -S.z;
  const shadow = inShadow(sx, sy);
  const psr = !EXPLORE && inPSR(sx, sy);

  // --- drive -------------------------------------------------------------
  // In the ops view every drive command takes the one way light time to reach
  // the rover, exactly as it would from the ground.
  const cmd = takeCmd();
  const wantFwd = cmd.fwd, turn = cmd.turn;
  const locked = !WINGS.stowed() || S.drill > 0.02 || S.drillJam || S.analysing > 0;
  const cmdSpd = psr ? M.SPEED_PSR : M.SPEED;

  // Lunar gravity on the wheels. Weight 253.5 N. The drive force needed is
  // rolling resistance plus the grade, the force available is the traction
  // limit, and slip rises steeply as the two approach each other.
  const W = M.MASS * M.G;
  const dir = wantFwd || Math.sign(S.speed) || 1;
  const grade = Math.sin(S.pitch) * dir;               // uphill positive
  const turnW = !locked && Math.abs(turn) > 0 ? turn * M.TURN * DEG * M.TRACK / 2 : 0;
  const climb = climbState(dir, turnW);
  const fReq = W * (M.CRR * Math.cos(S.pitch) + grade) + climb.force;
  const fAvail = M.MU * W * Math.cos(S.slope * DEG);
  const ratio = Math.max(0, fReq) / fAvail;
  const slip = ratio >= 1 ? 1 : Math.min(1, 0.02 + 0.55 * ratio * ratio * ratio);
  const tq = Math.max(0, fReq) / 4 * M.WHEEL_R;         // per wheel
  const stall = tq > M.GEAR_TQ;

  let target = locked || cmd.hold ? 0 : wantFwd * cmdSpd;
  if (S.wh / M.BATT_WH < M.BATT_CRIT) target = 0;
  if (stall && target !== 0) target = 0;
  // ground speed is wheel speed less slip
  const ground = target * (1 - (target !== 0 ? slip : 0));
  S.speed += (ground - S.speed) * Math.min(1, dt * 0.6);
  if (Math.abs(S.speed) < 1e-4) S.speed = 0;
  S.slip = target !== 0 ? slip : 0;
  S.fReq = fReq; S.wheelTq = target !== 0 ? tq : 0;
  S.mobW = target !== 0
    ? Math.min(M.P_MOB_PEAK, M.P_MOB_BASE + Math.max(0, fReq) * Math.abs(target) / M.ETA_DRIVE) : 0;
  if (target !== 0 && slip > M.SLIP_STOP && !S.slipAlarm) {
    S.slipAlarm = true;
    alert_('High wheel slip ' + (slip * 100).toFixed(0) + ' percent. Stop and back out along the entry path');
  }
  if (slip < M.SLIP_STOP * 0.7) S.slipAlarm = false;
  if (stall && target === 0 && wantFwd && !S.stallAlarm) {
    S.stallAlarm = true; alert_('Wheel torque over the ' + M.GEAR_TQ + ' N m gearhead rating. Motors stopped');
  }
  if (!stall) S.stallAlarm = false;

  const prev = { x: S.x, z: S.z, yaw: S.yaw, pen: S.bellyPen };
  if (!locked && Math.abs(turn) > 0) S.yaw -= turn * M.TURN * DEG * dt;

  if (S.speed !== 0) {
    const d = S.speed * dt;
    S.x += Math.cos(S.yaw) * d;
    S.z += Math.sin(S.yaw) * d;
    // the heightfield is the surveyed area. There is no map beyond it.
    const G = HF.mid;
    const bx0 = G.x0 + 20, bx1 = G.x0 + (G.nx - 1) * G.step - 20;
    const by0 = G.y0 + 20, by1 = G.y0 + (G.ny - 1) * G.step - 20;
    const cx = Math.min(bx1, Math.max(bx0, S.x));
    const cz = Math.min(-by0, Math.max(-by1, S.z));
    if (cx !== S.x || cz !== S.z) {
      S.x = cx; S.z = cz; S.speed = 0;
      alert_('Edge of the 4 km drivable map');
    }
    if (HERITAGE) {
      const hit = HERITAGE.hard.find((o) => Math.hypot(S.x - o.x, S.z - o.z) < o.r + 0.8);
      if (hit && Math.hypot(prev.x - hit.x, prev.z - hit.z) >= Math.hypot(S.x - hit.x, S.z - hit.z)) {
        S.x = prev.x; S.z = prev.z; S.speed = 0;
        if (S.t - (S.hitT || -99) > 4) { S.hitT = S.t; alert_('Stopped short of the ' + hit.name); }
      }
    }
    S.odo += Math.abs(d);
    // dust accrues with driving, faster on the fine grained PSR floor
    const dd = Math.abs(d) * (psr ? 2.6e-4 : 1.0e-4);
    S.dust = Math.min(0.30, S.dust + dd);
    WINGS.addDust(dd, 0.30);                      // the cells too, until a brush takes it off
  }
  placeRover(false);
  // Contact checks after the move. A wheel that cannot climb, or a chassis that
  // would strike a rock, stops the rover where it was.
  {
    const dir2 = Math.sign(S.speed) || dir;
    const cs = climbState(dir2, turnW, true);
    const front = S.bellyX * dir2 > -0.2 || turnW !== 0;
    const strike = S.bellyPen > 0.008 && S.bellyPen > prev.pen + 1e-4 && front;
    if (cs.blocked || strike) {
      S.x = prev.x; S.z = prev.z; S.yaw = prev.yaw; S.speed = 0;
      placeRover(false);
      S.blocked = strike ? 'belly' : 'wheel';
      S.blockH = strike ? (S.bellyRock ? S.bellyRock.h : 0) : cs.blocked.h;
      if (S.t - (S.blockT || -99) > 4) {
        S.blockT = S.t;
        if (strike) {
          alert_('Belly strike: ' + (S.bellyRock ? 'a ' + (S.bellyRock.h * 100).toFixed(0) + ' cm rock'
            : 'the ground') + ' reaches the chassis (' + +(M.CLEAR * 100).toFixed(1) + ' cm clearance on level ground, less on a slope). Back off and steer around it');
        } else {
          const b = cs.blocked, nm = ['front left', 'front right', 'rear left', 'rear right'][b.k];
          alert_('The ' + nm + ' wheel cannot climb' + (b.h ? ' a ' + (b.h * 100).toFixed(0) + ' cm rock' : ' this edge')
            + ': contact at ' + (b.th / DEG).toFixed(0) + ' deg, traction limit ' + (b.lim / DEG).toFixed(0)
            + ' deg. Back up or turn');
        }
      }
    } else if (Math.abs(S.speed) > 0.002 || turnW !== 0) S.blocked = null;
  }
  logRun();

  // regolith settles on every upward facing surface and never comes off
  const dz = Math.min(0.85, S.dust * 3.2);
  for (const mt of dustable) mt.color.lerpColors(mt.userData.base, DUSTCOL, dz);
  // the cells carry their own dust, column by column, so a brushed column shows clean
  for (let k = 0; k < 2; k++) for (let i = 0; i < cellMats[k].length; i++) {
    const m = cellMats[k][i];
    m.color.lerpColors(m.userData.base, DUSTCOL, Math.min(0.85, WINGS.colDust(k, i) * 3.2));
  }

  if (S.onLander && S.odo > 6) { S.onLander = false; if (!EXPLORE) advance(1); }

  // --- mechanisms --------------------------------------------------------
  S.mechW = WINGS.step(dt);
  S.panels = WINGS.panels;
  poseWings();
  nodes.Light_L.material.emissiveIntensity = S.lights ? 3 : 0;
  nodes.Light_R.material.emissiveIntensity = S.lights ? 3 : 0;
  for (const sp of headlights) sp.intensity = S.lights ? 10 : 0;
  fill.intensity = S.lights ? 0.45 : 0;
  for (const sp of headlights) sp.castShadow = S.lights;

  // --- drill -------------------------------------------------------------
  let drillW = 0;
  S.wob = 0;
  if (S.drilling && !S.drillJam) {
    S.drill = Math.min(1, S.drill + dt / 25);
    if (S.drill >= 1) {
      // downforce is limited by the rover's own weight under lunar gravity
      S.wob = M.WOB_FRAC * M.MASS * M.G;
      S.holeT += dt;
      // a hard layer can appear anywhere below 0.25 m. Pushing through it is
      // what puts R20 on the risk log.
      if (!S.drillHard && S.drillDepth > 0.25 && Math.random() < dt * 0.00025) {
        S.drillHard = true;
        alert_('Hard material at ' + S.drillDepth.toFixed(2) + ' m. Cutting drops to '
          + +(M.RATE_HARD * 60000).toFixed(3) + ' mm per minute and the drill pulls ' + M.P_DRILL_PEAK + ' W. Press R to retract and record '
          + 'the depth, or keep pushing until the ' + +(M.HOLE_LIMIT / 3600).toFixed(1) + ' hour limit');
      }
      const r = S.drillHard ? M.RATE_HARD : M.RATE_LOOSE;
      drillW = S.drillHard ? M.P_DRILL_PEAK : M.P_DRILL;
      S.drillDepth = Math.min(M.DRILL_TARGET, S.drillDepth + r * dt);
      if (S.drillHard && Math.random() < dt * 0.00012) {
        S.drillJam = true; S.drilling = false;
        alert_('R20 drill stalled. Press R to retract and record the depth');
      }
      if (S.drillDepth >= M.DRILL_TARGET) endHole('reached ' + M.DRILL_TARGET.toFixed(3) + ' m');
      else if (S.holeT >= M.HOLE_LIMIT) endHole(+(M.HOLE_LIMIT / 3600).toFixed(1) + ' hour limit');
    }
  } else {
    S.drill = Math.max(0, S.drill - dt / 25);
  }
  nodes.Drill_Bit.position.y = 0.50 - S.drill * (0.78 + BODY_LIFT / (M.BODY_H / MODEL.H)) - S.drillDepth / (M.BODY_H / MODEL.H);

  let sciW = 0;
  if (S.drilling && S.drill >= 1) sciW += M.P_SCIENCE;   // LIBS and Raman on the cuttings
  if (S.analysing > 0) {
    sciW += M.P_MS;
    S.analysing -= dt;
    if (S.analysing <= 0) {
      S.analysing = 0; S.analysed++; S.buffer += M.DATA_HOLE;
      if (!EXPLORE && S.analysed <= 2) siteDone[S.analysed - 1] = true;
      note('Hole ' + S.analysed + ' analysed. ' + S.buffer.toFixed(2) +
        ' GB held for downlink');
      if (!EXPLORE && S.analysed >= 2) advance(4);
    }
  }

  // sun on the rover body, eased so crossing a shadow edge takes the few
  // seconds a half degree sun really takes at this speed
  const vis = (shadow ? 0 : 1);
  S.sunVis += (vis - S.sunVis) * Math.min(1, dt / 5);
  sunVis.value = 0.02 + 0.98 * S.sunVis;

  // --- power -------------------------------------------------------------
  // Every load is itemized from the design and its parts list (rover.js). Avionics run
  // all the time; the radio listens, or transmits while data is going home;
  // cameras are off while drilling. The PDU loses a share of everything it feeds.
  const tx = S.link > 0.5 && S.buffer > 0.01;
  const avionics = M.P_BASE + (tx ? M.P_RADIO_TX : M.P_RADIO_RX);
  S.sciW = drillW + sciW;
  const outside = S.mobW + (S.lights ? M.P_LIGHTS : 0) + (S.drilling ? 0 : M.P_CAMERA)
    + drillW + sciW + S.mechW;

  // --- thermal -----------------------------------------------------------
  // One node: the electronics plate and the battery in the warm box. Heat comes
  // from the avionics inside the box, the distribution and battery losses and the
  // heaters. It leaves through the blanket, and through three heat pipes to the
  // roof radiator when the radiator switch is closed. The backup cooler lifts
  // 16 W off the plate for 20 W in. (Prism thermal design; the switch and heater set
  // points are simulator thermostats, see rover.js.)
  const T = S.tin, SIG = 5.670374e-8;
  const sunEl = Math.max(0, M.SUN_EL) * DEG;
  const tsoil = !shadow ? (EXPLORE ? surfaceK(M.SUN_EL) : Math.max(M.T_SOIL_SUN, surfaceK(M.SUN_EL)))
    : psr ? M.T_SOIL_PSR : M.T_SOIL_SHADOW;
  if (T > M.TEC_ON_K) S.tecOn = true; else if (T < M.TEC_OFF_K) S.tecOn = false;
  if (T > M.SW_CLOSE_K || S.tecOn) S.sw = 1; else if (T < M.SW_OPEN_K) S.sw = 0;
  const shed = S.wh / M.BATT_WH < M.BATT_SHED;
  const hold = shed ? M.T_SURV_LO + 2 : M.HOLD_K;
  S.heater = T < hold ? Math.min(M.HEATER_MAX, (hold - T) * 6) : 0;
  S.tec = S.tecOn && !shed ? M.TEC_W : 0;
  const lift = S.tec > 0 ? M.TEC_LIFT : 0;
  // blanket: half the box sees the ground, half sees a 3 K sky
  const envB = 0.5 * tsoil ** 4 + 0.5 * 81;
  S.mliW = M.MLI_E * SIG * M.BOX_A * (T ** 4 - envB);
  // radiator: solve its temperature from pipes in, sky and ground out, sun on the roof
  const envR = M.SKY_VIEW * 81 + (1 - M.SKY_VIEW) * tsoil ** 4;
  const sunR = M.RAD_ABS * M.SOLAR * M.RAD_A * Math.sin(sunEl) * (shadow ? 0 : 1);
  const hot = S.sw ? lift + S.tec : 0;
  let tr = S.trad;
  for (let it = 0; it < 6; it++) {
    const g = S.sw ? M.PIPE_G : 0;
    const f = g * (T - tr) + hot + sunR - M.RAD_E * SIG * M.RAD_A * (tr ** 4 - envR);
    const df = -g - 4 * M.RAD_E * SIG * M.RAD_A * tr ** 3;
    tr = Math.max(20, Math.min(600, tr - f / df));
  }
  S.trad = tr;
  S.pipeW = S.sw ? M.PIPE_G * (T - tr) : 0;

  // the bus: everything above through the PDU, then the heaters and the cooler
  const loadW = (avionics + outside + S.heater + S.tec) * (1 + M.PDU_LOSS);
  S.loadW = loadW;
  S.busW = loadW;
  const arr = panelPower() * M.REG_EFF;     // array power reaching the bus
  S.arrayW = arr;
  S.genWh += arr * dt / 3600;

  // the battery: lithium ion charges only between its temperature limits and
  // gives less when cold (LG M36T: 80 percent at 0 C, 70 percent at minus 10 C)
  const net = arr - loadW;
  const canCharge = T >= M.CH_MIN_K && T <= M.CH_MAX_K;
  S.charging = canCharge;
  S.chgWhy = !canCharge ? (T < M.CH_MIN_K ? 'too cold to charge' : 'too hot to charge') : '';
  let battW;                                // power at the cells, + in
  if (net >= 0) battW = canCharge && S.ecell < M.E_NOM ? net * M.ETA_CH : 0;
  else battW = net / M.ETA_DIS;
  S.battW = battW;
  S.ecell = Math.min(M.E_NOM, S.ecell + battW * dt / 3600);
  const lossW = net >= 0 ? (battW > 0 ? net - battW : 0) : -battW - -net;
  S.wh = Math.max(0, (S.ecell - M.E_FLOOR) * M.ETA_DIS);
  const tc = T - 273.15;
  S.cold = tc >= 25 ? 1 : tc >= 0 ? 0.8 + 0.2 * tc / 25 : tc >= -10 ? 0.7 + 0.01 * (tc + 10) : 0.7;

  // heat into the box: avionics, the distribution and battery losses, heaters
  S.inboxW = avionics + (avionics + outside + S.heater + S.tec) * M.PDU_LOSS + Math.max(0, lossW) + S.heater;
  S.tin += (S.inboxW - S.mliW - S.pipeW - lift) / M.HEAT_CAP * dt;
  S.tin = Math.max(40, Math.min(420, S.tin));
  S.tout = tsoil;

  // --- comms and data ----------------------------------------------------
  // Direct to Earth over X band. Outside the PSR Earth is in view; inside it the
  // link follows the drill site table for the selected trip.
  const wasLink = S.link;
  S.link = earthInView(sx, sy) ? 1 : 0;
  if (S.link && !wasLink && OPS) OPS.release(S.t, M.OWLT);
  if (S.link > 0.5 && S.buffer > 0) {
    const sent = Math.min(S.buffer, dt * M.DL_RATE);
    S.buffer -= sent; S.downlinked += sent;
  }

  // --- phases ------------------------------------------------------------
  if (!EXPLORE) phases(sx, sy, shadow, psr);

  // --- risk watch --------------------------------------------------------
  watch(shadow, psr);
  S.t += dt;
}
function phases(sx, sy, shadow, psr) {
  if (S.phase === 1 && sx > M.SHADOW_X && Math.hypot(sx - M.ROUTE_LEN, sy) < 30) advance(2);
  if (S.phase === 2 && psr) advance(3);
  if (S.phase === 4 && !shadow) advance(5);
  if (S.phase === 5 && S.wh / M.BATT_WH > 0.98 && S.buffer < 0.005 &&
      Math.hypot(sx - PAD[0], sy - PAD[1]) < 12) finish(true);
}

// ---------------------------------------------------------------------------
// risk watch: the live version of the MA risk log
// ---------------------------------------------------------------------------
const RISKS = {
  R1: 'Night and shadow survival',
  R4: 'Rover gets stuck or tips',
  R5: 'Power shortfall',
  R6: 'Direct to Earth link',
  R10: 'Regolith dust on the array',
  R13: 'Thermal limits exceeded',
  R18: 'Route margin to 250 m',
  R20: 'Drill jams in the hole',
};
function flag(id, cls, txt) {
  S.flags[id] = { cls, txt };
  const rank = { g: 0, b: 1, y: 2, r: 3 };
  if (!S.worst[id] || rank[cls] > rank[S.worst[id]]) S.worst[id] = cls;
}
function watch(shadow, psr) {
  const soc = S.wh / M.BATT_WH;
  const tilt = Math.max(Math.abs(S.pitch), Math.abs(S.roll)) / DEG;
  const range = Math.hypot(S.x, S.z);

  flag('R1', S.tin < M.T_SURV_LO + 3 ? 'r' : S.tin < M.CH_MIN_K ? 'y' : 'g',
    (S.tin - 273.15).toFixed(0) + ' °C box' + (S.tin < M.CH_MIN_K ? ', no charging' : ''));
  // static tip over from the wheel footprint and centre of mass height
  const tipR = Math.atan((M.TRACK / 2) / M.H_CG), tipP = Math.atan((M.WHEELBASE / 2) / M.H_CG);
  const tipped = Math.abs(S.roll) > tipR || Math.abs(S.pitch) > tipP;
  flag('R4', tipped || S.slip >= 1 ? 'r' : tilt > M.TILT_WARN || S.slip > M.SLIP_STOP || S.blocked ? 'y' : 'g',
    S.blocked === 'belly' ? 'belly strike' : S.blocked === 'wheel' ? 'wheel blocked by a rock'
      : tilt.toFixed(1) + ' deg, slip ' + (S.slip * 100).toFixed(0) + ' %');
  flag('R5', soc < M.BATT_SHED ? 'r' : soc < M.BATT_LOW ? 'y' : 'g',
    (soc * 100).toFixed(0) + ' percent state of charge');
  flag('R6', S.link > 0.5 ? 'g' : 'y', S.link > 0.5 ? 'Acquired' : 'No link, buffering');
  const adust = Math.max(WINGS.dustLoss(0), WINGS.dustLoss(1));
  flag('R10', adust > M.DUST_ALLOW ? 'r' : adust > M.DUST_ALLOW * 0.7 ? 'y' : 'g',
    (adust * 100).toFixed(1) + ' percent, allowance 18' + (WINGS.w.some((w) => w.derated) ? ', brush stuck' : ''));
  flag('R13', S.tin > M.PLATE_MAX_K ? 'r' : S.tec > 0 || S.tin > M.CH_MAX_K ? 'y' : 'g',
    S.tin > M.PLATE_MAX_K ? 'Over the plate limit' : S.tec > 0 ? 'Backup cooler on' : shadow ? 'In shadow' : 'Sunlit');
  if (!EXPLORE) flag('R18', range > M.LIMIT_RANGE ? 'y' : 'g',
    range.toFixed(0) + ' m of ' + M.LIMIT_RANGE);
  flag('R20', S.drillJam ? 'r' : S.drillHard ? 'y' : 'g',
    S.drillJam ? 'Jammed' : S.drillHard ? 'Hard material' : 'Nominal');

  if (tipped) finish(false, 'R4 realised. The rover passed its static tip angle, ' +
    (tipR / DEG).toFixed(0) + ' deg roll or ' + (tipP / DEG).toFixed(0) + ' deg pitch.');
  if (soc <= M.BATT_CRIT) finish(false, 'R5 realised. The battery reached ' +
    (M.BATT_CRIT * 100) + ' percent and the rover lost the bus.');
  if (S.tin < M.T_SURV_LO) finish(false, 'R1 realised. The warm box fell below ' +
    (M.T_SURV_LO - 273.15).toFixed(0) + ' °C, outside the battery survival range.');
}

// ---------------------------------------------------------------------------
// ui
// ---------------------------------------------------------------------------
let noteTimer = 0;
function note(t) { S.log.push([S.t, t]); alert_(t, false); }
function alert_(t, bad = true) {
  const a = $('alert');
  a.textContent = t;
  a.style.borderColor = bad ? 'var(--bad)' : 'var(--acc)';
  a.style.background = bad ? 'rgba(60,8,8,.86)' : 'rgba(8,34,60,.86)';
  a.classList.add('on');
  noteTimer = 4.0;
}
function advance(p) {
  if (p <= S.phase) return;
  S.phase = p;
  note(PHASES[p].g);
}

function hud() {
  const soc = S.wh / M.BATT_WH;
  $('batt').textContent = (soc * 100).toFixed(1) + ' %';
  const bb = $('battBar');
  bb.style.width = (soc * 100) + '%';
  bb.style.background = soc < M.BATT_SHED ? 'var(--bad)' : soc < M.BATT_LOW ? 'var(--warn)' : 'var(--ok)';
  $('wh').textContent = S.wh.toFixed(0) + ' Wh';
  $('load').textContent = S.loadW.toFixed(0) + ' W';
  $('array').textContent = S.arrayW.toFixed(0) + ' W';
  const net = S.arrayW - S.loadW;
  const ne = $('net');
  const full = S.wh >= M.BATT_WH - 0.5;
  ne.textContent = (net >= 0 ? '+' : '') + net.toFixed(0) + ' W '
    + (net >= 0 ? (full ? 'full' : S.charging ? 'charging' : S.chgWhy) : 'draining');
  ne.className = net >= 0 ? 'g' : 'y';
  for (const [k, t] of [[0, 'L'], [1, 'R']]) {
    const P = S.pan[k];
    const st = P.cos <= 0 ? 'faces away' : P.lit <= 0 ? 'in shadow'
      : P.lit < 1 ? 'half lit' : P.inc > 80 ? 'edge on' : 'sunlit';
    $('pan' + t).textContent = P.w.toFixed(0) + ' W  ' + st + ', ' + P.inc.toFixed(0) + ' deg';
  }
  if ($('pwr').classList.contains('on')) {
    const now = performance.now();
    if (!hud.pwrT || now - hud.pwrT > 250) { hud.pwrT = now; $('pwr').innerHTML = powerCard(); }
  }
  $('dust').textContent = (WINGS.dustLoss(0) * 100).toFixed(1) + ' / ' + (WINGS.dustLoss(1) * 100).toFixed(1) + ' %';

  const te = $('tin');
  te.textContent = (S.tin - 273.15).toFixed(1) + ' °C';
  te.className = S.tin < M.T_SURV_LO + 3 || S.tin > M.PLATE_MAX_K ? 'r'
    : S.tin < M.CH_MIN_K || S.tec > 0 ? 'y' : 'g';
  $('tout').textContent = (S.trad - 273.15).toFixed(0) + ' °C, ' + (S.sw ? 'pipes on' : 'switch open');
  $('heat').textContent = S.heater > 0.05 ? S.heater.toFixed(1) + ' W heater'
    : S.tec > 0 ? S.tec.toFixed(0) + ' W cooler' : 'off';
  const lk = $('link');
  lk.textContent = S.link > 0.5 ? 'Acquired' : 'No link';
  lk.className = S.link > 0.5 ? 'g' : 'y';
  $('buf').textContent = S.buffer.toFixed(3) + ' GB';
  // X band direct to Earth at the 4 Mbps science rate
  const dl = $('dl');
  if (S.link < 0.5) { dl.textContent = S.buffer > 0 ? 'held, no link' : 'no link'; dl.className = 'y'; }
  else if (S.buffer > 1e-4) {
    dl.textContent = '4 Mbps, ' + hms(S.buffer / M.DL_RATE).slice(3) + ' left'; dl.className = 'g';
  } else { dl.textContent = 'idle, all sent'; dl.className = 'g'; }
  $('sent').textContent = S.downlinked.toFixed(3) + ' GB';

  $('spd').textContent = Math.abs(S.speed).toFixed(3) + ' m/s';
  $('odo').textContent = S.odo.toFixed(1) + ' m';
  $('rng').textContent = Math.hypot(S.x, S.z).toFixed(1) + ' m';
  $('slope').textContent = S.slope.toFixed(1) + ' deg';
  {
    const sx = S.x, sy = -S.z;
    const ps = pathS(sx, sy), d = demAt(ps);
    const off = ps <= M.ROUTE_LEN ? Math.abs(sy)
      : Math.abs((sx - M.ROUTE_LEN) * M.PSR_CY - sy * (M.PSR_CX - M.ROUTE_LEN)) / Math.hypot(M.PSR_CX - M.ROUTE_LEN, M.PSR_CY);
    if (EXPLORE) {
      $('dem').textContent = 'LRO ' + XS.demRes + ' m posts';
      $('elev').textContent = (ELEV0 + terrainH(sx, -sy)).toFixed(1) + ' m';
    } else if (d && off < 6) {
      $('dem').textContent = d.slope.toFixed(1) + ' ± ' + d.err.toFixed(1) + ' deg';
      $('elev').textContent = (ELEV0 + terrainH(sx, -sy)).toFixed(2) + ' m';
    } else { $('dem').textContent = 'off the DEM path'; $('elev').textContent = (ELEV0 + terrainH(sx, -sy)).toFixed(2) + ' m'; }
  }
  const tl = $('tilt');
  const tilt = Math.max(Math.abs(S.pitch), Math.abs(S.roll)) / DEG;
  tl.textContent = tilt.toFixed(1) + ' deg';
  tl.className = tilt > M.TILT_WARN ? 'y' : 'g';
  $('wt').textContent = (M.MASS * M.G).toFixed(0) + ' N at ' + M.G + ' m/s2';
  {
    const rk = $('rock');
    rk.textContent = S.blocked === 'wheel' ? (S.blockH ? (S.blockH * 100).toFixed(0) + ' cm, blocked' : 'edge, blocked')
      : S.rockUnder > 0.005 ? (S.rockUnder * 100).toFixed(0) + ' cm, on it' : 'none';
    rk.className = S.blocked === 'wheel' ? 'r' : S.rockUnder > 0.06 ? 'y' : 'g';
    const cl = $('clear');
    cl.textContent = Math.max(0, S.minClear * 100).toFixed(0) + ' of ' + +(M.CLEAR * 100).toFixed(1) + ' cm' + (S.blocked === 'belly' ? ', strike' : '');
    cl.className = S.blocked === 'belly' || S.minClear < 0.005 ? 'r' : S.minClear < 0.05 ? 'y' : 'g';
  }
  const sl = $('slip');
  sl.textContent = (S.slip * 100).toFixed(0) + ' %, ' + S.wheelTq.toFixed(2) + ' N m';
  sl.className = S.slip > M.SLIP_STOP ? 'r' : S.slip > 0.15 ? 'y' : 'g';
  $('mobw').textContent = S.mobW.toFixed(0) + ' W';
  { const a = WINGS.status(0), b = WINGS.status(1);
    $('panels').textContent = a === b ? a.charAt(0).toUpperCase() + a.slice(1) : 'L ' + a + ', R ' + b; }
  $('drill').textContent = S.analysing > 0
    ? 'Analysing, ' + Math.ceil(S.analysing / 60) + ' min left'
    : S.drillJam ? 'Jammed'
    : S.drilling ? S.drillDepth.toFixed(3) + ' m, ' + (S.holeT / 3600).toFixed(1) +
      ' of 4 h, ' + S.wob.toFixed(0) + ' N on bit'
      : S.drill > 0.02 ? 'Deployed' : 'Stowed';
  $('smp').textContent = S.analysed + (EXPLORE ? ' analysed' : ' of 2 analysed');
  const sx = S.x, sy = -S.z;
  $('where').textContent = !EXPLORE && inPSR(sx, sy) ? 'Inside the PSR'
    : inShadow(sx, sy) ? 'In shadow' : 'Sunlit terrain';

  if (EXPLORE) {
    const [la, lo] = XS.ll(sx, sy);
    $('goalTxt').textContent = 'Exploring ' + (XS.name || 'the Moon');
    $('wp').textContent = Math.abs(la).toFixed(4) + (la < 0 ? ' S  ' : ' N  ') + Math.abs(lo).toFixed(4) + (lo < 0 ? ' W' : ' E')
      + '  ·  ' + Math.hypot(sx, sy).toFixed(0) + ' m from the lander';
    $('goalSub').textContent = skyLine() + '.  [ ] a day, F ' + (FULL ? 'real time' : 'full light') + ', M the globe';
  } else {
    $('goalTxt').textContent = PHASES[S.phase].g;
    $('wp').textContent = waypointText();
    $('goalSub').textContent = PHASES[S.phase].s;
  }
  $('clock').textContent = hms(S.t);
  if ($('sky')) $('sky').textContent = skyLine().split(', lunar')[0];
  if ($('gnd')) $('gnd').textContent = S.tout.toFixed(0) + ' K, ' + (S.tout - 273.15).toFixed(0) + ' °C';
  document.body.classList.toggle('feedon', camMode === 1);
  $('warp').textContent = S.warp + ' x';

  let html = '', terse = [];
  for (const id of Object.keys(RISKS)) {
    const f = S.flags[id];
    if (!f) continue;
    html += '<div class="flag"><span>' + id + ' ' + RISKS[id] +
      '</span><span class="' + f.cls + '">' + f.txt + '</span></div>';
    if (f.cls === 'y' || f.cls === 'r') terse.push(id + ' ' + f.txt);
  }
  $('flags').innerHTML = html;
  $('riskline').textContent = terse.length ? terse.join('   ') : 'all risks nominal';
  if ($('blRisk')) {
    $('blRisk').innerHTML = '<span>' + (terse.length ? terse.join('  ') : 'All risks nominal') + '</span><span class="b">'
      + (document.body.classList.contains('riskopen') ? 'map' : 'risk list') + '</span>';
    $('blRisk').style.color = terse.length ? 'var(--warn)' : 'var(--ok)';
  }
  $('riskline').style.color = terse.length ? 'var(--warn)' : 'var(--ok)';
}
function hms(t) {
  const h = (t / 3600) | 0, m = ((t % 3600) / 60) | 0, s = (t % 60) | 0;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' +
    String(s).padStart(2, '0');
}

// ---------------------------------------------------------------------------
// camera
// ---------------------------------------------------------------------------
let camMode = 0;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
const lastShadowAt = new THREE.Vector3(1e6, 0, 0);
let shakeT = 0;
const lookSm = new THREE.Vector3();
let camSnap = false;


// ---------------------------------------------------------------------------
// mouse look. Drag to look around, scroll to zoom, double click to reset.
// In the mast view, dragging turns the real camera mast, limited to the
// plus or minus 180 deg the requirement allows.
// ---------------------------------------------------------------------------
const look = { yaw: 0, pitch: 0.34, dist: 3.2, oyaw: 0, opitch: 0.36, odist: 6.5,
  mpitch: -0.10, drag: false, idle: 99, lx: 0, ly: 0, id: null };
function wrap180(d) { return ((d + 540) % 360) - 180; }
function setupLook() {
  const el = renderer.domElement;
  el.style.cursor = 'grab';
  el.style.touchAction = 'none';
  // one finger or the mouse turns the view, two fingers pinch to zoom
  const pts = new Map();
  let pinch = 0;
  const pdist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener('pointerdown', (e) => {
    if (!S.running || S.over) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    el.setPointerCapture(e.pointerId);
    if (pts.size >= 2) { pinch = pdist(); look.drag = false; look.id = null; return; }
    look.drag = true; look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY;
    el.style.cursor = 'grabbing';
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    if (e.pointerId !== look.id) return;
    look.drag = false; look.id = null; look.idle = 0;
    el.style.cursor = 'grab';
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size >= 2 && pinch) {
      const d = pdist();
      if (d > 8) { zoomView(pinch / d); pinch = d; }
      return;
    }
    if (!look.drag || e.pointerId !== look.id) return;
    const dx = e.clientX - look.lx, dy = e.clientY - look.ly;
    look.lx = e.clientX; look.ly = e.clientY;
    const k = 0.0055;
    if (camMode === 0) {
      look.yaw -= dx * k;
      look.pitch = Math.max(0.02, Math.min(1.25, look.pitch + dy * k));
    } else if (camMode === 1) {
      // ops view: drag pans the downlinked frame when zoomed in
      if (OPS) {
        const z = OPS.view.zoom, h = innerHeight;
        OPS.view.pan.x -= dx / h * 0.75 / z;
        OPS.view.pan.y += dy / h / z;
        const lim = 0.5 - 0.5 / z;
        OPS.view.pan.x = Math.max(-lim, Math.min(lim, OPS.view.pan.x));
        OPS.view.pan.y = Math.max(-lim, Math.min(lim, OPS.view.pan.y));
      }
    } else {
      look.oyaw -= dx * k;
      look.opitch = Math.max(0.03, Math.min(1.35, look.opitch + dy * k));
    }
  });
  el.addEventListener('wheel', (e) => {
    if (!S.running || S.over) return;
    e.preventDefault();
    zoomView(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
  // f above 1 pulls the view back, below 1 moves in
  function zoomView(f) {
    if (camMode === 0) look.dist = Math.max(1.6, Math.min(10, look.dist * f));
    else if (camMode === 2) look.odist = Math.max(2.5, Math.min(28, look.odist * f));
    else if (OPS) {
      OPS.view.zoom = Math.max(1, Math.min(8, OPS.view.zoom / f));
      const lim = 0.5 - 0.5 / OPS.view.zoom;
      OPS.view.pan.x = Math.max(-lim, Math.min(lim, OPS.view.pan.x));
      OPS.view.pan.y = Math.max(-lim, Math.min(lim, OPS.view.pan.y));
    }
  }
  el.addEventListener('dblclick', () => {
    look.yaw = 0; look.pitch = 0.34; look.dist = 3.2; look.mpitch = -0.10;
    if (OPS) OPS.reset();
  });
}

function updateCamera(dt, now) {
  const f = fwdVec();
  const right = new THREE.Vector3(-f.z, 0, f.x);
  const p = rover.position;
  let fov = camera.fov;

  if (!S.running && !S.over) {
    // briefing: a slow, low orbit, the way a launch film would open on it
    const a = now * 0.000070 + 2.35;
    const r = 4.6 + Math.sin(now * 0.00011) * 0.55;
    camPos.set(p.x + Math.cos(a) * r, p.y + 0.78 + Math.sin(now * 0.00008) * 0.22,
      p.z + Math.sin(a) * r);
    const gh = terrainH(camPos.x, camPos.z) + 0.35;
    if (camPos.y < gh) camPos.y = gh;
    camera.position.lerp(camPos, Math.min(1, dt * 1.2));
    // aim left of the rover so it sits in the open right half of the frame
    const toCam = new THREE.Vector3().subVectors(camera.position, p).setY(0).normalize();
    const side = new THREE.Vector3(-toCam.z, 0, toCam.x);
    camLook.set(p.x, p.y + 0.36, p.z).addScaledVector(side, 1.15);
    camera.lookAt(camLook);
    lookSm.copy(camLook);
    fov = 34;
  } else if (camMode === 0) {
    // chase: behind the rover by default, free to look around with the mouse.
    // When driving and not touching the mouse, it drifts back behind.
    const spd = Math.min(1.5, Math.abs(S.speed) / M.SPEED);
    look.idle += dt;
    if (!look.drag && look.idle > 1.6 && spd > 0.1) {
      look.yaw += (0 - look.yaw) * Math.min(1, dt * 0.9);
    }
    const a = S.yaw + Math.PI + look.yaw;
    const cp = Math.cos(look.pitch), sp = Math.sin(look.pitch);
    const shoulder = 0.42 * Math.max(0, 1 - Math.abs(look.yaw) * 1.5);
    camPos.set(p.x + Math.cos(a) * look.dist * cp + right.x * shoulder,
      p.y + 0.36 + look.dist * sp,
      p.z + Math.sin(a) * look.dist * cp + right.z * shoulder);
    let gh = -1e9;
    for (const [ox, oz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
      gh = Math.max(gh, terrainH(camPos.x + ox, camPos.z + oz));
    }
    gh += 0.45;
    if (camPos.y < gh) camPos.y = gh;
    camera.position.lerp(camPos, 1 - Math.exp(-dt * (look.drag ? 14 : 3.2)));
    const lead = 1.7 * Math.max(0, Math.cos(look.yaw));
    camLook.set(p.x + f.x * lead, p.y + 0.34, p.z + f.z * lead);
    lookSm.lerp(camLook, 1 - Math.exp(-dt * 5));
    camera.lookAt(lookSm);
    fov = 48;
  } else if (camMode === 1) {
    // ops view draws the downlinked frames, the 3D camera only has to keep the
    // sun and shadow map centred on the rover
    camera.position.copy(p).add(new THREE.Vector3(0, 1, 0));
  } else {
    // free orbit: drag to swing round, scroll to zoom, drifts slowly when left
    if (!look.drag) look.oyaw += dt * 0.06;
    const cp = Math.cos(look.opitch), sp = Math.sin(look.opitch);
    camPos.set(p.x + Math.cos(look.oyaw) * look.odist * cp, p.y + 0.4 + look.odist * sp,
      p.z + Math.sin(look.oyaw) * look.odist * cp);
    const gh = terrainH(camPos.x, camPos.z) + 0.4;
    if (camPos.y < gh) camPos.y = gh;
    camera.position.lerp(camPos, Math.min(1, dt * (look.drag ? 10 : 3)));
    camLook.set(p.x, p.y + 0.4, p.z);
    camera.lookAt(camLook);
    fov = 42;
    lookSm.copy(camLook);
  }
  if (camSnap && camMode !== 1) { camera.position.copy(camPos); lookSm.copy(camLook); camera.lookAt(camLook); camSnap = false; }
  if (Math.abs(fov - camera.fov) > 0.01) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }

  sun.position.set(p.x + sunDir.x * 300, p.y + sunDir.y * 300, p.z + sunDir.z * 300);
  sun.target.position.copy(p);
  sunDisc.position.copy(camera.position).addScaledVector(sunDir, 38000);
  clockTick(performance.now());
  bakeStep(4);
  earthMesh.position.copy(camera.position).addScaledVector(earthDir, 37000);
  sunHalo.position.copy(sunDisc.position);
  // The glare is drawn over everything, so it only shows as much as the disc
  // itself can be seen from the eye: three rays across the half degree disc,
  // marched over the terrain toward the sun. Behind a ridge or below the
  // horizon there is no disc, so no glare.
  sunSeenT = sunSeenAt(camera.position);
  sunSeen += (sunSeenT - sunSeen) * Math.min(1, dt * 6);
  sunHalo.material.opacity = sunSeen;
  sunHalo.visible = sunSeen > 0.004;
  renderer.shadowMap.needsUpdate = true;

  const feed = $('feed');
  if (feed) feed.classList.toggle('on', S.running && camMode === 1);
  document.body.classList.toggle('intro', !S.running && !S.over);
}

// ---------------------------------------------------------------------------
// wheel ejecta. With no air there is no drag and no hanging cloud: every grain
// flies a clean parabola under 1.62 m/s2 and drops straight back. That is the
// single most recognisable thing about dust on the Moon, so it is simulated as
// exactly that.
// ---------------------------------------------------------------------------
const DUST_N = 1400;
const dPos = new Float32Array(DUST_N * 3);
const dVel = new Float32Array(DUST_N * 3);
const dCol = new Float32Array(DUST_N * 4);
const dLife = new Float32Array(DUST_N);
let dHead = 0, dEmit = 0;
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3).setUsage(THREE.DynamicDrawUsage));
dustGeo.setAttribute('color', new THREE.BufferAttribute(dCol, 4).setUsage(THREE.DynamicDrawUsage));
const dustPts = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 32;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 32, 32);
  const pts = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.035, map: new THREE.CanvasTexture(cv), vertexColors: true,
    transparent: true, depthWrite: false, sizeAttenuation: true }));
  pts.frustumCulled = false;
  scene.add(pts);
  return pts;
})();
for (let i = 0; i < DUST_N; i++) dPos[i * 3 + 1] = -1e4;

const _w = new THREE.Vector3();
function updateDust(dt) {
  if (!rover || !nodes.Wheel_FL) return;
  const vis = Math.abs(S.speed) * S.warp;              // speed as seen on screen
  if (S.running && vis > 0.02) {
    dEmit += dt * Math.min(520, 70 + vis * 95);
    const f = fwdVec();
    const dir = Math.sign(S.speed) || 1;
    while (dEmit >= 1) {
      dEmit -= 1;
      const wn = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'][(Math.random() * 4) | 0];
      nodes[wn].getWorldPosition(_w);
      const i = dHead; dHead = (dHead + 1) % DUST_N;
      const k = Math.min(2.2, 0.35 + vis * 0.55);
      const back = -dir * (0.25 + Math.random() * 0.75) * k;
      const lat = (Math.random() - 0.5) * 0.35 * k;
      dPos[i * 3] = _w.x - f.x * dir * 0.06 + (Math.random() - 0.5) * 0.08;
      dPos[i * 3 + 1] = terrainH(_w.x, _w.z) + 0.012;
      dPos[i * 3 + 2] = _w.z - f.z * dir * 0.06 + (Math.random() - 0.5) * 0.08;
      dVel[i * 3] = f.x * back - f.z * lat;
      dVel[i * 3 + 1] = (0.25 + Math.random() * 0.85) * k;
      dVel[i * 3 + 2] = f.z * back + f.x * lat;
      dLife[i] = 1;
    }
  }
  const bright = 0.16 + 0.84 * S.sunVis;
  for (let i = 0; i < DUST_N; i++) {
    if (dLife[i] <= 0) { dCol[i * 4 + 3] = 0; continue; }
    const j = i * 3;
    dVel[j + 1] -= 1.62 * dt;
    dPos[j] += dVel[j] * dt;
    dPos[j + 1] += dVel[j + 1] * dt;
    dPos[j + 2] += dVel[j + 2] * dt;
    if (dPos[j + 1] < terrainH(dPos[j], dPos[j + 2])) dLife[i] = 0;
    else dLife[i] -= dt * 0.35;
    const a = Math.max(0, Math.min(1, dLife[i] * 1.6)) * 0.85;
    dCol[i * 4] = 0.50 * bright; dCol[i * 4 + 1] = 0.48 * bright;
    dCol[i * 4 + 2] = 0.45 * bright; dCol[i * 4 + 3] = a;
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.color.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// end of mission report
// ---------------------------------------------------------------------------
function finish(won, why) {
  if (S.over) return;
  S.over = true; S.running = false;
  const soc = S.wh / M.BATT_WH;
  const rows = [
    ['Holes drilled and analysed', S.analysed + ' of 2, depths ' +
      (S.depths.length ? S.depths.map((d) => d.toFixed(3) + ' m').join(', ') : 'none')],
    ['PSR trip', TRIP.n ? TRIP.n + ' of 6, Lunar Day ' + TRIP.day + ', ' + TRIP.dates : 'Now, the real sky at ' + new Date(TIME.t0).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'],
    ['Data downlinked', S.downlinked.toFixed(2) + ' GB'],
    ['Distance driven', S.odo.toFixed(1) + ' m'],
    ['Furthest range from the lander', Math.hypot(S.x, S.z).toFixed(1) +
      ' m of the ' + M.LIMIT_RANGE + ' m limit'],
    ['Energy remaining', S.wh.toFixed(0) + ' Wh, ' + (soc * 100).toFixed(1) + ' percent'],
    ['Energy from the array', S.genWh.toFixed(0) + ' Wh'],
    ['Dust on the array', (Math.max(WINGS.dustLoss(0), WINGS.dustLoss(1)) * 100).toFixed(1) + ' percent of the 18 percent allowance'],
    ['Mission elapsed', hms(S.t)],
  ];
  let risk = '';
  for (const id of Object.keys(RISKS)) {
    const w = S.worst[id] || 'g';
    const word = { g: 'nominal', b: 'noted', y: 'watch triggered', r: 'realised' }[w];
    risk += '<tr><td>' + id + ' ' + RISKS[id] + '</td><td class="' + w + '">' +
      word + '</td></tr>';
  }
  if (EXPLORE) {
    $('screen').style.display = 'flex';
    $('screen').innerHTML = '<div class="card"><h1>Rover lost</h1><h2>' + (XS.name || 'Exploring') + '</h2>'
      + '<p>' + (why || '') + '</p><table>' + rows.filter((r) => !/PSR trip|Holes drilled|range from the lander/.test(r[0]))
        .map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table>'
      + '<div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap"><button id="again">Land again</button>'
      + '<button id="globe">Back to the globe</button><button id="savelog">Save run log (CSV)</button>'
      + '<button id="home">Home screen</button></div></div>';
    $('again').onclick = () => location.reload();
    $('globe').onclick = toGlobe;
    $('home').onclick = () => { location.href = location.pathname; };
    $('savelog').onclick = saveRunLog;
    return;
  }
  $('screen').style.display = 'flex';
  $('screen').innerHTML = '<div class="card">' +
    '<h1>' + (won ? 'Mission objectives met' : 'Mission lost') + '</h1>' +
    '<h2>Prism | Nobile Rim 2 | post run summary</h2>' +
    (why ? '<p>' + why + '</p>' : '<p>Both holes were drilled inside the PSR, the ' +
      'cuttings were read by LIBS and Raman and the mass spectrometer, and the data ' +
      'reached Earth. The rover is parked at the 200m Base charging for the next trip.</p>') +
    '<table>' + rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') +
    '</table><p class="ttl" style="margin-top:18px">Risk log after the run</p>' +
    '<table>' + risk + '</table>' +
    '<div style="margin-top:20px;display:flex;gap:10px;flex-wrap:wrap">' +
    (won ? '<button id="explore">Explore the whole Moon</button>' : '') +
    '<button id="again">Run it again</button><button id="savelog">Save run log (CSV)</button>' +
    '<button id="home">Home screen</button></div>' +
    '</div>';
  $('again').onclick = () => location.reload();
  $('home').onclick = () => { location.href = location.pathname; };
  $('savelog').onclick = saveRunLog;
  if ($('explore')) $('explore').onclick = () => openExplorer();
}

// ---------------------------------------------------------------------------
// loop
// ---------------------------------------------------------------------------
// Adaptive resolution. Bloom, SMAA and the grade all scale with pixel count, so
// on a laptop with integrated graphics the render scale steps down until the
// frame rate holds, and steps back up when there is headroom.
const PR_MAX = Math.min(devicePixelRatio || 1, 1.5);
let prScale = PR_MAX, fpsAcc = 0, fpsN = 0;
function adaptResolution(rawDt) {
  fpsAcc += rawDt; fpsN++;
  if (fpsAcc < 2.0) return;
  const fps = fpsN / fpsAcc;
  fpsAcc = 0; fpsN = 0;
  let next = prScale;
  if (fps < 42 && prScale > 0.7) next = Math.max(0.7, prScale - 0.2);
  else if (fps > 58 && prScale < PR_MAX) next = Math.min(PR_MAX, prScale + 0.1);
  if (next !== prScale && POST) {
    prScale = next;
    renderer.setPixelRatio(prScale);
    POST.composer.setPixelRatio(prScale);
    POST.composer.setSize(innerWidth, innerHeight);
  }
}

let last = performance.now();
// Manual stepping for recorded demos: PRISM.manual(true) stops the live loop,
// then PRISM.step(ms) advances and renders exactly one frame.
let MANUAL = false, fakeNow = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (MANUAL) return;
  frameBody(now);
}
function frameBody(now) {
  if (EXPLORER) { EXPLORER.frame(now); return; }
  const rawDt = (now - last) / 1000;
  const real = Math.min(0.05, rawDt);
  last = now;
  if (document.hidden) return;
  if (rawDt > 0 && rawDt < 1 && !MANUAL) adaptResolution(rawDt);
  if (rover) {
    if (!soilTried && ROCKS && S.wc[0] && S.wc[0].px !== undefined) startSoil();
    if (S.running && !S.over) {
      const dt = real * S.warp;
      // substep so fast time rates stay stable
      // while driving, at most 2 cm of travel per step so no rock is stepped over
      const lc = liveCmd();
      const moving = Math.abs(S.speed) > 0 || lc.fwd || lc.turn || cmdQ.some((c) => c.fwd || c.turn);
      const n = Math.min(80, Math.max(Math.ceil(dt / 2), moving ? Math.ceil(dt * M.SPEED / 0.02) : 1));
      for (let i = 0; i < n; i++) step(dt / n);
      soilTick(dt);
      hud();
      if (HERITAGE) heritageTick();
      if (EXPLORE && !recentering) {
        const cx = HF.x0 + (HF.nx - 1) * HF.step / 2, cy = HF.y0 + (HF.ny - 1) * HF.step / 2;
        if (Math.hypot(S.x - cx, -S.z - cy) > 150) {
          const o = coreOrigin();
          // near the edge of the 4 km field the patch cannot follow any further
          if (Math.hypot(o[0] - HF.x0, o[1] - HF.y0) > 30) recenterCore();
        }
      }
    }
    easePose(real);
    if (MINI && S.running) MINI.update({ x: S.x, y: -S.z, yaw: S.yaw, sunAz: M.SUN_AZ, sunEl: M.SUN_EL, earthAz: M.EARTH_AZ, earthEl: M.EARTH_EL });
    updateCamera(real, now);
    updateDust(real);
    updateGuide(now, real);
    updateRockMeshes(false);
    if (noteTimer > 0) {
      noteTimer -= real;
      if (noteTimer <= 0) $('alert').classList.remove('on');
    }
  }
  if (POST && OPS && S.running && camMode === 1) {
    opsFrame(now);
  } else if (POST) {
    POST.grade.uniforms.uTime.value = now * 0.001;
    const feedOn = false;
    POST.grade.uniforms.uGrain.value = feedOn ? 0.075 : 0.030;
    POST.grade.uniforms.uVignette.value = feedOn ? 0.62 : (S.running ? 0.42 : 0.58);
    POST.grade.uniforms.uAberration.value = feedOn ? 0.0042 : 0.0020;
    POST.composer.render();
  } else {
    renderer.render(scene, camera);
  }
}
requestAnimationFrame(frame);

// ---------------------------------------------------------------------------
// ground operations: command uplink delay and NISA frame downlink
// ---------------------------------------------------------------------------
let OPS = null;
const cmdQ = [];
function liveCmd() {
  return {
    fwd: (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0),
    turn: (keys.a || keys.arrowleft ? 1 : 0) - (keys.d || keys.arrowright ? 1 : 0),
    hold: !!keys[' '],
  };
}
// Commands are stamped in mission time. In the ops view the rover acts on the
// one sent one light time ago; in the other views it acts at once.
function takeCmd() {
  const c = liveCmd();
  c.t = S.t;
  cmdQ.push(c);
  if (camMode !== 1 || S.link < 0.5) {
    if (camMode === 1 && S.link < 0.5) return { fwd: 0, turn: 0, hold: true };
    cmdQ.length = 0; return c;
  }
  while (cmdQ.length > 1 && cmdQ[1].t <= S.t - M.OWLT) cmdQ.shift();
  const d = cmdQ[0];
  return d.t <= S.t - M.OWLT ? d : { fwd: 0, turn: 0, hold: true };
}

let lastCapReal = 0, lastCapT = -1e9;
const CAP_EVERY = 2.0;          // mission seconds between nav frames, TBR
const GROUND_PROC = 0.5;        // s of ground processing after receipt, assumed
const CAM_TILT = 15;            // deg below horizontal, TBR from the bracket CAD
function opsFrame(now) {
  const camsOn = !S.drilling && S.drill < 0.02;
  const nodeName = S.cam ? 'Cam_Rear' : 'Cam_Front';
  const due = S.t - lastCapT >= (S.link ? CAP_EVERY : CAP_EVERY * 10) && now - lastCapReal > 300;
  if (camsOn && due && nodes[nodeName]) {
    lastCapT = S.t; lastCapReal = now;
    // what the sensor sees: no route ribbons, no star field at these exposures,
    // and not the lens housing it sits in
    const hid = [];
    const tag = S.cam ? 'Rear' : 'Front';
    for (const o of hideInCapture) { if (o.visible) { o.visible = false; hid.push(o); } }
    for (const n of ['CamBody_', 'CamLensRing_', 'CamLens_']) {
      const o = nodes[n + tag];
      if (o && o.visible) { o.visible = false; hid.push(o); }
    }
    const dark = S.sunVis < 0.5;
    const exposure = dark ? (S.lights ? 1.3 : 9.0) : 1.0;
    const meta = { cam: tag, exp: (dark ? (S.lights ? 32 : 90) : 10) * (S.cam ? 1 : 1),
      soc: S.wh / M.BATT_WH, arr: S.arrayW, load: S.loadW, pitch: S.pitch / DEG,
      roll: S.roll / DEG, hdg: ((ROUTE_AZ + S.yaw / DEG) % 360 + 360) % 360,
      odo: S.odo, slip: S.slip, tin: S.tin, rng: Math.hypot(S.x, S.z) };
    const tRx = S.link ? S.t + M.OWLT + GROUND_PROC : Infinity;
    if (S.link) S.downlinked += 3e-5;     // each nav thumbnail, about 30 kB
    OPS.capture(nodes[nodeName], S.cam ? -1 : 1, CAM_TILT, exposure, meta, S.t, tRx);
    if (!S.link) S.buffer += 3e-6 * 30;   // thumbnails held on board, tens of kB each
    for (const o of hid) o.visible = true;
  }
  const f = OPS.present(S.t, innerWidth / innerHeight);
  opsChrome(f, camsOn);
}

function fmtMet(t) { return hms(t) + '.' + String(Math.floor((t % 1) * 10)); }
function opsChrome(f, camsOn) {
  const o = $('ops');
  if (!o) return;
  const tag = S.cam ? 'REAR' : 'FRONT';
  $('opsCam').textContent = 'NISA ' + tag + ' NAV';
  $('opsMet').textContent = 'MET ' + fmtMet(S.t);
  $('opsTrip').textContent = TRIP.n ? 'PSR TRIP ' + TRIP.n + ' / LUNAR DAY ' + TRIP.day : 'LIVE SKY / ' + (TIME.eph ? TIME.eph.utc + ' UTC' : '');
  const pend = OPS.pending(S.t);
  if (f) {
    const age = S.t - f.tCap;
    const m = f.meta;
    $('opsFrame').innerHTML =
      'FRAME ' + String(f.id).padStart(6, '0') + '<br>' +
      'CAM ' + m.cam.toUpperCase() + '  186 DEG  EQUIDISTANT<br>' +
      'SENSOR 4000 X 3000  THUMB 1024 X 768<br>' +
      'IFOV 0.0662 DEG/PX  EXP ' + m.exp + ' MS<br>' +
      'SCLK ' + fmtMet(f.tCap) + '<br>' +
      'ERT  ' + fmtMet(f.tRx) + '<br>' +
      '<span class="' + (age > 20 ? 'r' : age > 6 ? 'y' : 'g') + '">AGE ' + age.toFixed(1) + ' S</span>' +
      (pend ? '  QUEUED ' + pend : '');
    $('opsTlm').innerHTML =
      'TLM AT FRAME<br>' +
      'SOC ' + (m.soc * 100).toFixed(1) + ' %<br>' +
      'ARRAY ' + m.arr.toFixed(0) + ' W  LOAD ' + m.load.toFixed(0) + ' W<br>' +
      'IMU P ' + (m.pitch >= 0 ? '+' : '') + m.pitch.toFixed(1) + '  R ' +
        (m.roll >= 0 ? '+' : '') + m.roll.toFixed(1) + ' DEG<br>' +
      'HDG ' + m.hdg.toFixed(1) + '  ODO ' + m.odo.toFixed(2) + ' M<br>' +
      'SLIP ' + (m.slip * 100).toFixed(0) + ' %  TINT ' + m.tin.toFixed(0) + ' K<br>' +
      'RANGE ' + m.rng.toFixed(1) + ' M';
    ruler(m.hdg + (S.cam ? 180 : 0));
  } else {
    $('opsFrame').textContent = 'NO FRAME RECEIVED';
    $('opsTlm').textContent = '';
  }
  const c = takeCmdPreview();
  $('opsCmd').textContent = 'UPLINK OWLT ' + M.OWLT.toFixed(2) + ' S  ' +
    (S.link ? 'DTE X BAND LOCK' : 'NO LINK') + '  CMD ' + c +
    '  DATA ' + (S.buffer * 1000).toFixed(1) + ' MB ON BOARD  SENT ' + (S.downlinked * 1000).toFixed(1) + ' MB';
  let ban = '';
  if (!camsOn) ban = 'CAMERAS OFF WHILE DRILLING';
  else if (!S.link) ban = 'LOSS OF SIGNAL  FRAMES HELD ON BOARD';
  else if (!f) ban = 'AWAITING FIRST DOWNLINK';
  $('opsBan').textContent = ban;
  $('opsBan').style.display = ban ? 'block' : 'none';
  $('opsZoom').textContent = OPS.view.zoom > 1.01 ? 'ZOOM ' + OPS.view.zoom.toFixed(1) + 'X' : '';
}
function takeCmdPreview() {
  const c = liveCmd();
  if (c.hold) return 'HOLD';
  if (!c.fwd && !c.turn) return 'IDLE';
  return (c.fwd > 0 ? 'FWD ' : c.fwd < 0 ? 'REV ' : '') + (c.turn > 0 ? 'LEFT' : c.turn < 0 ? 'RIGHT' : '');
}
let rulerBuilt = false;
function ruler(hdg) {
  const el = $('opsRuler');
  if (!el) return;
  if (!rulerBuilt) {
    let h = '';
    for (let a = -720; a <= 720; a += 5) {
      const v = ((a % 360) + 360) % 360;
      const big = v % 30 === 0;
      const lab = v === 0 ? 'N' : v === 90 ? 'E' : v === 180 ? 'S' : v === 270 ? 'W' : String(v);
      h += '<i style="left:' + (a * 4) + 'px" class="' + (big ? 'b' : '') + '">' + (big ? '<span>' + lab + '</span>' : '') + '</i>';
    }
    el.innerHTML = '<div id="opsTape">' + h + '</div><b></b>';
    rulerBuilt = true;
  }
  $('opsTape').style.transform = 'translateX(' + (-hdg * 4) + 'px)';
}

// Explore mode: the 1.5 m patch follows the rover across the 4 km field. The
// patch is rebuilt around the rover from the same site functions, the 8 m
// field under it is lowered out of the way, and the shadows and rocks are
// redone for the new ground.
let recentering = false;
function coreOrigin() {
  const G = HF, M8 = HF.mid, st = G.step, half = (G.nx - 1) * st / 2;
  const lo = (v, a, b) => Math.min(b, Math.max(a, v));
  return [lo(Math.round((S.x - half) / st) * st, M8.x0 + 60, M8.x0 + (M8.nx - 1) * M8.step - 60 - 2 * half),
    lo(Math.round((-S.z - half) / st) * st, M8.y0 + 60, M8.y0 + (M8.ny - 1) * M8.step - 60 - 2 * half)];
}
function recenterCore() {
  recentering = true;
  const was = S.running;
  S.running = false;
  alert_('Surveying the ground ahead at 1.5 m', false);
  setTimeout(() => {
    const G = HF, M8 = HF.mid, st = G.step, half = (G.nx - 1) * st / 2;
    const ox = G.x0, oy = G.y0;
    const [x0, y0] = coreOrigin();
    XS.fillCore(G.h, x0, y0);
    G.x0 = x0; G.y0 = y0;
    // core mesh
    const ga = coreMesh.geometry, pos = ga.attributes.position.array, col = ga.attributes.color.array, uv = ga.attributes.uv.array;
    for (let i = 0; i < G.nx; i++) {
      for (let j = 0; j < G.ny; j++) {
        const k = i * G.ny + j, x = x0 + i * st, y = y0 + j * st;
        pos[k * 3] = x; pos[k * 3 + 1] = G.h[k]; pos[k * 3 + 2] = -y;
        const gi = i + Math.round(x0 / st), gj = j + Math.round(y0 / st);
        const nn = 0.88 + 0.22 * hash2(gi, gj) + 0.13 * hash2(gi >> 2, gj >> 2);
        col[k * 3] = 0.330 * nn; col[k * 3 + 1] = 0.323 * nn; col[k * 3 + 2] = 0.312 * nn;
        uv[k * 2] = x / 5.5; uv[k * 2 + 1] = -y / 5.5;
      }
    }
    ga.attributes.position.needsUpdate = true; ga.attributes.color.needsUpdate = true; ga.attributes.uv.needsUpdate = true;
    ga.computeVertexNormals(); ga.computeBoundingSphere();
    // the 8 m field: put back what the old patch hid, lower what the new one covers
    const inside = (x, y, ax, ay) => x > ax + M8.step + 2 && x < ax + 2 * half - M8.step - 2 && y > ay + M8.step + 2 && y < ay + 2 * half - M8.step - 2;
    const mp = midMesh.geometry.attributes.position.array, hd = M8.hd;
    const touched = [];
    for (let i = 0; i < M8.nx; i++) {
      const x = M8.x0 + i * M8.step;
      if (x < Math.min(ox, x0) - 20 || x > Math.max(ox, x0) + 2 * half + 20) continue;
      for (let j = 0; j < M8.ny; j++) {
        const y = M8.y0 + j * M8.step;
        if (y < Math.min(oy, y0) - 20 || y > Math.max(oy, y0) + 2 * half + 20) continue;
        const k = i * M8.ny + j;
        hd[k] = M8.h[k] - (inside(x, y, x0, y0) ? 30 : 0);
        mp[k * 3 + 1] = hd[k];
        touched.push(k);
      }
    }
    midMesh.geometry.attributes.position.needsUpdate = true;
    midMesh.geometry.computeVertexNormals();
    // shadows: the whole new patch, and the 8 m vertices that changed
    shadowCache.clear(); linkCache.clear();
    const bc = BAKES.find((b) => b.grid === HF), bm = BAKES.find((b) => b.attr === midMesh.geometry.attributes.aShade);
    for (let k = 0; k < bc.n; k++) bc.arr[k] = bc.fn(k);
    bc.attr.needsUpdate = true;
    if (bm) { for (const k of touched) bm.arr[k] = bm.fn(k); bm.attr.needsUpdate = true; }
    makeRocks();
    if (HERITAGE) HERITAGE.refit();
    placeRover(true);
    updateRockMeshes(true);
    renderer.shadowMap.needsUpdate = true;
    S.running = was;
    recentering = false;
    $('alert').classList.remove('on');
  }, 40);
}

// The whole Moon: LOLA relief, the LROC WAC mosaic and every IAU named feature.
let EXPLORER = null;
async function openExplorer(at) {
  const { startExplorer } = await import('./explore.js');
  $('screen').style.display = 'none';
  document.body.classList.add('exploring');
  // the real sun and Earth over the Moon right now, for the globe's lighting
  let sky = null;
  try {
    if (!TABLE) TABLE = await (await fetch('./assets/moon/ephem.json')).json();
    const ms = Date.now();
    if (inTable(TABLE, ms)) {
      const e = ephemAt(TABLE, 0, 0, 0, hoursAt(TABLE, ms));
      sky = { sun: e.sub_sun, earth: e.sub_earth, utc: e.utc, ms };
    }
  } catch (err) { /* the globe still works lit for the trip date */ }
  EXPLORER = await startExplorer({ renderer, THREE, trip: TRIP.n, at, sky,
    onExit: () => { location.href = location.pathname; },
    onLand: (la, lo, name) => {
      location.href = location.pathname + '?site=' + la.toFixed(5) + ',' + lo.toFixed(5)
        + (name ? '&name=' + encodeURIComponent(name) : '');
    } });
}
window.openExplorer = openExplorer;
function toGlobe() {
  const [la, lo] = XS ? XS.ll(S.x, -S.z) : [SITE.lat, SITE.lon];
  location.href = location.pathname + '?globe=' + la.toFixed(4) + ',' + lo.toFixed(4) + ',120';
}
function fmtLocal(h) {
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
// Move the sun through the lunar day at this site. The terrain shadows are
// traced again, which takes a moment.
let sunBusy = false;
function shiftSun(dh) {
  if (!XS || sunBusy) return;
  sunBusy = true;
  const ms = simMs() + dh * 3600e3;
  if (!inTable(XS.E, ms)) { sunBusy = false; alert_('The sun and Earth table runs from 2026 to 2030'); return; }
  TIME.t0 += dh * 3600e3; TIME.live = false;
  const e = ephemAt(XS.E, XS.lat, XS.lon, XS.e0, hoursAt(XS.E, ms));
  note('Sun moved to ' + e.utc + ' UTC: ' + e.sun_el.toFixed(1) + ' deg up, local time ' + fmtLocal(e.local)
    + '. Tracing shadows');
  setTimeout(() => {
    setEphem(e);
    rebake();
    updateRockMeshes(true);
    renderer.shadowMap.needsUpdate = true;
    sunBusy = false;
  }, 30);
}
// NASA's 2011 guidance for heritage sites asks landers to touch down 2 km from
// an Apollo or Surveyor lander and visitors to keep out of the artifact
// boundaries. A drop is a pick on a map, so it is only moved off the hardware:
// due west to just outside the boundary or buffer, the rover facing east at it.
function keepClear(site, list) {
  const RM = 1737400, R = Math.PI / 180;
  let best = null;
  for (const [n, , , ty, la, lo] of list) {
    if (ty === 'impact' || ty === 'crash') continue;
    const keep = keepFor(n, ty);
    const dx = ((((site.lon - lo) % 360) + 540) % 360 - 180) * R * RM * Math.cos(la * R), dy = (site.lat - la) * R * RM;
    const d = Math.hypot(dx, dy);
    if (d < keep && (!best || d / keep < best.f)) best = { n, ty, la, lo, keep, d, f: d / keep };
  }
  if (!best) return null;
  site.lat = best.la;
  site.lon = best.lo - best.keep / (RM * Math.cos(best.la * R)) / R;
  return best;
}
function heritageTick() {
  HERITAGE.light(M.SUN_EL > 0 ? S.sunVis : 0);
  for (const n of HERITAGE.near) {
    if (!n.seen && Math.hypot(S.x - n.x, S.z - n.z) < n.r) { n.seen = true; note(n.text); return; }
  }
  for (const z of HERITAGE.zones) {
    const inside = Math.hypot(S.x - z.x, S.z - z.z) < z.r;
    if (inside !== !!z.in) { z.in = inside; if (inside || z.was) note(inside ? z.enter : z.leave); z.was = true; return; }
  }
}
// Back to the reader's own clock: the sun, Earth and ground as they are now.
function backToNow() {
  if (!TABLE || !inTable(TABLE, Date.now())) return;
  FULL = false; lightLabel();
  { const st = siteNow(); if (ephemAt(TABLE, st.lat, st.lon, st.h, hoursAt(TABLE, Date.now())).sun_el <= 0) S.lights = true; }
  TIME.t0 = Date.now() - S.t * 1000; TIME.live = true; TIME.last = 0;
  if (EPH) EPH = Object.assign({}, EPH, { sun_el: -99 });     // force the next tick to move the sun
  S.warp = 1;
  note('Live: the real sky at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' on your clock, time rate 1 x');
}
// what the clock shows: the reader's own time when live, the UTC date otherwise
function skyLine() {
  const e = TIME.eph || EPH;
  if (!e) return '';
  const ahead = (simMs() - Date.now()) / 3600e3;
  const when = FULL ? 'Full light, ' + e.utc + ' UTC'
    : TIME.live && Math.abs(ahead) < 0.02
    ? 'Live, ' + new Date(simMs()).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' your time'
    : e.utc + ' UTC' + (TIME.live ? ', ' + Math.abs(ahead).toFixed(1) + ' h ' + (ahead > 0 ? 'ahead of' : 'behind') + ' your clock' : '');
  return when + ', sun ' + e.sun_el.toFixed(1) + ' deg ' + (e.sun_el > 0 ? 'up' : 'below') + ', lunar local time ' + fmtLocal(e.local);
}
// Full light, for a site in lunar night: jump the clock to the best daylight
// near now, the highest sun within half a lunation either way. Where the sun
// never climbs far (near the poles), the highest it gets anywhere in the table,
// nearest to now. Sun, Earth, ground temperature and power stay real for that
// moment, and the button or F goes back to real time.
let FULL = false;
// Is the whole solar disc clear of the terrain at the rover for this sky? The
// test point is the middle of the stowed panels, about 0.45 m up.
function litAt(e) {
  if (!(e.sun_el > 0.3)) return false;
  const sa = (ROUTE_AZ - e.sun_az) * DEG, se = (e.sun_el - 0.27) * DEG;
  return !blocked(S.x, -S.z, terrainH(S.x, S.z) + 0.45, Math.cos(sa), Math.sin(sa), Math.tan(se), 1.05);
}
// The time to show: the highest sun that actually reaches the rover, within half
// a lunation of now. Near the poles, where the sun never climbs far, the highest
// lit sun anywhere in the table, nearest to now. If terrain blocks the sun at
// this spot at every time in the table, the highest sun, flagged as not lit.
function bestLight() {
  const E = TABLE, st = siteNow(), hNow = hoursAt(E, simMs()), last = (E.n - 1) * E.step_h;
  const at = (tH) => ephemAt(E, st.lat, st.lon, st.h, Math.max(0, Math.min(last, tH)));
  const span = 14.8 * 24;
  const scan = (t0, t1, needLit) => {
    let best = -99, bt = null;
    for (let tH = Math.max(0, t0); tH <= Math.min(last, t1); tH += E.step_h) {
      const e = at(tH);
      if (e.sun_el <= best || (needLit && !litAt(e))) continue;
      best = e.sun_el; bt = tH;
    }
    return { best, bt };
  };
  let r = scan(hNow - span, hNow + span, true), lit = true;
  if (r.bt === null || r.best < 8) {
    // every lit sample in the table, then the one nearest to now within 0.5 deg of the top
    const all = [];
    let top = -99;
    for (let tH = 0; tH <= last; tH += E.step_h) {
      const e = at(tH);
      if (e.sun_el > 0.3 && e.sun_el > top - 0.5 && litAt(e)) { all.push([tH, e.sun_el]); if (e.sun_el > top) top = e.sun_el; }
    }
    if (top > (r.bt === null ? -99 : r.best + 0.5)) {
      let nd = Infinity;
      for (const [tH, v] of all) if (v >= top - 0.5 && Math.abs(tH - hNow) < nd) { nd = Math.abs(tH - hNow); r = { best: v, bt: tH }; }
    }
  }
  if (r.bt === null) { r = scan(hNow - span, hNow + span, false); lit = false; }
  let rt = r.bt, best = r.best;
  for (let d = -6; d <= 6; d += 0.5) {
    const e = at(r.bt + d);
    if (e.sun_el > best && (!lit || litAt(e))) { best = e.sun_el; rt = r.bt + d; }
  }
  return { ms: msAt(E, Math.max(0, Math.min(last, rt))), el: best, lit };
}
let lightBusy = false;
function toggleLight() {
  if (!TABLE || lightBusy || !S.running || (EXPLORE ? !XS : !TRIP || TRIP.n !== 0)) return;
  if (FULL) { backToNow(); return; }
  const b = bestLight();
  if (!(b.el > 0)) { alert_('No sunlight reaches this spot at any time from 2026 to 2030'); return; }
  if (!b.lit) alert_('Terrain shades this spot at every time from 2026 to 2030. Showing the highest sun; drive into the open for direct light');
  lightBusy = true;
  FULL = true;
  TIME.t0 = b.ms - S.t * 1000; TIME.live = false; TIME.last = 0;
  const st = siteNow(), e = ephemAt(TABLE, st.lat, st.lon, st.h, hoursAt(TABLE, simMs()));
  note('Full light: the sun as it stands on ' + e.utc + ' UTC, ' + e.sun_el.toFixed(1) + ' deg up, local time ' + fmtLocal(e.local)
    + '. Tracing shadows. F for real time');
  lightLabel();
  setTimeout(() => {
    setEphem(e); TIME.eph = e;
    rebake();
    updateRockMeshes(true);
    renderer.shadowMap.needsUpdate = true;
    if (M.SUN_EL > 3 && S.lights) S.lights = false;
    lightBusy = false;
  }, 30);
}
function lightLabel() {
  const b = $('lightBtn');
  if (!b) return;
  b.style.display = (EXPLORE ? !!XS : TRIP && TRIP.n === 0) ? '' : 'none';
  b.querySelector('.hi').textContent = FULL ? '\u25F7' : '\u2600';
  b.querySelector('.hl').textContent = FULL ? 'Real time' : 'Full light';
  b.title = FULL ? 'Back to the real sky on your clock (F)' : 'Jump to full daylight at this spot, the highest sun near now (F)';
  b.classList.toggle('on', FULL);
}
// the mini map sits under the power panel and takes the room down to the
// risk panel; on a phone it is a small square under the power panel
function layoutMini() {
  const mm = $('mm'), cv = $('mmCv');
  if (!mm || !cv || !MINI || !mm.offsetHeight) return;
  const cmp = document.body.classList.contains('cmp');
  const top = Math.round($('tl').getBoundingClientRect().bottom + (cmp ? 8 : 12));
  mm.style.top = top + 'px';
  const extra = mm.offsetHeight - cv.offsetHeight;
  // down to the drive pad on a phone, to the risk panel on a laptop
  const pad = document.querySelector('#pad .cluster');
  const limit = cmp ? (pad && pad.offsetHeight ? pad.getBoundingClientRect().top - 8 : innerHeight - 8)
    : $('bl').getBoundingClientRect().top - 12;
  const h = Math.round(limit - top - extra), lo = cmp ? 44 : 80;
  cv.style.display = h < lo ? 'none' : 'block';
  cv.style.height = Math.min(cmp ? 120 : 240, Math.max(lo, h)) + 'px';
}
// what is already on the ground nearby, for the briefing
function heritageRow() {
  if (!XS || !VISITS.length) return '';
  const dir8 = (a) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(((a % 360) + 360) % 360 / 45) % 8];
  const near = [];
  for (const [n, co, y, ty, la, lo] of VISITS) {
    const [x, yy] = XS.xy(la, lo), d = Math.hypot(x - 4.2, yy);
    if (d < 1900) near.push([d, n.split(',')[0] + ' (' + co + ', ' + y + '), ' + (d < 1000 ? d.toFixed(0) + ' m' : (d / 1000).toFixed(2) + ' km')
      + ' ' + dir8(Math.atan2(x - 4.2, yy) / DEG)]);
  }
  if (!near.length) return '';
  near.sort((a, b) => a[0] - b[0]);
  return '<span>Nearby</span><span>' + near.slice(0, 4).map((v) => esc(v[1])).join('; ') + '</span>';
}
// The briefing for an explore site, in place of the mission card.
function siteBrief() {
  const e = EPH, r = XS.rock;
  const dir8 = (a) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(a / 45) % 8];
  const ll = Math.abs(XS.lat).toFixed(4) + (XS.lat < 0 ? ' S, ' : ' N, ') + Math.abs(XS.lon).toFixed(4) + (XS.lon < 0 ? ' W' : ' E');
  const earth = e.earth_el > 0.3 ? e.earth_el.toFixed(1) + ' deg up in the ' + dir8(e.earth_az) + ', ' + (e.earth_km / 299792.458).toFixed(2) + ' s light time'
    : 'below the horizon, so no direct link to Earth here';
  const sunTxt = e.sun_el > 0 ? e.sun_el.toFixed(1) + ' deg up in the ' + dir8(e.sun_az) : 'below the horizon (lunar night)';
  const card = $('screen').querySelector('.card');
  const head =
    '<div class="kicker">Explore mode &nbsp;/&nbsp; ' + esc(DESIGN.name) + '</div>'
    + '<div class="title" style="font-size:' + ((XS.name || '').length > 16 ? 'clamp(24px,3.2vw,36px)' : 'clamp(26px,4.4vw,46px)') + '">' + esc(XS.name || 'Landing site') + '</div>'
    + '<div class="tsub">' + ll + ' &nbsp;/&nbsp; ' + (XS.e0 < 0 ? '\u2212' : '') + Math.abs(XS.e0).toFixed(0) + ' m elevation</div><div class="rule"></div>'
    + '<p class="pitch">The Prism rover is down on real LRO terrain out to the horizon. Drive anywhere within 2 km of the lander. '
    + 'Same rover, physics, power, thermal and comms as the mission, no objectives.</p>';
  const specs = '<div class="xspecs">'
    + '<span>Rover</span><span>' + esc(DESIGN.name) + ' &nbsp;<a href="#" id="xpDesign" class="xplink">edit the design</a></span>'
    + '<span>Ground shape</span><span>LRO: WAC GLD100 and LOLA, ' + XS.demRes + ' m posts, via Lunaserv (ASU)</span>'
    + '<span>Below ' + XS.demRes + ' m</span><span>Statistical: craters 2 to 128 m at the lunar equilibrium density, roughness scaled from this site\'s own terrain</span>'
    + '<span>Site slope</span><span>' + XS.slope.toFixed(1) + ' deg over 200 m</span>'
    + '<span>Rocks</span><span>' + (r.k * 100).toFixed(2) + ' % cover. ' + r.why + '</span>'
    + '<span>Brightness</span><span>' + XS.albedo.why + '</span>'
    + '<span>Date</span><span>' + (TIME.live ? 'Now, live on your clock: ' + new Date(TIME.t0).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + ', '
      : '') + e.utc + ' UTC, lunar local time ' + fmtLocal(e.local) + ' (JPL DE421)</span>'
    + '<span>Ground</span><span>' + (e.sun_el > 0 ? surfaceK(e.sun_el).toFixed(0) + ' K in the sun, about 100 K in shadow'
      : 'about 95 K, lunar night') + '</span>'
    + '<span>Sun</span><span>' + sunTxt + '</span>'
    + '<span>Earth</span><span>' + earth + '</span>'
    + heritageRow()
    + '</div>';
  const goRow = '<div style="margin:14px 0 4px"><button id="go" disabled>Land and drive</button><span id="loadMsg" style="margin-left:14px;color:var(--dim)"></span>'
    + '<a href="#" id="xpBack" class="xplink" style="margin-left:18px">Back to the globe</a>'
    + '<a href="./" id="xpHome" class="xplink" style="margin-left:18px">Home screen</a></div>';
  const hint = '<p class="hint" style="margin-top:12px">' + (COARSE
    ? 'The pad drives the rover. &minus;1 DAY and +1 DAY move the sun, GLOBE goes back to the globe. Drag to look around, pinch to zoom, tap the battery panel for the power budget.'
    : '[ and ] move the sun a day (shift for 5 days), F full light, N back to now. M goes back to the globe. W A S D drive, Q camera, L lights, E panels, B brush the panels, R drill.')
    + ' The fine ground follows the rover across the 4 km field.</p>';
  // on a short screen the button comes before the table, so it is on screen without scrolling
  card.innerHTML = head + (innerHeight < 560 ? goRow + specs : specs + goRow) + hint;
  $('go').onclick = startRun;
  $('xpBack').onclick = (ev) => { ev.preventDefault(); toGlobe(); };
  $('xpDesign').onclick = openDesign;
}

// Small hook to jump the rover around when demoing a section.
// PRISM.jump(241, 0) puts it at the PSR rim. PRISM.S holds live mission state.
window.PRISM = { manual(on) { MANUAL = on; fakeNow = performance.now(); last = fakeNow; if (on) { prScale = 1; renderer.setPixelRatio(1); if (POST) { POST.composer.setPixelRatio(1); POST.composer.setSize(innerWidth, innerHeight); } } }, step(ms) { fakeNow += ms; frameBody(fakeNow); }, simOnly(ms) { fakeNow += ms; last = fakeNow; if (S.running && !S.over) { const dt = Math.min(0.05, ms / 1000) * S.warp; const n = Math.min(80, Math.max(Math.ceil(dt / 2), Math.ceil(dt * M.SPEED / 0.02))); for (let i = 0; i < n; i++) step(dt / n); soilTick(dt); } easePose(Math.min(0.05, ms / 1000)); }, get SOIL() { return SOIL; }, get TRACKS() { return TRACKS; }, get SINK() { return SINK; }, placeRover, finish, get HF() { return HF; }, get XS() { return XS; }, get HERITAGE() { return HERITAGE; }, get HMOVE() { return HMOVE; }, get VISITS() { return VISITS; }, recenterCore, get EXPLORER() { return EXPLORER; }, get ROCKS() { return ROCKS; }, climbState, updateRockMeshes, saveRunLog, RUNLOG, get nodes() { return nodes; }, S, M, TRIPS, get TRIP() { return TRIP; }, get OPS() { return OPS; }, get camMode() { return camMode; }, set camMode(v) { camMode = v; }, guide, look, camera, rover: () => rover, get PAD() { return PAD; }, inShadow, scene, sun, renderer, THREE, patchLog, sunVis, get scale() { return prScale; }, jump(sx, sy = 0, yaw = null) { S.x = sx; S.z = -sy; if (yaw !== null) S.yaw = yaw * Math.PI / 180; S.sunVis = inShadow(sx, sy) ? 0 : 1; sunVis.value = 0.02 + 0.98 * S.sunVis; placeRover(true); camSnap = true; } };

$('go').disabled = true;
// On a phone the run starts full screen, turned sideways, where the browser allows
// it (Android Chrome; iPhone Safari has no full screen for pages, so the hint
// suggests turning the phone instead). It needs the tap that starts the run.
function goFull() {
  if (!COARSE || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation && screen.orientation.lock ? screen.orientation.lock('landscape') : null))
    .catch(() => {});
}
function sidewaysHint() {
  if (COARSE && innerHeight > innerWidth) setTimeout(() => note('Turn the phone sideways for a wider view'), 4500);
}
function startRun() {
  goFull();
  sidewaysHint();
  if (EXPLORE) {
    placeRover(true);
    updateRockMeshes(true);
    S.wh = M.BATT_WH; S.ecell = M.E_NOM;
    if (TIME.live) S.warp = 1;
    $('screen').style.display = 'none';
    setupTouch();
    setupLook();
    S.running = true;
    note('Landed. ' + (M.SUN_EL > 0 ? 'Sun ' + M.SUN_EL.toFixed(1) + ' deg up' : 'Lunar night, lights on')
      + (M.EARTH_EL > 0 ? '' : '. Earth is below the horizon: no link'));
    if (HMOVE) setTimeout(() => note(HMOVE.n.split(',')[0] + ' is ' + HMOVE.keep + ' m straight ahead. '
      + (HMOVE.keep > 30 ? 'You start just outside NASA\'s ' + (HMOVE.keep - 15) + ' m artifact boundary. Drive in to look; a real visit would stay out'
        : 'You start clear of its hardware. NASA asks visitors to keep 3 m from a descent stage, 1 m from everything else')), 4300);
    if (M.SUN_EL <= 0) S.lights = true;
    hud();
    lightLabel();
    if (MINI) {
      layoutMini();
      requestAnimationFrame(layoutMini); setTimeout(layoutMini, 700);
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => layoutMini()); ro.observe($('tl')); ro.observe($('bl')); }
      $('blRisk').onclick = () => { document.body.classList.toggle('riskopen'); hud(); layoutMini(); };
      MINI.update({ x: S.x, y: -S.z, yaw: S.yaw, sunAz: M.SUN_AZ, sunEl: M.SUN_EL, earthAz: M.EARTH_AZ, earthEl: M.EARTH_EL }, true);
    }
    return;
  }
  const tr = document.querySelector('input[name=trip]:checked');
  const tv = tr ? +tr.value : 1;
  if (tv === 0 && TABLE) {
    // the real sky over the site right now
    TRIP = { n: 0, day: 0, dates: 'now, live', edge: 0, s1: 0, s2: 0 };
    TIME.live = true; TIME.t0 = Date.now();
    setEphem(ephemAt(TABLE, PRISM_SITE.lat, PRISM_SITE.lon, PRISM_SITE.h, hoursAt(TABLE, TIME.t0)));
    rebake();
    setTimeout(lightLabel, 0);
  } else {
    TRIP = TRIPS[tv - 1] || TRIPS[0];
    TIME.live = false;
    TIME.t0 = Date.parse(HF.ephem[TRIP.n - 1].utc.replace(' ', 'T') + ':00Z');
    // the sun and Earth for this trip's date, and the terrain lit to match
    if (EPH !== HF.ephem[TRIP.n - 1]) { setEphem(HF.ephem[TRIP.n - 1]); rebake(); }
  }
  const rk = document.querySelector('input[name=rocks]:checked');
  const kk = rk ? +rk.value : M.ROCK_K;
  if (kk !== M.ROCK_K || !ROCKS) { M.ROCK_K = kk; makeRocks(); }
  placeRover(true);
  updateRockMeshes(true);
  S.wh = M.BATT_WH; S.ecell = M.E_NOM;
  $('screen').style.display = 'none';
  setupTouch();
  setupLook();
  S.running = true;
  advance(0);
  hud();
}
$('go').onclick = startRun;
if (GLOBE) {
  // straight to the whole Moon, no mission terrain to load
  const g = QS.get('globe').split(',').map(Number);
  openExplorer(g.length >= 2 && g.every(isFinite) ? { lat: g[0], lon: g[1], alt: g[2] || 120 } : null)
    .catch((e) => { $('loadMsg').textContent = 'load failed: ' + e.message; });
} else {
  boot().catch((e) => {
    $('loadMsg').textContent = 'load failed: ' + e.message + (EXPLORE ? '. Back to the globe with M, or reload' : '');
    if (EXPLORE) addEventListener('keydown', (ev) => { if (ev.key.toLowerCase() === 'm') toGlobe(); });
  });
}
if ($('xpTitle')) $('xpTitle').onclick = (e) => { e.preventDefault(); location.href = location.pathname + '?globe'; };
// Home: back to the title screen. Mid run it asks for a second press first, so a
// stray tap does not throw away a drive.
function goHome(e) {
  if (e) e.preventDefault();
  const b = $('homeBtn');
  const busy = S.running && !S.over && (S.odo > 2 || S.t > 60);
  if (busy && b && !b.classList.contains('arm')) {
    b.classList.add('arm');
    b.querySelector('.hl').textContent = 'Leave run?';
    clearTimeout(goHome.t);
    goHome.t = setTimeout(() => { b.classList.remove('arm'); b.querySelector('.hl').textContent = 'Home'; }, 3000);
    return;
  }
  location.href = location.pathname;
}
if ($('lightBtn')) {
  $('lightBtn').addEventListener('pointerdown', (e) => e.stopPropagation());
  $('lightBtn').addEventListener('click', (e) => { e.preventDefault(); toggleLight(); });
}
if ($('homeBtn')) {
  $('homeBtn').addEventListener('pointerdown', (e) => e.stopPropagation());
  $('homeBtn').addEventListener('click', goHome);
}
function openDesign(e) {
  if (e) e.preventDefault();
  import('./design.js').then((m) => m.openDesigner(DESIGN));
}
if ($('rvName')) $('rvName').textContent = DESIGN.name;
if ($('rvEdit')) $('rvEdit').onclick = openDesign;
window.PRISM.DESIGN = DESIGN;
window.PRISM.WINGS = WINGS;
window.PRISM.light = { toggleLight, bestLight, litAt, at(ms) { const st = siteNow(); return ephemAt(TABLE, st.lat, st.lon, st.h, hoursAt(TABLE, ms)); }, get TABLE() { return TABLE; }, beams() { return [pose.bL, pose.bR]; }, get FULL() { return FULL; }, get sunSeen() { return sunSeen; }, get halo() { return sunHalo.material.opacity; } };
window.PRISM.openDesign = openDesign;
