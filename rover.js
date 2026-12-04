// Rover design: every number the simulator uses to model the rover, with its unit
// and where it came from. The default is the Prism rover as designed in December
// 2026. Anyone can load their own design as JSON, edit it on the design screen, or
// share it as a link; the physics, power, thermal and comms models all read from it.
//
// Field: [group, path, label, unit, default, min, max, source]
// Sources: Prism = the Prism design (December 2026); Parts = the Prism parts list;
// DS = the manufacturer's datasheet; "assumed" = an engineering estimate.

export const FIELDS = [
  ['Rover', 'name', 'Name', '', 'Prism', null, null, 'Shown on the HUD and the briefing'],
  ['Rover', 'notes', 'Notes', '', 'Prism baseline, December 2026', null, null, 'Free text, saved with the design'],

  ['Body', 'body.mass_kg', 'Mass', 'kg', 157.5, 5, 3000, 'Prism mechanical design: the frame carries the 157.5 kg rover'],
  ['Body', 'body.length_m', 'Chassis length', 'm', 1.30, 0.2, 6, 'Prism chassis 1.30 x 1.08 x 0.40 m'],
  ['Body', 'body.width_m', 'Chassis width', 'm', 1.08, 0.2, 6, 'Prism chassis'],
  ['Body', 'body.height_m', 'Chassis height', 'm', 0.40, 0.05, 3, 'Prism chassis'],
  ['Body', 'body.clearance_m', 'Belly clearance', 'm', 0.175, 0.02, 2, 'Prism: 0.15 m, raised 25 mm by the 200 mm wheels (stowed height 0.89 to 0.915 m)'],
  ['Body', 'body.cg_height_m', 'Centre of mass height', 'm', 0.445, 0.05, 4, 'Assumed 0.42 m plus the 25 mm rise, TBR from CAD'],
  ['Body', 'body.stowed_height_m', 'Stowed height', 'm', 0.915, 0.1, 6, 'Prism mechanical design'],

  ['Wheels', 'wheels.diameter_m', 'Wheel diameter', 'm', 0.20, 0.04, 3, 'Prism mechanical design: 200 mm nitinol mesh wheel'],
  ['Wheels', 'wheels.width_m', 'Wheel width', 'm', 0.13, 0.02, 1.5, 'Prism mechanical design: 130 mm'],
  ['Wheels', 'wheels.track_m', 'Track (left to right wheel centres)', 'm', 1.26, 0.2, 8, 'Prism mechanical design'],
  ['Wheels', 'wheels.wheelbase_m', 'Wheelbase (front to rear wheel centres)', 'm', 0.92, 0.2, 8, 'Prism mechanical design'],

  ['Mobility', 'mobility.speed_mps', 'Drive speed in sunlight', 'm/s', 0.10, 0.005, 3, 'Prism operations plan (VIPER reference)'],
  ['Mobility', 'mobility.speed_shadow_mps', 'Drive speed in shadow', 'm/s', 0.05, 0.005, 3, 'Prism operations plan, inside the PSR'],
  ['Mobility', 'mobility.turn_dps', 'Turn rate', 'deg/s', 4, 0.2, 90, 'Assumed, skid steer'],
  ['Mobility', 'mobility.gear_torque_Nm', 'Wheel torque limit, each', 'N m', 5.2, 0.1, 500, 'DS: maxon GPX 22 UP 439:1, continuous'],
  ['Mobility', 'mobility.peak_W', 'Drive power limit, all motors', 'W', 100, 5, 5000, 'Prism mechanical design'],
  ['Mobility', 'mobility.electronics_W', 'Drive electronics while moving', 'W', 30, 0, 500, 'Assumed'],
  ['Mobility', 'mobility.efficiency', 'Drive train efficiency', '', 0.45, 0.05, 1, 'Assumed, motor, gearhead and wheel'],
  ['Mobility', 'mobility.rolling_resistance', 'Rolling resistance coefficient', '', 0.15, 0.01, 1, 'Assumed, mesh wheel on loose regolith'],
  ['Mobility', 'mobility.traction', 'Traction coefficient on regolith', '', 0.55, 0.05, 2, 'Assumed'],
  ['Mobility', 'mobility.rock_friction', 'Wheel on rock friction', '', 0.60, 0.05, 2, 'Assumed'],
  ['Mobility', 'mobility.tilt_warn_deg', 'Slope warning', 'deg', 12, 1, 45, 'Prism design slope'],
  ['Mobility', 'mobility.slip_stop', 'Slip that stops the drive', '', 0.40, 0.05, 1, 'Prism operations plan, contingency'],

  ['Solar', 'solar.cells_per_panel', 'Cells per panel (two panels)', '', 128, 1, 5000, 'Prism: 1.32 x 0.34 m panel'],
  ['Solar', 'solar.cell_length_mm', 'Cell length', 'mm', 80, 5, 300, 'DS: Azur Space 3G30 Advance, 80.15 x 40.15 mm'],
  ['Solar', 'solar.cell_width_mm', 'Cell width', 'mm', 40, 5, 300, 'DS: Azur Space 3G30 Advance'],
  ['Solar', 'solar.efficiency', 'Panel efficiency, clean', '', 0.28, 0.02, 0.6, 'Prism: 150 to 156 W per clean panel'],
  ['Solar', 'solar.dust', 'Dust allowance', '', 0.18, 0, 0.9, 'Prism power design (123 W after dust)'],
  ['Solar', 'solar.regulator_eff', 'Array regulator efficiency', '', 0.96, 0.5, 1, 'DS: AAC Clyde Space STARBUCK range, array regulation over 96 percent'],
  ['Solar', 'solar.hinge_deg', 'Panel deploy angle', 'deg', 90, 0, 180, 'Prism: hinged at the rear, swing out 90 deg when parked'],
  ['Solar', 'solar.hinge_W', 'Hinge motor power while moving', 'W', 10, 0, 200, 'Prism power budget'],
  ['Solar', 'solar.hinge_s', 'Time to open or stow one wing', 's', 40, 1, 600, 'Prism sketch: 141 mm of travel on a 1 mm lead, about 40 s'],
  ['Solar', 'solar.brush_W', 'Brush motor power while moving', 'W', 7, 0, 200, 'Prism: 0.25 A at 28 V running allocation'],
  ['Solar', 'solar.brush_mm_s', 'Brush speed', 'mm/s', 20, 1, 500, 'Assumed: the 1,240 mm stroke inside a 90 s move time out'],
  ['Solar', 'solar.brush_eff', 'Dust one brush pass takes off', '', 0.8, 0, 1, 'Assumed, TBR by bench test: recovered power after 50 passes'],

  ['Battery', 'battery.cells', 'Cells', '', 480, 1, 20000, 'Prism: two strings of 8S30P'],
  ['Battery', 'battery.cell_Wh', 'Energy per cell', 'Wh', 12.5, 0.5, 1000, 'DS: LG INR18650 M36T, 12.50 Wh nominal, 12.10 Wh minimum. A 6.3 kWh total would use the 3.6 Ah rating'],
  ['Battery', 'battery.series', 'Cells in series', '', 8, 1, 400, 'Prism: 8S, 28 V bus'],
  ['Battery', 'battery.dod', 'Depth of discharge allowed', '', 0.80, 0.1, 1, 'Prism: 80 percent'],
  ['Battery', 'battery.charge_eff', 'Charge efficiency, bus to cells', '', 0.95, 0.5, 1, 'Assumed from the STARBUCK range charge path and lithium ion cells'],
  ['Battery', 'battery.discharge_eff', 'Discharge efficiency, cells to bus', '', 0.95, 0.5, 1, 'Assumed: regulator over 97 percent (STARBUCK range) and cell losses'],
  ['Battery', 'battery.charge_min_C', 'Lowest charging temperature', '°C', 0, -40, 40, 'Prism power design, LG M36T'],
  ['Battery', 'battery.charge_max_C', 'Highest charging temperature', '°C', 40, 10, 80, 'Prism power design (LG allows 45 °C)'],
  ['Battery', 'battery.discharge_min_C', 'Lowest discharge temperature', '°C', -20, -60, 20, 'DS: LG M36T'],
  ['Battery', 'battery.return_frac', 'Charge that ends the trip', '', 0.30, 0, 1, 'Prism operations plan: 30 percent reserve'],
  ['Battery', 'battery.shed_frac', 'Charge that sheds heater and cooler', '', 0.20, 0, 1, 'Simulator rule (the Prism design sheds loads at 25.6 V)'],
  ['Battery', 'battery.critical_frac', 'Charge that loses the bus', '', 0.05, 0, 1, 'Simulator rule'],

  ['Loads', 'loads.computer_W', 'Flight computer', 'W', 5, 0, 500, 'Parts: Xiphos Q8, typical (Prism allows 50 W for both computers)'],
  ['Loads', 'loads.watchdog_W', 'Watchdog board', 'W', 5.8, 0, 100, 'PL'],
  ['Loads', 'loads.network_W', 'Internal network', 'W', 8, 0, 100, 'Prism data handling budget'],
  ['Loads', 'loads.radio_rx_W', 'Radio, listening', 'W', 10.3, 0, 200, 'Parts: receive power (no Frontier X figure given)'],
  ['Loads', 'loads.radio_tx_W', 'Radio, transmitting', 'W', 84, 0, 1000, 'Prism telecom design, maximum'],
  ['Loads', 'loads.charge_controller_W', 'Charge controller, idle', 'W', 10, 0, 200, 'DS: AAC Clyde Space STARBUCK MINI, 10 W typical'],
  ['Loads', 'loads.power_boards_W', 'Battery management, power and thermal boards', 'W', 3, 0, 100, 'Prism power budget (1 W each)'],
  ['Loads', 'loads.pdu_loss', 'Distribution loss, share of load', '', 0.076, 0, 0.5, 'Prism: PDU losses 30 W at the 395 W peak'],
  ['Loads', 'loads.cameras_W', 'Cameras', 'W', 4.4, 0, 200, 'Prism: two NISA at 2.2 W average'],
  ['Loads', 'loads.lights_W', 'Lights', 'W', 8.6, 0, 500, 'DS: two Sierra Space lights at 4.3 W'],
  ['Loads', 'loads.hibernate_W', 'Hibernation, whole rover', 'W', 10, 0, 200, 'Prism power design'],

  ['Science', 'science.drill_W', 'Drill, rotary', 'W', 100, 0, 3000, 'Prism mechanical design (parts list: 50 W nominal)'],
  ['Science', 'science.drill_peak_W', 'Drill in hard material', 'W', 195, 0, 3000, 'Prism: 195 W peak, 395 W bus peak'],
  ['Science', 'science.instruments_W', 'Instruments while drilling', 'W', 50, 0, 2000, 'Parts: LIBS 20 W and Raman 30 W'],
  ['Science', 'science.analysis_W', 'Analysis after each hole', 'W', 40, 0, 2000, 'Parts: mass spectrometer'],
  ['Science', 'science.analysis_s', 'Analysis time', 's', 360, 10, 36000, 'Assumed'],
  ['Science', 'science.depth_m', 'Hole depth', 'm', 0.667, 0.01, 10, 'Prism: 2/3 m'],
  ['Science', 'science.rate_loose_mm_min', 'Drill rate, loose regolith', 'mm/min', 30, 0.01, 5000, 'Prism drilling estimate'],
  ['Science', 'science.rate_hard_mm_min', 'Drill rate, ice cemented', 'mm/min', 0.3, 0.001, 5000, 'Prism drilling estimate'],
  ['Science', 'science.hole_limit_h', 'Time limit per hole', 'h', 4, 0.1, 100, 'Prism operations plan'],
  ['Science', 'science.data_GB', 'Data per hole', 'GB', 0.30, 0.001, 100, 'TBR'],
  ['Science', 'science.downlink_Mbps', 'Downlink rate to Earth', 'Mbps', 4, 0.001, 1000, 'Prism telecom design'],

  ['Thermal', 'thermal.box_area_m2', 'Warm box surface', 'm2', 0.78, 0.05, 20, 'Prism thermal design: 0.5 x 0.35 x 0.25 m box'],
  ['Thermal', 'thermal.mli_emittance', 'Blanket effective emittance', '', 0.03, 0.001, 1, 'Prism thermal design: 20 layer MLI'],
  ['Thermal', 'thermal.heat_capacity_kJK', 'Heat capacity of box and battery', 'kJ/K', 35, 1, 1000, 'Estimate: 480 cells about 22 kJ/K plus the deck'],
  ['Thermal', 'thermal.pipe_WK', 'Heat pipes to radiator, conductance', 'W/K', 15.2, 0, 500, 'From the Prism hot case: 151.76 W from a 45 °C plate to a 35 °C radiator'],
  ['Thermal', 'thermal.radiator_m2', 'Radiator area', 'm2', 0.55, 0, 20, 'Prism thermal design, Z-93 white'],
  ['Thermal', 'thermal.radiator_emittance', 'Radiator emittance', '', 0.92, 0.05, 1, 'Z-93 typical'],
  ['Thermal', 'thermal.radiator_absorptance', 'Radiator solar absorptance', '', 0.17, 0, 1, 'Z-93 typical'],
  ['Thermal', 'thermal.sky_view', 'Radiator view to sky', '', 0.90, 0, 1, 'Prism thermal design'],
  ['Thermal', 'thermal.tec_W', 'Backup cooler power', 'W', 20, 0, 500, 'Prism thermal design: backup TEC'],
  ['Thermal', 'thermal.tec_lift_W', 'Backup cooler heat lifted', 'W', 16, 0, 500, 'Prism thermal design: coefficient of performance 0.8'],
  ['Thermal', 'thermal.tec_on_C', 'Cooler on at', '°C', 43, -50, 120, 'Prism thermal design (off at 41 °C)'],
  ['Thermal', 'thermal.plate_max_C', 'Plate limit', '°C', 45, 0, 150, 'Prism thermal design'],
  ['Thermal', 'thermal.heater_W', 'Heater limit while operating', 'W', 15, 0, 500, 'Prism: 15 W heating in the PSR'],
  ['Thermal', 'thermal.hold_C', 'Heater holds the box above', '°C', 5, -40, 40, 'Simulator thermostat, so the battery can still charge'],
  ['Thermal', 'thermal.switch_open_C', 'Radiator switch opens below', '°C', 15, -40, 60, 'Simulator thermostat; the Prism design opens it before entering the PSR'],
  ['Thermal', 'thermal.switch_close_C', 'Radiator switch closes above', '°C', 30, -40, 80, 'Simulator thermostat'],
  ['Thermal', 'thermal.survival_C', 'Survival limit', '°C', -20, -80, 20, 'Prism night case'],
];

