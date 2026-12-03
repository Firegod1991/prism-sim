/*
 * A landing site anywhere on the Moon, built in the browser from public data.
 *
 *  Ground shape  LROC WAC GLD100 stereo terrain, with LOLA toward the poles, read
 *                as numbers from Lunaserv, the ASU map server behind the JMARS
 *                desktop app (layer luna_wac_dtm_numeric_meters_absolute). About
 *                100 m posts in whole metres, out to 21 km for the horizon.
 *  Below 100 m   Nobody has mapped it outside a few NAC and LOLA sites, so it is
 *                statistical: fractal roughness scaled from this site's own DEM
 *                roughness (Hurst exponent 0.85), and craters 2 to 128 m at the
 *                lunar equilibrium density with Pike's shapes. The same hash
 *                everywhere, so a site always comes out the same.
 *  Rocks         Golombek and Rapp model; abundance from the LRO Diviner rock
 *                abundance at the site, scaled so the Chang'e 3 landing site
 *                (Diviner 0.47 percent) gives the 1.25 percent Chang'e 3 counted.
 *  Sun, Earth    JPL DE421 sub points every 2 hours through 2029, topocentric.
 *
 * Local frame: x east, y north, metres from the landing point. Heights are
 * relative to the landing point and include the curvature of the Moon.
 */
export const RM = 1737400;
const DEG = Math.PI / 180;
const LS = 'https://wms.im-ldi.com/?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&FORMAT=image/vicar';
const DTM = 'luna_wac_dtm_numeric_meters_absolute';
const RA_LAYER = 'luna_lro_diviner_rockabundance';
const RA_CE3 = 0.0047, K_CE3 = 0.0125;
export const TRIP1_MS = Date.UTC(2029, 2, 21, 12);   // the mission's first PSR trip, 2029-03-21 12:00 UTC

// --- map server ---------------------------------------------------------------
// The server is public and sometimes slow: wait up to 50 s, then try once more.
async function vicar(url, tries = 2) {
  let buf;
  for (let k = 0; k < tries; k++) {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 50000);
    try {
      const r = await fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: ac.signal });
      if (!r.ok) throw new Error('the map server answered ' + r.status);
      buf = await r.arrayBuffer();
      clearTimeout(timer);
      break;
    } catch (e) {
      clearTimeout(timer);
      if (k === tries - 1) throw new Error(e.name === 'AbortError' ? 'the map server did not answer in time' : e.message);
    }
  }
  const head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(2048, buf.byteLength)));
  const g = (k) => { const m = new RegExp('\\b' + k + "=\\s*'?([A-Z0-9]+)").exec(head); return m ? m[1] : null; };
  const lbl = +g('LBLSIZE'), nl = +g('NL'), ns = +g('NS');
  if (!lbl || !nl || !ns || buf.byteLength < lbl + nl * ns * 4) throw new Error('the map server sent no elevation data');
  const le = (g('REALFMT') || 'RIEEE') === 'RIEEE';
  const dv = new DataView(buf, lbl, nl * ns * 4);
  const data = new Float32Array(nl * ns);
  for (let i = 0; i < data.length; i++) data[i] = dv.getFloat32(i * 4, le);
  return { nl, ns, data };
}

// polar stereographic, metres, as the IAU2000:30120 / 30118 codes define it
function stereo(lat, lon, south) {
  const rho = 2 * RM * Math.tan((90 - Math.abs(lat)) * DEG / 2);
  return [rho * Math.sin(lon * DEG), (south ? 1 : -1) * rho * Math.cos(lon * DEG)];
}

