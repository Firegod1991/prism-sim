// The explore mini map. Shaded relief from the three ground grids (1.5 m patch,
// 8 m field, 168 m horizon), the rover and its track, the lander, hardware
// already on the Moon, the IAU named craters around, the sun and Earth on the
// rim, and the name of the crater the rover is in, linked to its entry in the
// USGS Gazetteer of Planetary Nomenclature. "No name" when it is in none.
// Crater rims are the Gazetteer's center and diameter, drawn as circles.

const SPANS = [400, 4000, 40000];                       // metres across the map
const LABEL = ['400 m', '4 km', '40 km'];
// astronaut named features that are not craters
const NOT_CRATER = /Mount|Mountain|Massif|Valley|Scarp|Hills|Front|Mantle|Cleft|Complex|Plain|Terrace|Ravine|Flat|Cluster/;
const COUNTRY = { USA: '#5cc8ff', USSR: '#ff6b6b', Russia: '#ff9a7a', China: '#ffd24d', India: '#ffa94d',
  Japan: '#ff8fc4', ESA: '#ad9cff', Israel: '#8ef0c8' };
const DEG = Math.PI / 180;
const USGS = 'https://planetarynames.wr.usgs.gov/Feature/';
const dir8 = (a) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((((a % 360) + 360) % 360) / 45) % 8];
const km = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km');
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createMinimap({ root, XS, grids, heritage, visits, names, lander }) {
  root.innerHTML = '<div class="mmhead"><span>Map</span><span id="mmScale">400 m</span>'
    + '<button id="mmOut" title="Zoom out">&minus;</button><button id="mmIn" title="Zoom in">+</button></div>'
    + '<canvas id="mmCv" title="Click to zoom"></canvas>'
    + '<div class="mmname" id="mmName">No name</div><div class="mmsub" id="mmSub"></div>';
  const $ = (id) => root.querySelector('#' + id);
  const cv = $('mmCv');
  let zoom = 0, last = 0, lastName = 0, inside = null;
  const setZoom = (z) => { zoom = (z + 3) % 3; $('mmScale').textContent = LABEL[zoom] + ' across'; last = 0; };
  setZoom(0);
  root.addEventListener('pointerdown', (e) => e.stopPropagation());
  cv.addEventListener('click', () => setZoom(zoom + 1));
  $('mmIn').addEventListener('click', () => setZoom(Math.max(0, zoom - 1)));
  $('mmOut').addEventListener('click', () => setZoom(Math.min(2, zoom + 1)));

  // every named crater the rover or the widest view could reach
  const craters = [];
  const R = 1737.4, s1 = Math.sin(XS.lat * DEG), c1 = Math.cos(XS.lat * DEG);
  for (const f of names.f || []) {
    const crater = f.c === 'AA' || f.c === 'S' || (f.c === 'LF' && !NOT_CRATER.test(f.n));
    if (!crater || !(f.d > 0)) continue;
    const cc = s1 * Math.sin(f.la * DEG) + c1 * Math.cos(f.la * DEG) * Math.cos((f.lo - XS.lon) * DEG);
    const dk = R * Math.acos(Math.max(-1, Math.min(1, cc)));
    if (dk > f.d / 2 + 45) continue;
    const [x, y] = XS.xy(f.la, f.lo);
    craters.push({ n: f.n, id: f.id, d: f.d, yr: f.y, x, y, r: f.d * 500 });
  }
  craters.sort((a, b) => b.r - a.r);                     // big first, small drawn on top
  const near = (visits || []).map(([n, co, y, ty, la, lo]) => { const [x, yy] = XS.xy(la, lo); return { n, co, x, y: yy }; })
    .filter((v) => Math.hypot(v.x, v.y) < 30000);

  // shaded relief, lit from the northwest at 45 deg as maps are
  const imgs = [null, null, null];
  let coreKey = '';
  function shade(G, ex) {
    const nx = G.nx, ny = G.ny, h = G.h, st = G.step;
    const c = document.createElement('canvas'); c.width = nx; c.height = ny;
    const g = c.getContext('2d'), im = g.createImageData(nx, ny), d = im.data;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < h.length; k++) { const v = h[k]; if (v > -900) { if (v < lo) lo = v; if (v > hi) hi = v; } }
    const lx = -0.5, ly = 0.5, lz = Math.SQRT1_2;
    for (let i = 0; i < nx; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < nx - 1 ? i + 1 : i;
      for (let j = 0; j < ny; j++) {
        const j0 = j > 0 ? j - 1 : j, j1 = j < ny - 1 ? j + 1 : j;
        const gx = ex * (h[i1 * ny + j] - h[i0 * ny + j]) / ((i1 - i0) * st);
        const gy = ex * (h[i * ny + j1] - h[i * ny + j0]) / ((j1 - j0) * st);
        const sh = Math.max(0, (-gx * lx - gy * ly + lz) / Math.sqrt(gx * gx + gy * gy + 1));
        const e = (h[i * ny + j] - lo) / Math.max(1, hi - lo);
        const v = 28 + 170 * sh + 26 * e;
        const p = ((ny - 1 - j) * nx + i) * 4;
        d[p] = v; d[p + 1] = v * 0.97; d[p + 2] = v * 0.92; d[p + 3] = 255;
      }
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  function image(L) {
    const G = grids()[L];
    if (!G) return null;
    if (L === 0) { const k = G.x0 + ',' + G.y0; if (k !== coreKey) { imgs[0] = shade(G, 1); coreKey = k; } }
    else if (!imgs[L]) imgs[L] = shade(G, L === 1 ? 1.6 : 3);
    return imgs[L];
  }

  const trail = [];
  function update(st, force) {
    const now = performance.now();
    if (!trail.length || Math.hypot(st.x - trail[trail.length - 1][0], st.y - trail[trail.length - 1][1]) > 1) {
      trail.push([st.x, st.y]);
      if (trail.length > 6000) trail.splice(0, 1000);
    }
    if (force || now - lastName > 1000) { lastName = now; nameAt(st); }
    if (!force && now - last < 250) return;
    last = now;
    draw(st);
  }

  // the crater the rover is in: the smallest named rim around it
  function nameAt(st) {
    let best = null, nearest = null, nd = Infinity;
    for (const c of craters) {
      const d = Math.hypot(st.x - c.x, st.y - c.y);
      if (d < c.r && (!best || c.r < best.r)) best = c;
      if (d >= c.r && d - c.r < nd) { nd = d - c.r; nearest = c; }
    }
    inside = best;
    const link = (c) => '<a href="' + USGS + c.id + '" target="_blank" rel="noopener" title="' + esc(c.n) + ' in the USGS Gazetteer of Planetary Nomenclature">' + esc(c.n) + '</a>';
    const where = (c) => { const a = Math.atan2(c.x - st.x, c.y - st.y) / DEG; return dir8(a); };
    if (best) {
      const d = Math.hypot(st.x - best.x, st.y - best.y);
      $('mmName').innerHTML = link(best);
      $('mmSub').innerHTML = (best.d >= 1 ? best.d.toFixed(best.d < 10 ? 1 : 0) + ' km' : Math.round(best.d * 1000) + ' m') + ' crater, '
        + (d < 30 ? 'at its center' : 'center ' + km(d) + ' ' + where(best) + ', rim ' + km(best.r - d) + ' away')
        + (best.yr ? '. IAU ' + best.yr : '');
    } else {
      $('mmName').textContent = 'No name';
      $('mmSub').innerHTML = nearest ? 'Not in a named crater. Nearest: ' + link(nearest) + ', rim ' + km(nd) + ' ' + where(nearest) : 'Not in a named crater';
    }
  }

  function draw(st) {
    const W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#06080c'; c.fillRect(0, 0, W, H);
    const k = W / SPANS[zoom], cx = W / 2, cy = H / 2;
    const X = (x) => cx + (x - st.x) * k, Y = (y) => cy - (y - st.y) * k;
    const gs = grids();
    c.imageSmoothingEnabled = true;
    for (let L = Math.min(2, zoom + 1); L >= zoom; L--) {
      const G = gs[L], im = image(L);
      if (!G || !im) continue;
      const s = G.step;
      c.drawImage(im, X(G.x0 - s / 2), Y(G.y0 + (G.ny - 1) * s + s / 2), G.nx * s * k, G.ny * s * k);
    }
    // the drivable field
    const F = gs[1];
    if (F && zoom > 0) {
      c.setLineDash([4, 4]); c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
      const a = F.x0 + 20, b = F.y0 + 20, e = (F.nx - 1) * F.step - 40;
      c.strokeRect(X(a), Y(b + e), e * k, e * k);
      c.setLineDash([]);
    }
    // named craters
    c.font = '10px ui-monospace, Menlo, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const cr of craters) {
      const rp = cr.r * k;
      if (rp < 2.5) continue;
      const px = X(cr.x), py = Y(cr.y);
      if (px + rp < 0 || px - rp > W || py + rp < 0 || py - rp > H) continue;
      if (rp > 4 * Math.hypot(W, H) && cr !== inside) continue;
      c.strokeStyle = cr === inside ? 'rgba(120,210,255,.95)' : 'rgba(120,190,255,.5)';
      c.lineWidth = cr === inside ? 1.6 : 1;
      c.beginPath(); c.arc(px, py, rp, 0, Math.PI * 2); c.stroke();
      if (rp > 16 && px > 0 && px < W && py > 0 && py < H) {
        c.fillStyle = 'rgba(190,225,255,.9)'; c.fillText(cr.n, px, py);
      }
    }
    // NASA's artifact boundaries and the hardware already here
    if (heritage) {
      c.setLineDash([3, 3]); c.strokeStyle = 'rgba(255,179,71,.9)';
      for (const z of heritage.zones) if (z.r > 20) { c.beginPath(); c.arc(X(z.x), Y(-z.z), z.r * k, 0, Math.PI * 2); c.stroke(); }
      c.setLineDash([]);
      for (const o of heritage.hard) {
        const big = /descent/.test(o.name), s = Math.max(big ? 4 : 2.5, o.r * 2 * k);
        c.fillStyle = big ? '#d6a64a' : /flag/.test(o.name) ? '#ff6b6b' : '#cfd3d8';
        c.fillRect(X(o.x) - s / 2, Y(-o.z) - s / 2, s, s);
      }
    }
    for (const v of near) {
      const px = X(v.x), py = Y(v.y);
      if (px < -4 || px > W + 4 || py < -4 || py > H + 4) continue;
      c.fillStyle = COUNTRY[v.co] || '#fff';
      c.beginPath(); c.arc(px, py, 3, 0, Math.PI * 2); c.fill();
      c.textAlign = 'left'; c.fillText(v.n.split(',')[0], px + 5, py); c.textAlign = 'center';
    }
    // the lander, the track, the rover
    if (lander) { c.fillStyle = '#5cc8ff'; c.fillRect(X(lander[0]) - 3, Y(lander[1]) - 3, 6, 6); }
    if (trail.length > 1) {
      c.strokeStyle = 'rgba(92,200,255,.85)'; c.lineWidth = 1.5; c.beginPath();
      trail.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))));
      c.lineTo(cx, cy); c.stroke();
    }
    c.save(); c.translate(cx, cy); c.rotate(st.yaw);
    c.fillStyle = '#ffffff'; c.strokeStyle = '#05070b'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, 5); c.lineTo(-2, 0); c.lineTo(-5, -5); c.closePath(); c.stroke(); c.fill();
    c.restore();
    // the sun and Earth on the map's edge, at their azimuths; dim when below the horizon
    const mark = (az, el, col, glyph) => {
      const a = az * DEG, ux = Math.cos(a), uy = -Math.sin(a);
      const t = Math.min((W / 2 - 9) / Math.max(1e-6, Math.abs(ux)), (H / 2 - 9) / Math.max(1e-6, Math.abs(uy)));
      const px = cx + ux * t, py = cy + uy * t;
      c.globalAlpha = el > 0 ? 1 : 0.35; c.fillStyle = col; c.font = '12px sans-serif'; c.fillText(glyph, px, py); c.globalAlpha = 1;
    };
    mark(st.sunAz, st.sunEl, '#ffd27a', '☀');
    mark(st.earthAz, st.earthEl, '#8fd0ff', '●');
    // north and the scale
    c.font = '10px ui-monospace, Menlo, monospace';
    c.fillStyle = 'rgba(255,255,255,.85)'; c.fillText('N', W - 10, 10);
    c.beginPath(); c.moveTo(W - 10, 15); c.lineTo(W - 13, 22); c.lineTo(W - 7, 22); c.closePath(); c.fill();
    const nice = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].find((m) => m * k > 40) || 20000;
    c.fillRect(8, H - 9, nice * k, 2); c.textAlign = 'left'; c.fillText(km(nice), 8, H - 16);
  }

  return { update, setZoom, get zoom() { return zoom; }, get inside() { return inside; } };
}