const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const set = (o, p, v) => {
  const ks = p.split('.'); let a = o;
  for (let i = 0; i < ks.length - 1; i++) a = a[ks[i]] = a[ks[i]] || {};
  a[ks[ks.length - 1]] = v;
};
export { get as getPath };

export function defaultDesign() {
  const d = {};
  for (const f of FIELDS) set(d, f[1], f[4]);
  return d;
}
export const PRISM = defaultDesign();

// Bring any design object to a full, valid design: missing fields take the
// default, numbers are clamped to the field range, unknown keys are dropped.
export function normalise(src) {
  const d = {};
  for (const [, path, , , def, mn, mx] of FIELDS) {
    let v = src ? get(src, path) : undefined;
    if (typeof def === 'number') {
      v = Number(v);
      if (!isFinite(v)) v = def;
      v = Math.min(mx, Math.max(mn, v));
    } else v = typeof v === 'string' && v.trim() ? v.slice(0, 120) : def;
    set(d, path, v);
  }
  return d;
}

// only what differs from Prism, so a shared link stays short
export function diff(d) {
  const o = {};
  for (const [, path, , , def] of FIELDS) {
    const v = get(d, path);
    if (v !== def) set(o, path, v);
  }
  return o;
}
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export const encode = (d) => b64(JSON.stringify(diff(d)));
export function decode(s) { return normalise(JSON.parse(unb64(s))); }

