/*
 * Rocks the rover can actually hit.
 *
 * No orbital data can see the rocks that matter to a 150 mm wheel: the best
 * LROC NAC images resolve about 1 m. So positions are generated, but the
 * population follows the size frequency model used for lunar and Mars landing
 * hazard work (Golombek and Rapp 1997; applied to the Moon by Di et al. 2016 at
 * the Chang'e 3 site):
 *
 *   cumulative fraction of area covered by rocks >= D:  F(D) = k exp(-q D)
 *   q = 1.79 + 0.152 / k
 *   cumulative number per m2:  N(D) = (4 q k / pi) (exp(-q D) / D - q E1(q D))
 *
 * k is the total rock abundance (selectable). Rocks are partly buried, standing
 * about half their diameter (0.35 to 0.6 D here). Shapes run from rounded to
 * blocky, a superellipsoid with exponent 2.6, 3.8 or 5.5, one third each: old
 * rocks rounded by micrometeorites, and fresh angular ejecta that a wheel meets
 * like a step. The same analytic shape is drawn and used for contact, so what
 * you see is what the wheels touch.
 *
 * Every rock is fixed by a hash of its cell, so the field is identical on every
 * run and for every player, and it covers the whole 4 km map without storing it.
 */
import * as THREE from 'three';

export const N_SHAPE = [2.6, 3.8, 5.5];   // superellipse exponents: rounded, subangular, blocky
const D_MIN = 0.04;                // 4 cm across, about 2 cm tall: the smallest obstacle the design plans for
const D_SPLIT = 0.20;              // small rocks in 2 m cells, larger ones in 8 m cells
const D_MAX = 4.0;
const C_SMALL = 2, C_LARGE = 8;

function E1(x) {                   // exponential integral, Abramowitz and Stegun 5.1.53 and 5.1.56
  if (x <= 1) {
    return -Math.log(x) - 0.57721566 + 0.99999193 * x - 0.24991055 * x * x
      + 0.05519968 * x ** 3 - 0.00976004 * x ** 4 + 0.00107857 * x ** 5;
  }
  const a = x * x + 2.334733 * x + 0.250621, b = x * x + 3.330657 * x + 1.681534;
  return Math.exp(-x) / x * (a / b);
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function cellSeed(i, j, salt) {
  let h = (i * 374761393 + j * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function poisson(lambda, rnd) {
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gauss(rnd)));
  const L = Math.exp(-lambda);
  let k = 0, p = 1;
  do { k++; p *= rnd(); } while (p > L);
  return k - 1;
}
function gauss(rnd) { return Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2831853 * rnd()); }