// One elevation tile around the site, about 100 m a pixel, metres above 1737.4 km.
async function fetchDEM(lat, lon, halfM, px, onMsg) {
  let T;
  if (Math.abs(lat) >= 75) {
    const south = lat < 0, [X, Y] = stereo(lat, lon, south), h = halfM * 1.05;
    const bb = [X - h, Y - h, X + h, Y + h];
    const t = await vicar(LS + '&LAYERS=' + DTM + '&SRS=' + (south ? 'IAU2000:30120' : 'IAU2000:30118')
      + '&BBOX=' + bb.map((v) => v.toFixed(0)).join(',') + '&WIDTH=' + px + '&HEIGHT=' + px);
    T = { kind: 'ps', south, bb, ...t };
  } else {
    const dLat = halfM / RM / DEG * 1.05, dLon = Math.min(170, dLat / Math.cos(lat * DEG));
    const la0 = lat - dLat, la1 = lat + dLat, l0 = lon - dLon, l1 = lon + dLon;
    const nx = Math.round(px * Math.min(1.6, dLon * Math.cos(lat * DEG) / dLat));
    const get = (a, b, n) => vicar(LS + '&LAYERS=' + DTM + '&SRS=EPSG:4326&BBOX=' + [a, la0, b, la1].map((v) => v.toFixed(6)).join(',')
      + '&WIDTH=' + n + '&HEIGHT=' + px);
    let t;
    if (l0 >= -180 && l1 <= 180) t = await get(l0, l1, nx);
    else {
      // the box crosses 180 deg: two requests, joined into one unwrapped grid
      const cut = l0 < -180 ? l0 + 360 : 180, west = l0 < -180 ? [l0 + 360, 180] : [l0, 180];
      const east = l0 < -180 ? [-180, l1] : [-180, l1 - 360];
      const nW = Math.max(2, Math.round(nx * (west[1] - west[0]) / (l1 - l0))), nE = Math.max(2, nx - nW);
      const [A, B] = await Promise.all([get(west[0], west[1], nW), get(east[0], east[1], nE)]);
      const data = new Float32Array(px * (nW + nE));
      for (let j = 0; j < px; j++) {
        data.set(A.data.subarray(j * nW, j * nW + nW), j * (nW + nE));
        data.set(B.data.subarray(j * nE, j * nE + nE), j * (nW + nE) + nW);
      }
      t = { nl: px, ns: nW + nE, data };
      void cut;
    }
    T = { kind: 'll', lon0: l0, lon1: l1, lat0: la0, lat1: la1, ...t };
  }
  // radius to elevation; anything not a lunar radius is a hole to fill
  const d = T.data;
  let bad = 0;
  for (let i = 0; i < d.length; i++) {
    const e = d[i] - RM;
    d[i] = Math.abs(e) < 12000 ? e : NaN;
    if (d[i] !== d[i]) bad++;
  }
  if (bad === d.length) throw new Error('no elevation data here');
  for (let pass = 0; bad && pass < 200; pass++) {
    bad = 0;
    const c = d.slice();
    for (let j = 0; j < T.nl; j++) {
      for (let i = 0; i < T.ns; i++) {
        const k = j * T.ns + i;
        if (c[k] === c[k]) continue;
        let s = 0, n = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= T.ns || jj >= T.nl) continue;
          const v = c[jj * T.ns + ii];
          if (v === v) { s += v; n++; }
        }
        if (n) d[k] = s / n; else bad++;
      }
    }
  }
  // GLD100 comes in whole metres; a light binomial pass takes the stair steps out
  const sm = new Float32Array(d.length);
  for (let j = 0; j < T.nl; j++) {
    for (let i = 0; i < T.ns; i++) {
      let s = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = Math.min(T.ns - 1, Math.max(0, i + di)), jj = Math.min(T.nl - 1, Math.max(0, j + dj));
          const ww = (di ? 1 : 2) * (dj ? 1 : 2);
          s += d[jj * T.ns + ii] * ww; w += ww;
        }
      }
      sm[j * T.ns + i] = s / w;
    }
  }
  T.data = sm;
  return T;
}

const cubic = (p0, p1, p2, p3, t) => p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
function bicubic(T, fx, fy) {
  const { ns, nl, data } = T;
  const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const row = (j) => {
    const o = Math.min(nl - 1, Math.max(0, j)) * ns;
    const c = (i) => data[o + Math.min(ns - 1, Math.max(0, i))];
    return cubic(c(ix - 1), c(ix), c(ix + 1), c(ix + 2), tx);
  };
  return cubic(row(iy - 1), row(iy), row(iy + 1), row(iy + 2), ty);
}
function demAt(T, lat, lon) {
  if (T.kind === 'ps') {
    const [X, Y] = stereo(lat, lon, T.south), [x0, y0, x1, y1] = T.bb;
    return bicubic(T, (X - x0) / (x1 - x0) * T.ns - 0.5, (y1 - Y) / (y1 - y0) * T.nl - 0.5);
  }
  let L = lon;
  while (L < T.lon0 - 1) L += 360;
  while (L > T.lon1 + 1) L -= 360;
  return bicubic(T, (L - T.lon0) / (T.lon1 - T.lon0) * T.ns - 0.5, (T.lat1 - lat) / (T.lat1 - T.lat0) * T.nl - 0.5);
}

