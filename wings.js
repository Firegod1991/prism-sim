// Solar wings: the hinge linkage, the screw actuator, the dust brush, the end
// switches and the stow interlock, from the Prism mechanism sketch "Panel hinge
// and brush" (concept, mm). Logic only: the simulator reads the angles, lengths
// and positions from here and draws them.
//
// Geometry (sketch view A, left wing; the right wing is a mirror). In a wing's
// own frame u runs along the panel from the hinge axis to the free edge and n
// points outboard. Body pin A at (250, -150) mm, panel lug B 100 mm along the
// panel. Pin to pin 212.1 mm stowed, 353.6 mm at 90 deg, 141.4 mm of travel on a
// 1 mm lead screw, lever arm 70.7 to 99.5 mm.
//
// Rules from the sketch notes: one motor runs at a time; motors are off once a
// wing is on its stop; both STOWED switches must read true before the rover
// drives; a brush fault never blocks stow.

export const WING = {
  LUG_R: 0.100,                 // m, panel lug from the hinge axis (item 5)
  PIN_A: [0.250, -0.150],       // m, body pin (item 9), along the panel and inboard
  LEAD: 0.001,                  // m a turn, lead screw (item 7)
  PANEL_L: 1.32,
  STROKE: 1.240,                // m, brush beam travel (sketch view C)
  HOME: 0.0135,                 // m, beam centre at HOME, the strip just off the first cell
  STRIP_W: 0.018,               // m, soft strip, also the width it shades on the cells
  LIFT: 0.006,                  // m, strip lift on the return (item 21)
  COLS: 16, ROWS: 8,            // 128 cells, 80 x 40 mm pitch
  CELL_U0: 0.06, CELL_PU: 0.08, CELL_GU: 0.075,
  SEG: 0.005,                   // m, dust is kept in 5 mm strips along the panel
};
const NSEG = Math.ceil(WING.PANEL_L / WING.SEG);

export function linkage(th) {
  const bu = WING.LUG_R * Math.cos(th), bn = WING.LUG_R * Math.sin(th);
  const du = bu - WING.PIN_A[0], dn = bn - WING.PIN_A[1];
  const L = Math.hypot(du, dn);
  return { L, arm: Math.abs(WING.PIN_A[0] * bn - WING.PIN_A[1] * bu) / L, heading: Math.atan2(dn, du) };
}
// pin to pin length grows steadily from 0 to about 149 deg, so it inverts cleanly
export function thetaFromL(L) {
  let a = 0, b = 2.4;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (linkage(m).L < L) a = m; else b = m; }
  return (a + b) / 2;
}
export const L_STOW = linkage(0).L;

// cell glass of column i along the panel
const colSpan = (i) => {
  const c = WING.CELL_U0 + i * WING.CELL_PU;
  return [c - WING.CELL_GU / 2, c + WING.CELL_GU / 2];
};