const KEY = 'prism.design.v1';
// The active design: a #d= link wins, then the last design saved in this
// browser, then Prism.
export function loadDesign() {
  try {
    const m = /[#&]d=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (m) { const d = decode(m[1]); saveDesign(d); return d; }
  } catch (e) { /* a broken link falls through to the saved design */ }
  try {
    const s = localStorage.getItem(KEY);
    if (s) return normalise(JSON.parse(s));
  } catch (e) { /* storage off */ }
  return defaultDesign();
}
export function saveDesign(d) {
  try { localStorage.setItem(KEY, JSON.stringify(diff(d))); } catch (e) { /* storage off */ }
}
export function isPrism(d) { return Object.keys(diff(d)).length === 0; }

const SIGMA = 5.670374e-8;
// Static design checks, the numbers a reviewer asks for first.
export function checks(d) {
  const g = 1.625, W = d.body.mass_kg * g, r = d.wheels.diameter_m / 2;
  const cellA = d.solar.cell_length_mm * d.solar.cell_width_mm * 1e-6;
  const panelClean = 1361 * d.solar.cells_per_panel * cellA * d.solar.efficiency;
  const panelDust = panelClean * (1 - d.solar.dust);
  const bothBus = 2 * panelDust * d.solar.regulator_eff;
  const nom = d.battery.cells * d.battery.cell_Wh;
  const usable = nom * d.battery.dod * d.battery.discharge_eff;
  const L = d.loads, sc = d.science;
  const base = L.computer_W + L.watchdog_W + L.network_W + L.radio_rx_W + L.charge_controller_W + L.power_boards_W;
  const parked = (base + L.cameras_W) * (1 + L.pdu_loss);
  const drilling = (base + sc.drill_W + sc.instruments_W) * (1 + L.pdu_loss);
  const surplus = bothBus - parked;
  const recharge = surplus > 0 ? (nom * d.battery.dod * 0.8) / (surplus * d.battery.charge_eff) : Infinity;   // 20 to 100 percent of usable
  const slope = 12 * Math.PI / 180;
  const designTq = 2 * W * (d.mobility.rolling_resistance * Math.cos(slope) + Math.sin(slope)) / 4 * r;
  const lim = Math.atan(d.mobility.rock_friction) + Math.atan(3 * (d.mobility.traction - d.mobility.rolling_resistance));
  const step = r * (1 - Math.cos(Math.min(lim, Math.PI / 2)));
  const night = d.loads.hibernate_W * 17.5 * 24;
  return {
    weight_N: W,
    battery_nominal_Wh: nom, battery_usable_Wh: usable,
    bus_V: d.battery.series * 3.63,
    panel_clean_W: panelClean, panel_dust_W: panelDust, both_panels_bus_W: bothBus,
    parked_W: parked, drilling_W: drilling,
    recharge_h: recharge,
    psr_hours_at_drilling: usable * 0.7 / drilling,
    night_Wh: night, night_margin: (usable - night) / usable,
    design_torque_Nm: designTq, torque_margin: d.mobility.gear_torque_Nm / designTq,
    step_m: step, climb_limit_deg: lim * 180 / Math.PI,
    tip_side_deg: Math.atan(d.wheels.track_m / 2 / d.body.cg_height_m) * 180 / Math.PI,
    tip_fore_deg: Math.atan(d.wheels.wheelbase_m / 2 / d.body.cg_height_m) * 180 / Math.PI,
    ground_pressure_kPa: W / (4 * d.wheels.width_m * Math.max(0.02, r * 0.35)) / 1000,
    sigma: SIGMA,
  };
}