// --- noise and craters ----------------------------------------------------------
function hash32(a, b, c) {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const GX = new Float32Array(256), GY = new Float32Array(256);
for (let i = 0; i < 256; i++) { GX[i] = Math.cos(i / 256 * 2 * Math.PI); GY[i] = Math.sin(i / 256 * 2 * Math.PI); }
function perlin(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (i, j, dx, dy) => { const h = hash32(i, j, seed) & 255; return GX[h] * dx + GY[h] * dy; };
  const a = g(ix, iy, fx, fy), b = g(ix + 1, iy, fx - 1, fy);
  const c = g(ix, iy + 1, fx, fy - 1), d = g(ix + 1, iy + 1, fx - 1, fy - 1);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}
const OCT = [128, 64, 32, 16, 8, 4, 2];                // wavelengths, m
const HURST = 0.85;

// craters per hashed cell, three bands with one Poisson draw each
// fresh craters get rarer with size: they degrade before the next impact resets them
const BANDS = [{ d0: 2, d1: 8, cell: 16, fresh: 0.4 }, { d0: 8, d1: 32, cell: 64, fresh: 0.2 }, { d0: 32, d1: 128, cell: 256, fresh: 0.1 }];
for (const b of BANDS) b.lam = 0.0794 * (b.d0 ** -2 - b.d1 ** -2) * b.cell * b.cell;
function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeGround(seed, rough) {
  const cache = new Map();
  function cell(bi, ci, cj) {
    const key = bi * 1e12 + (ci + 5e5) * 1e6 + (cj + 5e5);
    let L = cache.get(key);
    if (L) return L;
    const B = BANDS[bi], rnd = mulberry(hash32(ci, cj, seed + 101 * (bi + 1)));
    let n = 0;
    { const e = Math.exp(-B.lam); let p = 1; do { n++; p *= rnd(); } while (p > e); n--; }
    L = [];
    for (let k = 0; k < n; k++) {
      const cx = (ci + rnd()) * B.cell, cy = (cj + rnd()) * B.cell;
      const D = 1 / Math.sqrt(B.d0 ** -2 - rnd() * (B.d0 ** -2 - B.d1 ** -2));
      const fresh = rnd() < B.fresh;
      const dd = D * (fresh ? 0.08 + 0.135 * rnd() : 0.04 + 0.06 * rnd());
      const r = D / 2;
      // the lander chose clear ground: no small crater under it, and it is not
      // sitting in the bowl of a big one
      if (Math.hypot(cx, cy) < (D < 32 ? r + 6 : r * 1.25)) continue;
      L.push({ cx, cy, r, dd, rim: (fresh ? 0.184 : 0.08) * dd });
    }
    if (cache.size > 40000) cache.clear();
    cache.set(key, L);
    return L;
  }
  function craters(x, y, dMin) {
    let z = 0;
    for (let bi = 0; bi < 3; bi++) {
      const B = BANDS[bi];
      if (B.d1 <= dMin) continue;
      const ci = Math.floor(x / B.cell), cj = Math.floor(y / B.cell);
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          const L = cell(bi, ci + di, cj + dj);
          for (let k = 0; k < L.length; k++) {
            const c = L[k];
            if (c.r * 2 < dMin) continue;
            const dx = x - c.cx, dy = y - c.cy, q = (dx * dx + dy * dy) / (c.r * c.r);
            if (q >= 9) continue;
            if (q < 1) z += -c.dd + (c.dd + c.rim) * q;
            else z += c.rim * Math.pow(q, -1.5);
          }
        }
      }
    }
    return z;
  }
  // amplitude per octave so the roughness falls off with the Hurst law
  const amp = OCT.map((l) => rough * Math.pow(l / 16, HURST));
  function fbm(x, y, lMin) {
    let z = 0;
    for (let o = 0; o < OCT.length; o++) {
      const l = OCT[o];
      if (l < lMin) break;
      z += amp[o] * perlin(x / l, y / l, seed + o * 7919);
    }
    return z;
  }
  return { craters, fbm, cell };
}