export class Wings {
  // o: openDeg, hingeS (s to swing one wing), hingeW, brushW (W while moving),
  //    brushV (m/s), brushEff (share of the dust one pass takes off), brush (fitted)
  constructor(o = {}) {
    this.o = Object.assign({ openDeg: 90, hingeS: 40, hingeW: 10, brushW: 7, brushV: 0.02, brushEff: 0.8, brush: true }, o);
    this.thOpen = Math.min(140, Math.max(1, this.o.openDeg)) * Math.PI / 180;
    this.L_OPEN = linkage(this.thOpen).L;
    this.v = (this.L_OPEN - L_STOW) / this.o.hingeS;          // screw speed, m/s
    this.w = [0, 1].map(() => ({
      L: L_STOW, th: 0, s: 0, lift: 0, dir: 0,
      dust: new Float32Array(NSEG), clean: 0,
      jam: false, derated: false,
    }));
    this.queue = [];
    this.job = null;
    this.target = 0;                   // 0 stowed, 1 open
    this.motorT = 0;                   // s the current motor has run
    this.log = [];
  }
  // ---- switches -----------------------------------------------------------
  stowedSw(k) { return this.w[k].th < 0.5 * Math.PI / 180; }
  openSw(k) { return this.w[k].th > this.thOpen - 0.5 * Math.PI / 180; }
  homeSw(k) { return this.w[k].s < 0.002; }
  farSw(k) { return this.w[k].s > WING.STROKE - 0.002; }
  // mobility enable: both STOWED switches, no mechanism moving
  stowed() { return this.stowedSw(0) && this.stowedSw(1) && !this.busy(); }
  busy() { return !!this.job || this.queue.length > 0; }
  // 0 stowed to 1 fully open, the mean of the two wings
  get panels() { return (this.w[0].th + this.w[1].th) / 2 / this.thOpen; }
  moving() { return this.job ? this.job.t : null; }
  // ---- commands -----------------------------------------------------------
  deploy() {
    this.target = 1;
    this.queue = [{ t: 'hinge', k: 0, to: 1 }, { t: 'hinge', k: 1, to: 1 }];
    if (this.job && this.job.t === 'hinge' && this.job.to === 0) this.job = null;
  }
  stow() {
    this.target = 0;
    const q = [];
    // the brush goes home first, lifted; a jammed brush is left where it is
    for (const k of [0, 1]) if (!this.homeSw(k) && !this.w[k].jam) q.push({ t: 'brushBack', k });
    q.push({ t: 'hinge', k: 1, to: 0 }, { t: 'hinge', k: 0, to: 0 });
    this.queue = q;
    if (this.job && (this.job.t === 'brushOut' || (this.job.t === 'hinge' && this.job.to === 1))) this.job = null;
  }
  toggle() { if (this.target) this.stow(); else this.deploy(); return this.target; }
  brush() {
    if (!this.o.brush) return false;
    for (const k of [0, 1]) {
      if (this.w[k].jam) continue;
      if (!this.homeSw(k)) this.queue.push({ t: 'brushBack', k });
      this.queue.push({ t: 'brushOut', k }, { t: 'brushBack', k });
    }
    return true;
  }
  jamBrush(k) { this.w[k].jam = true; if (this.job && this.job.k === k && this.job.t.startsWith('brush')) this.job = null; }
  // ---- time ---------------------------------------------------------------
  // advance dt s; returns the mechanism power drawn (W) and what moved
  step(dt) {
    let W = 0;
    while (dt > 1e-9) {
      if (!this.job) {
        this.job = this.queue.shift() || null;
        this.motorT = 0;
        if (!this.job) break;
        if (this.job.t === 'brushOut') { const w = this.w[this.job.k]; w.clean = WING.HOME - WING.STRIP_W / 2; w.lift = 0; }
        if (this.job.t === 'brushBack') this.w[this.job.k].lift = WING.LIFT;
      }
      const j = this.job, w = this.w[j.k];
      let used = dt;
      if (j.t === 'hinge') {
        const goal = j.to ? this.L_OPEN : L_STOW;
        const need = Math.abs(goal - w.L) / this.v;
        used = Math.min(dt, need);
        w.L += Math.sign(goal - w.L) * this.v * used;
        if (used >= need - 1e-9) { w.L = goal; this.job = null; }
        w.th = w.L <= L_STOW + 1e-7 ? 0 : thetaFromL(w.L);
        W = Math.max(W, this.o.hingeW);
      } else {
        const out = j.t === 'brushOut', goal = out ? WING.STROKE : 0;
        const need = Math.abs(goal - w.s) / this.o.brushV;
        used = Math.min(dt, need);
        w.s += (out ? 1 : -1) * this.o.brushV * used;
        if (out) this.sweep(j.k);
        if (used >= need - 1e-9) { w.s = goal; this.job = null; if (!out) w.lift = 0; }
        W = Math.max(W, this.o.brushW);
      }
      this.motorT += used;
      dt -= used;
    }
    for (const w of this.w) w.derated = w.jam && w.s > 0.002;
    return W;
  }
  // the strip takes dust off every 5 mm strip its leading edge has passed
  sweep(k) {
    const w = this.w[k], edge = WING.HOME + w.s + WING.STRIP_W / 2;
    const i0 = Math.max(0, Math.floor(w.clean / WING.SEG)), i1 = Math.min(NSEG - 1, Math.floor(edge / WING.SEG));
    for (let i = i0; i <= i1; i++) {
      const mid = (i + 0.5) * WING.SEG;
      if (mid > w.clean && mid <= edge) w.dust[i] *= 1 - this.o.brushEff;
    }
    w.clean = Math.max(w.clean, edge);
  }
  // ---- dust and output ----------------------------------------------------
  addDust(dd, cap = 0.3) {
    for (const w of this.w) for (let i = 0; i < NSEG; i++) w.dust[i] = Math.min(cap, w.dust[i] + dd);
  }
  setDust(d) { for (const w of this.w) w.dust.fill(d); }
  // light reaching column i, 0 to 1: the clean share of its glass, less the part
  // the brush shades if the sun is on the cells
  colLight(k, i, shade) {
    const w = this.w[k], [a, b] = colSpan(i);
    let sum = 0, n = 0;
    for (let s = Math.floor(a / WING.SEG); s * WING.SEG < b; s++) {
      const mid = (s + 0.5) * WING.SEG;
      if (mid < a || mid > b) continue;
      sum += 1 - w.dust[s]; n++;
    }
    let f = n ? sum / n : 1;
    if (shade) {
      const c = WING.HOME + w.s, o = Math.max(0, Math.min(b, c + WING.STRIP_W / 2) - Math.max(a, c - WING.STRIP_W / 2));
      f *= 1 - o / WING.CELL_GU;
    }
    return f;
  }
  // The panel's output as a share of clean: the cells are taken as eight strings
  // of 16 along the panel with a bypass diode per string (TBR with Power), so each
  // string runs at the current of its darkest cell and the panel follows its
  // darkest column.
  factor(k, shade = true) {
    let f = 1;
    for (let i = 0; i < WING.COLS; i++) f = Math.min(f, this.colLight(k, i, shade));
    return f;
  }
  // the dust the panel's output sees, 0 to 1
  dustLoss(k) { return 1 - this.factor(k, false); }
  colDust(k, i) { return 1 - this.colLight(k, i, false); }
  status(k) {
    const w = this.w[k], j = this.job && this.job.k === k ? this.job : null;
    const deg = (w.th * 180 / Math.PI).toFixed(0);
    if (j && j.t === 'hinge') return (j.to ? 'opening ' : 'stowing ') + deg + ' deg';
    if (j && j.t === 'brushOut') return 'brushing ' + Math.round(w.s / WING.STROKE * 100) + ' %';
    if (j && j.t === 'brushBack') return 'brush returning';
    if (w.jam && w.s > 0.002) return (this.stowedSw(k) ? 'stowed' : deg + ' deg') + ', brush stuck';
    return this.stowedSw(k) ? 'stowed' : this.openSw(k) ? 'open ' + deg + ' deg' : deg + ' deg';
  }
}