export function createRocks({ k, terrainH, exclude }) {
  const q = 1.79 + 0.152 / k;
  const Ncum = (D) => (4 * q * k / Math.PI) * (Math.exp(-q * D) / D - q * E1(q * D));
  // inverse CDF tables for the two size bands
  const band = (d0, d1) => {
    const n = 256, Ds = [], Fs = [];
    const N0 = Ncum(d0), N1 = Ncum(d1);
    for (let i = 0; i < n; i++) {
      const D = d0 * Math.pow(d1 / d0, i / (n - 1));
      Ds.push(D); Fs.push((N0 - Ncum(D)) / (N0 - N1));
    }
    return { density: N0 - N1, sample(u) {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Fs[m] < u) lo = m; else hi = m; }
      const t = (u - Fs[lo]) / Math.max(1e-9, Fs[hi] - Fs[lo]);
      return Ds[lo] + (Ds[hi] - Ds[lo]) * t;
    } };
  };
  const small = band(D_MIN, D_SPLIT), large = band(D_SPLIT, D_MAX);

  const cache = new Map();
  function cell(i, j, big) {
    const key = (big ? 1 : 0) + 2 * ((i + 50000) * 100000 + (j + 50000));
    let list = cache.get(key);
    if (list) return list;
    const C = big ? C_LARGE : C_SMALL, B = big ? large : small;
    const rnd = mulberry(cellSeed(i, j, big ? 77 : 13));
    const n = poisson(B.density * C * C, rnd);
    list = [];
    for (let m = 0; m < n; m++) {
      const sx = (i + rnd()) * C, sy = (j + rnd()) * C;
      const D = B.sample(rnd());
      if (exclude && exclude(sx, sy, D)) { rnd(); rnd(); rnd(); rnd(); continue; }
      const e = 0.18 * (rnd() * 2 - 1);
      const rot = rnd() * Math.PI;
      list.push({ sx, sy, D, a: D / 2 * (1 + e), b: D / 2 * (1 - e),
        h: D * (0.35 + 0.25 * rnd()), rot, c: Math.cos(rot), s: Math.sin(rot),
        z: terrainH(sx, -sy), v: (rnd() * 3) | 0 });
    }
    // a numeric id per rock (cell key and place in the cell), and any move the
    // soil physics made, kept across cache refills
    list.forEach((r, m) => {
      r.id = key * 1000 + m;
      const o = moved.get(r.id);
      if (o) Object.assign(r, o);
    });
    if (cache.size > 60000) cache.clear();
    cache.set(key, list);
    return list;
  }

  // Moved rocks: the physics gives a rock's new base centre and rotation
  // (quaternion in its z up frame). The footprint follows its new heading.
  const moved = new Map();
  function byId(id) {
    const key = Math.floor(id / 1000), m = id - key * 1000;
    const big = key % 2, rest = (key - big) / 2;
    const i = Math.floor(rest / 100000) - 50000, j = rest % 100000 - 50000;
    return cell(i, j, big === 1)[m] || null;
  }
  function move(id, pos, q) {
    const r = byId(id);
    if (!r) return null;
    // heading of the rock's a axis, and the same rotation in the y up frame
    const [x, y, z, w] = q;
    const fx = 1 - 2 * (y * y + z * z), fy = 2 * (x * y + w * z);
    const rot = Math.atan2(fy, fx);
    const k = Math.SQRT1_2;
    // y up frame: conjugate by the quarter turn about x that takes y up to z up
    const qc = [k, 0, 0, k], qi = [-k, 0, 0, k];
    const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
    const o = { sx: pos[0], sy: pos[1], z: pos[2], rot, c: Math.cos(rot), s: Math.sin(rot), q: mul(mul(qi, q), qc) };
    moved.set(id, o);
    Object.assign(r, o);
    return r;
  }

  // height of rock surface above the terrain datum at a point, or -Infinity
  function rockTop(r, sx, sy) {
    const dx = sx - r.sx, dy = sy - r.sy;
    const u = (dx * r.c + dy * r.s) / r.a, v = (-dx * r.s + dy * r.c) / r.b;
    const p = u * u + v * v;
    if (p >= 1) return -Infinity;
    const n = N_SHAPE[r.v];
    return r.z + r.h * Math.pow(1 - Math.pow(p, n / 2), 1 / n);
  }

  // Surface height including rocks. hit.rock is the rock under the point, if any.
  const hit = { rock: null };
  // A rock's centre lies in its own cell, so a neighbour cell only matters when
  // the point is within the largest rock radius of that cell's edge.
  function surfH(sx, sy) {
    let best = terrainH(sx, -sy);
    hit.rock = null;
    for (let b = 0; b < 2; b++) {
      const big = b === 1, C = big ? C_LARGE : C_SMALL, rmax = 0.6 * (big ? D_MAX : D_SPLIT);
      const ci = Math.floor(sx / C), cj = Math.floor(sy / C);
      const ex = sx - ci * C, ey = sy - cj * C;
      const i0 = ex < rmax ? -1 : 0, i1 = C - ex < rmax ? 1 : 0;
      const j0 = ey < rmax ? -1 : 0, j1 = C - ey < rmax ? 1 : 0;
      for (let di = i0; di <= i1; di++) {
        for (let dj = j0; dj <= j1; dj++) {
          const L = cell(ci + di, cj + dj, big);
          for (let m = 0; m < L.length; m++) {
            const r = L[m], dx = sx - r.sx, dy = sy - r.sy, ra = r.a > r.b ? r.a : r.b;
            if (dx * dx + dy * dy >= ra * ra) continue;
            const z = rockTop(r, sx, sy);
            if (z > best) { best = z; hit.rock = r; }
          }
        }
      }
    }
    return best;
  }

  function near(sx, sy, R, dMin, out) {
    const big = dMin >= D_SPLIT;
    const bands = big ? [true] : [false, true];
    for (const b of bands) {
      const C = b ? C_LARGE : C_SMALL;
      const i0 = Math.floor((sx - R) / C), i1 = Math.floor((sx + R) / C);
      const j0 = Math.floor((sy - R) / C), j1 = Math.floor((sy + R) / C);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          for (const r of cell(i, j, b)) {
            if (r.D < dMin) continue;
            const dx = r.sx - sx, dy = r.sy - sy;
            if (dx * dx + dy * dy <= R * R) out.push(r);
          }
        }
      }
    }
    return out;
  }

  return { k, q, Ncum, surfH, hit, near, rockTop, byId, move, moved };
}

// Unit rock: a superellipsoid dome (flat top, steep sides) with a little buried
// skirt, roughened so no two variants look alike. Scaled per rock to (a, h, b).
export function rockGeometries() {
  const out = [];
  for (let v = 0; v < 3; v++) {
    const rnd = mulberry(9001 + v * 31);
    const seg = 14, rings = 8;
    const pos = [], idx = [];
    const bump = [];
    for (let i = 0; i < 6; i++) bump.push([rnd() * 6.28, rnd() * 6.28, 0.05 + rnd() * 0.07, 1 + ((rnd() * 3) | 0)]);
    for (let r = 0; r <= rings + 1; r++) {
      // rings 0..rings cover the dome from the top down to the ground, the last
      // ring is the buried skirt
      const t = r <= rings ? (1 - r / rings) * Math.PI / 2 : 0;
      for (let s = 0; s < seg; s++) {
        const ph = (s / seg) * Math.PI * 2;
        const ne = N_SHAPE[v];
        let rad = r <= rings ? Math.pow(Math.cos(t), 2 / ne) : 1.0;
        let y = r <= rings ? Math.pow(Math.sin(t), 2 / ne) : -0.25;
        let n = 1;
        for (const [a, b, amp, f] of bump) n += amp * Math.sin(ph * f + a) * Math.cos(t * 2 * f + b);
        rad *= Math.min(1.0, n); y *= (0.92 + 0.08 * n);
        pos.push(Math.cos(ph) * rad, y, Math.sin(ph) * rad);
      }
    }
    const top = pos.length / 3;
    pos.push(0, 1, 0);
    for (let s = 0; s < seg; s++) idx.push(top, (s + 1) % seg, s);
    for (let r = 0; r < rings + 1; r++) {
      for (let s = 0; s < seg; s++) {
        const a = r * seg + s, b = r * seg + (s + 1) % seg;
        const c = (r + 1) * seg + s, d = (r + 1) * seg + (s + 1) % seg;
        idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    out.push(g);
  }
  return out;
}