// --- sun and Earth ---------------------------------------------------------------
function unit(lat, lon) {
  const a = lat * DEG, b = lon * DEG;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}
function topo(lat, lon, hM, blat, blon, distKm) {
  const u = unit(lat, lon), r = (RM + hM) / 1000, b = unit(blat, blon);
  const d = [b[0] * distKm - u[0] * r, b[1] * distKm - u[1] * r, b[2] * distKm - u[2] * r];
  const dl = Math.hypot(d[0], d[1], d[2]);
  const east = [-Math.sin(lon * DEG), Math.cos(lon * DEG), 0];
  const north = [u[1] * east[2] - u[2] * east[1], u[2] * east[0] - u[0] * east[2], u[0] * east[1] - u[1] * east[0]];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return { el: Math.asin(dot(d, u) / dl) / DEG, az: ((Math.atan2(dot(d, east), dot(d, north)) / DEG) % 360 + 360) % 360, dist: dl };
}
// Time in the tables is hours from the table's start (E.start_utc); the rest of
// the game works in UTC milliseconds.
const t0Of = (E) => (E.t0 ??= Date.parse(E.start_utc));
export const hoursAt = (E, ms) => (ms - t0Of(E)) / 3600e3;
export const msAt = (E, tH) => t0Of(E) + tH * 3600e3;
export const inTable = (E, ms) => { const h = hoursAt(E, ms); return h >= 0 && h <= (E.n - 1) * E.step_h; };
export function utcOf(E, tH) {
  return new Date(msAt(E, tH)).toISOString().slice(0, 16).replace('T', ' ');
}
export function ephemAt(E, lat, lon, hM, tH) {
  const k = Math.max(0, Math.min(E.n - 1.0001, tH / E.step_h)), i = Math.floor(k), f = k - i;
  const a = E.rows[i], b = E.rows[i + 1];
  const L = (p, q) => p + (q - p) * f, LL = (p, q) => p + ((((q - p) % 360) + 540) % 360 - 180) * f;
  const slat = L(a[0], b[0]), slon = LL(a[1], b[1]), elat = L(a[3], b[3]), elon = LL(a[4], b[4]);
  const s = topo(lat, lon, hM, slat, slon, L(a[2], b[2]) * 149597870.7);
  const e = topo(lat, lon, hM, elat, elon, L(a[5], b[5]));
  // local solar time on a 24 hour lunar clock
  const ha = ((lon - slon) % 360 + 540) % 360 - 180;
  const out = { n: 0, utc: utcOf(E, tH), tH, ms: msAt(E, tH), sun_el: s.el, sun_az: s.az, sun_au: L(a[2], b[2]),
    earth_el: e.el, earth_az: e.az, earth_km: e.dist, local: (12 + ha / 15 + 24) % 24,
    sub_sun: [slat, slon], sub_earth: [elat, elon] };
  if (a.length >= 11) {
    // what Earth shows: the point on Earth with the Moon overhead, and Earth's
    // spin axis turned into this site's east, north and up
    out.sublunar = [L(a[6], b[6]), LL(a[7], b[7])];
    const p = [L(a[8], b[8]), L(a[9], b[9]), L(a[10], b[10])];
    const u = unit(lat, lon), east = [-Math.sin(lon * DEG), Math.cos(lon * DEG), 0];
    const north = [u[1] * east[2] - u[2] * east[1], u[2] * east[0] - u[0] * east[2], u[0] * east[1] - u[1] * east[0]];
    const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
    const n = Math.hypot(p[0], p[1], p[2]) || 1;
    out.earth_pole = [dot(p, east) / n, dot(p, north) / n, dot(p, u) / n];
  }
  return out;
}
// The surface temperature of sunlit regolith from the sun's height (a level,
// grey surface in radiative balance: albedo 0.12, emissivity 0.95), and about
// 95 K through the lunar night.
export function surfaceK(sunEl) {
  return sunEl > 0 ? Math.max(95, 384 * Math.pow(Math.sin(sunEl * DEG), 0.25)) : 95;
}
// A good default: the sun climbing through about 20 deg in the morning in the
// lunar day around the mission's first trip, or as high as it gets near a pole.
export function pickTime(E, lat, lon, hM) {
  const pts = [], T_TRIP1 = hoursAt(E, TRIP1_MS);
  for (let t = T_TRIP1 - 384; t <= T_TRIP1 + 384; t += 2) pts.push([t, ephemAt(E, lat, lon, hM, t).sun_el]);
  const max = Math.max(...pts.map((p) => p[1]));
  if (max < 6) return pts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const target = Math.min(20, max * 0.7);
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i - 1][1] < target && pts[i][1] >= target) {
      if (!best || Math.abs(pts[i][0] - T_TRIP1) < Math.abs(best - T_TRIP1)) best = pts[i][0];
    }
  }
  return best ?? pts.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

