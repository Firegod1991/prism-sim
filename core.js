// The physics core (Rust, built to WebAssembly): the rover's rigid bodies on
// deformable regolith, the rocks it touches, sensors and satellites. The page
// gives it heights through ground(x, y) and reads poses, tracks and telemetry.

export class Core {
  static async load(wasmBytes, ground, site, ephem, roverToml, x, y, heading, soil = 'sourcebook') {
    const { instance } = await WebAssembly.instantiate(wasmBytes, { env: { ground_h: (a, b) => ground(a, b) } });
    return new Core(instance.exports, site, ephem, roverToml, x, y, heading, soil);
  }

  constructor(ex, site, ephem, roverToml, x, y, heading, soil) {
    this.ex = ex;
    this.enc = new TextEncoder();
    this.dec = new TextDecoder();
    const a = this.put(typeof site === 'string' ? site : JSON.stringify(site));
    const b = this.put(ephem ? (typeof ephem === 'string' ? ephem : JSON.stringify(ephem)) : null);
    const c = this.put(roverToml || null);
    const d = this.put(soil);
    this.h = ex.core_new(a[0], a[1], b[0], b[1], c[0], c[1], x, y, heading, d[0], d[1]);
    [a, b, c, d].forEach((p) => this.free(p));
    if (!this.h) throw new Error('core: ' + this.text());
    this.dt = ex.core_dt(this.h);
    this.res = ex.core_soil_res(this.h);
    this.tileCells = 64;
  }

  put(s) {
    if (s == null) return [0, 0];
    const bytes = this.enc.encode(s);
    const p = this.ex.alloc(bytes.length);
    new Uint8Array(this.ex.memory.buffer, p, bytes.length).set(bytes);
    return [p, bytes.length];
  }
  free([p, n]) { if (p) this.ex.dealloc(p, n); }
  text() { return this.dec.decode(new Uint8Array(this.ex.memory.buffer, this.ex.out_ptr(), this.ex.out_len()).slice()); }
  json(what, arg = 0) { this.ex.core_json(this.h, what, arg); const t = this.text(); return t ? JSON.parse(t) : null; }

  reset(x, y, heading, soil = null, roverToml = null) {
    const a = this.put(soil), b = this.put(roverToml);
    const r = this.ex.core_reset(this.h, x, y, heading, a[0], a[1], b[0], b[1]);
    this.free(a); this.free(b);
    if (r) throw new Error(this.text());
  }

  step(v, w, steps) { this.ex.core_step(this.h, v, w, steps); }
  time() { return this.ex.core_time(this.h); }
  setUtc(ms) { this.ex.core_set_utc_ms(this.h, ms); }

  // { pos, quat, links: [rad], wheels: [{ spin, steer }] }
  pose() {
    this.ex.core_pose(this.h);
    const a = new Float64Array(this.ex.memory.buffer, this.ex.out_f64_ptr(), this.ex.out_f64_len()).slice();
    const nl = a[7], links = Array.from(a.subarray(8, 8 + nl)), nw = a[8 + nl], wheels = [];
    for (let k = 0; k < nw; k++) wheels.push({ spin: a[9 + nl + 2 * k], steer: a[10 + nl + 2 * k] });
    return { pos: [a[0], a[1], a[2]], quat: [a[3], a[4], a[5], a[6]], links, wheels };
  }

  state() { return this.json(0); }
  rocks() { return this.json(1) || []; }
  sky() { return this.json(2); }
  pnt() { return this.json(3); }
  spec() { return this.json(4); }
  starFix(sigma = 60) { return this.json(5, sigma); }
  passes(hours = 24) { return this.json(6, hours) || []; }

  // tile index pairs: changed since last call, or all with deformation
  tiles(all = false) {
    this.ex.core_tiles(this.h, all ? 1 : 0);
    return new Int32Array(this.ex.memory.buffer, this.ex.out_i32_ptr(), this.ex.out_i32_len()).slice();
  }
  // Float32Array(64 * 64) of net deformation in metres, rows north, or null
  tile(ti, tj) {
    if (!this.ex.core_tile(this.h, ti, tj)) return null;
    return new Float32Array(this.ex.memory.buffer, this.ex.out_f32_ptr(), this.ex.out_f32_len()).slice();
  }
  surface(x, y) { return this.ex.core_surface(this.h, x, y); }
  // host mode: another simulator poses the rover, the core adds soil and rocks.
  // Returns the static sinkage (m) the rover should ride at.
  hostMode() { return this.ex.core_host_mode(this.h); }
  putF64(arr) {
    const n = arr.length, p = this.ex.alloc(n * 8);
    new Float64Array(this.ex.memory.buffer, p, n).set(arr);
    return [p, n * 8];
  }
  // pose [x, y, z, yaw, pitch, roll, link angles..., wheel centres xyz...] reached over n steps
  kin(pose, n) { const [p, b] = this.putF64(pose); this.ex.core_kin(this.h, p, pose.length, n); this.ex.dealloc(p, b); }
  // rocks near the rover: [{ id, x, y, z, a, b, h, rot, n }]
  hostRocks(list) {
    const a = [];
    for (const r of list) a.push(r.id, r.x, r.y, r.z, r.a, r.b, r.h, r.rot, r.n);
    if (!a.length) a.push(0);
    const [p, b] = this.putF64(a);
    this.ex.core_host_rocks(this.h, p, list.length ? a.length : 0);
    this.ex.dealloc(p, b);
  }
  // auto drive to (x, y): null when a route was found, else the reason
  goto(x, y) { return this.ex.core_goto(this.h, x, y) ? this.text() : null; }
  stop() { this.ex.core_stop(this.h); }
  auto() { return this.json(7); }
  placeRock(x, y, d, h, bury) { this.ex.core_place_rock(this.h, x, y, d, h, bury); return this.text(); }
}