// --- the site ----------------------------------------------------------------------
async function rockAbundance(lat, lon) {
  if (Math.abs(lat) > 60) return { k: K_CE3, ra: null, why: 'Diviner rock abundance stops at 60 deg, so the Chang\'e 3 value is used' };
  try {
    const d = 2000 / RM / DEG, dl = d / Math.cos(lat * DEG);
    const lo0 = Math.max(-180, lon - dl), lo1 = Math.min(180, lon + dl);
    const t = await vicar(LS + '&LAYERS=' + RA_LAYER + '&SRS=EPSG:4326&BBOX='
      + [lo0, lat - d, lo1, lat + d].map((v) => v.toFixed(5)).join(',') + '&WIDTH=7&HEIGHT=7');
    const v = Array.from(t.data).filter((x) => x >= 0 && x < 1);
    if (!v.length) throw new Error('none');
    const ra = v.reduce((a, b) => a + b, 0) / v.length;
    if (ra <= 0) return { k: K_CE3, ra: 0, why: 'Diviner reads zero here, so the Chang\'e 3 value is used' };
    const k = Math.min(0.08, Math.max(0.004, K_CE3 * ra / RA_CE3));
    return { k, ra, why: 'Diviner rock abundance ' + (ra * 100).toFixed(2) + ' %, scaled to Chang\'e 3' };
  } catch (e) {
    return { k: K_CE3, ra: null, why: 'Diviner unavailable, so the Chang\'e 3 value is used' };
  }
}

// Ground brightness from the LROC WAC mosaic: mean of the lit pixels over 4 km,
// against the highland average the mission ground is drawn for. The mosaic is a
// display stretch, so the ratio is softened (power 0.6) to match normal albedo:
// mare about 0.6 of the highlands, fresh bright ejecta about 1.3. Toward the
// poles the mosaic is dominated by shading, so the highland value is kept.
const WAC_PNG = 'https://wms.im-ldi.com/?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&STYLES=&FORMAT=image/png&LAYERS=luna_wac_global';
const WAC_HIGHLAND = 86;
async function albedoAt(lat, lon) {
  const fade = Math.min(1, Math.max(0, (65 - Math.abs(lat)) / 10));
  if (fade <= 0) return { tint: 1, wac: null, why: 'Highland brightness kept: the WAC mosaic near the poles is mostly shading' };
  try {
    const d = 2000 / RM / DEG, dl = Math.min(20, d / Math.cos(lat * DEG));
    const lo0 = Math.max(-180, lon - dl), lo1 = Math.min(180, lon + dl);
    const url = WAC_PNG + '&SRS=EPSG:4326&BBOX=' + [lo0, lat - d, lo1, lat + d].map((v) => v.toFixed(5)).join(',') + '&WIDTH=48&HEIGHT=48';
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
    let bmp;
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      bmp = await createImageBitmap(await r.blob());
    } finally { clearTimeout(to); }
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    const cx = cv.getContext('2d'); cx.drawImage(bmp, 0, 0);
    const px = cx.getImageData(0, 0, cv.width, cv.height).data;
    let sum = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) {
      const g = (px[i] + px[i + 1] + px[i + 2]) / 3;
      if (px[i + 3] > 200 && g > 10) { sum += g; n++; }
    }
    if (n < 50) throw new Error('too few lit pixels');
    const wac = sum / n;
    const raw = Math.min(1.4, Math.max(0.55, Math.pow(wac / WAC_HIGHLAND, 0.6)));
    const tint = 1 + (raw - 1) * fade;
    const kind = tint < 0.8 ? 'dark mare' : tint > 1.15 ? 'bright, fresh ground' : 'highland';
    return { tint, wac, why: tint.toFixed(2) + ' of the highland average from the LROC WAC mosaic (' + kind + ')' };
  } catch (e) {
    return { tint: 1, wac: null, why: 'WAC mosaic unavailable, highland brightness kept' };
  }
}

export async function buildSite({ lat, lon, ephem, t }, onMsg = () => {}) {
  lat = Math.max(-89.95, Math.min(89.95, lat));
  const la0 = lat * DEG, lo0 = lon * DEG, sl = Math.sin(la0), cl = Math.cos(la0);
  // local x east, y north to latitude and longitude, azimuthal equidistant
  // and back: latitude and longitude to local metres east and north
  const xy = (la, lo) => {
    const p = la * DEG, dl = (lo - lon) * DEG;
    const cc = Math.max(-1, Math.min(1, sl * Math.sin(p) + cl * Math.cos(p) * Math.cos(dl)));
    const c = Math.acos(cc), az = Math.atan2(Math.sin(dl) * Math.cos(p), cl * Math.sin(p) - sl * Math.cos(p) * Math.cos(dl));
    return [RM * c * Math.sin(az), RM * c * Math.cos(az)];
  };
  const ll = (x, y) => {
    const rho = Math.hypot(x, y);
    if (rho < 1e-6) return [lat, lon];
    const c = rho / RM, az = Math.atan2(x, y), sc = Math.sin(c), cc = Math.cos(c);
    const p = Math.asin(sl * cc + cl * sc * Math.cos(az));
    const q = lo0 + Math.atan2(Math.sin(az) * sc * cl, cc - sl * Math.sin(p));
    return [p / DEG, ((q / DEG + 540) % 360) - 180];
  };

  const t0 = performance.now();
  const tick = setInterval(() => onMsg('reading LRO terrain from the Lunaserv map server, '
    + Math.round((performance.now() - t0) / 1000) + ' s'), 1000);
  onMsg('reading LRO terrain from the Lunaserv map server');
  let T, rock, albedo;
  try {
    [T, rock, albedo] = await Promise.all([fetchDEM(lat, lon, 22000, 460), rockAbundance(lat, lon), albedoAt(lat, lon)]);
  } finally { clearInterval(tick); }
  const elevLL = (x, y) => { const [a, b] = ll(x, y); return demAt(T, a, b); };
  const e0 = elevLL(0, 0);
  // height in the local frame: elevation less e0, dropped by the curvature
  const base = (x, y) => { const e = elevLL(x, y); return (RM + e) * Math.cos(Math.hypot(x, y) / RM) - (RM + e0); };

  // Roughness below the DEM, extrapolated from the DEM's own roughness: the RMS
  // height change over 200 m around the site, scaled to 16 m by the Hurst law.
  let s2 = 0, n2 = 0;
  for (let i = -12; i <= 12; i++) {
    for (let j = -12; j <= 12; j++) {
      const x = i * 200, y = j * 200;
      const z = elevLL(x, y), zx = elevLL(x + 200, y), zy = elevLL(x, y + 200);
      s2 += (zx - z) ** 2 + (zy - z) ** 2; n2 += 2;
    }
  }
  const nu200 = Math.sqrt(s2 / n2);
  const nu16 = Math.min(1.6, Math.max(0.18, nu200 * Math.pow(16 / 200, HURST)));
  const seed = hash32(Math.round(lat * 1e4), Math.round(lon * 1e4), 2029) & 0x7fffffff;
  // Equilibrium craters alone give about 1.2 m RMS change over 16 m (4 deg RMS
  // slope), already in the lunar range; the fractal adds half the site's own
  // extrapolated roughness on top. 0.891 m is this noise's 16 m change at unit
  // amplitude.
  const G = makeGround(seed, nu16 * 0.5 / 0.891);

  const grid = (x0, y0, step, nx, ny, fn) => {
    const h = new Float32Array(nx * ny);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) h[i * ny + j] = fn(x0 + i * step, y0 + j * step);
    return h;
  };
  const bil = (g, x, y) => {
    const fi = Math.min(g.nx - 1.0001, Math.max(0, (x - g.x0) / g.step)), fj = Math.min(g.ny - 1.0001, Math.max(0, (y - g.y0) / g.step));
    const i = fi | 0, j = fj | 0, u = fi - i, v = fj - j, h = g.h, ny = g.ny;
    return (h[i * ny + j] * (1 - u) + h[(i + 1) * ny + j] * u) * (1 - v)
      + (h[i * ny + j + 1] * (1 - u) + h[(i + 1) * ny + j + 1] * u) * v;
  };
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const edge = (g, x, y) => Math.min(x - g.x0, g.x0 + (g.nx - 1) * g.step - x, y - g.y0, g.y0 + (g.ny - 1) * g.step - y);

  onMsg('building 42 km of terrain for the horizon');
  await new Promise((r) => setTimeout(r, 0));
  const FAR = { n: 251, nx: 251, ny: 251, step: 168, x0: -21000, y0: -21000 };
  FAR.h = grid(FAR.x0, FAR.y0, FAR.step, 251, 251, base);

  onMsg('building 4 km of drivable ground, craters 16 m and up');
  await new Promise((r) => setTimeout(r, 0));
  const MID = { nx: 501, ny: 501, step: 8, x0: -2000, y0: -2000 };
  MID.h = grid(MID.x0, MID.y0, MID.step, 501, 501, (x, y) => {
    const f = bil(FAR, x, y), w = ss(0, 260, edge(MID, x, y));
    if (w <= 0) return f;
    return f + w * (base(x, y) + G.fbm(x, y, 32) + G.craters(x, y, 16) - f);
  });

  onMsg('building the 1.5 m landing area, craters 2 m and up');
  await new Promise((r) => setTimeout(r, 0));
  const CORE = { nx: 321, ny: 321, step: 1.5, x0: -240, y0: -240 };
  CORE.h = grid(CORE.x0, CORE.y0, CORE.step, 321, 321, (x, y) => {
    const m = bil(MID, x, y), w = ss(0, 30, edge(CORE, x, y));
    if (w <= 0) return m;
    return m + w * (base(x, y) + G.fbm(x, y, 2) + G.craters(x, y, 2) - m);
  });

  // draw order: the finer grid covers the coarser one, which is pushed under it
  const hd = MID.h.slice();
  for (let i = 0; i < MID.nx; i++) {
    for (let j = 0; j < MID.ny; j++) {
      const x = MID.x0 + i * MID.step, y = MID.y0 + j * MID.step;
      if (edge(CORE, x, y) > MID.step + 2) hd[i * MID.ny + j] -= 30;
    }
  }
  for (let i = 0; i < 251; i++) {
    for (let j = 0; j < 251; j++) {
      const x = FAR.x0 + i * FAR.step, y = FAR.y0 + j * FAR.step;
      if (edge(MID, x, y) > FAR.step + 4) FAR.h[i * 251 + j] -= 60;
    }
  }

  // slope of the ground the lander sits on, from the DEM over 200 m
  const sx = (elevLL(100, 0) - elevLL(-100, 0)) / 200, sy = (elevLL(0, 100) - elevLL(0, -100)) / 200;
  const slope = Math.atan(Math.hypot(sx, sy)) / DEG;
  const tH = t ?? pickTime(ephem, lat, lon, e0);
  const eph = ephemAt(ephem, lat, lon, e0, tH);

  // The 1.5 m patch can be rebuilt anywhere inside the 4 km field, so the fine
  // detail follows the rover: same functions, so it matches what was there.
  const fillCore = (h, x0, y0) => {
    const R = { x0, y0, step: CORE.step, nx: CORE.nx, ny: CORE.ny };
    for (let i = 0; i < R.nx; i++) {
      for (let j = 0; j < R.ny; j++) {
        const x = x0 + i * R.step, y = y0 + j * R.step;
        const m = bil(MID, x, y), w = ss(0, 30, edge(R, x, y));
        h[i * R.ny + j] = w <= 0 ? m : m + w * (base(x, y) + G.fbm(x, y, 2) + G.craters(x, y, 2) - m);
      }
    }
  };
  const HF = { ...CORE, mid: { ...MID, hd }, dem: null, psr: null, ephem: [eph],
    src: { near: 'LROC WAC GLD100 and LOLA (Lunaserv, ASU), about 100 m, plus statistical detail', far: 'same' } };
  return {
    HF, FAR, e0, lat, lon, slope, nu200, nu16, rock, albedo, eph, tH, ll, xy, fillCore,
    res: T.kind === 'ps' ? 'polar stereographic' : 'lat lon',
    demRes: Math.round((T.kind === 'ps' ? (T.bb[2] - T.bb[0]) : (T.lat1 - T.lat0) * DEG * RM) / T.nl),
  };
}
