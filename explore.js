/*
 * The whole Moon.
 *   Imagery  LROC WAC global morphologic mosaic (100 m/px source) from the
 *            Lunaserv map server JMARS uses (wms.im-ldi.com, luna_wac_global):
 *            a global 8k sheet, plus polar stereographic caps poleward of 70 deg
 *            (south 0.30 km/px, north 0.60 km/px) so the poles are not pinched,
 *            and an inner south cap poleward of 80 S at 0.15 km/px around the
 *            Artemis region and the Prism site. Inside about 84 S that cap is the
 *            LROC NAC south pole controlled mosaic, which is clean at the pole
 *            where the WAC mosaic shows seams and fans
 *   Relief   LRO LOLA 118 m DEM via the JMARS map server: 4 samples per degree
 *            globally, and 1.27 km polar stereographic grids poleward of 69 deg
 *   Names    IAU Gazetteer of Planetary Nomenclature, every approved lunar
 *            feature (USGS Astrogeology), with diameter, position and origin
 *   Detail   below 700 km the view streams the same WAC mosaic at up to its
 *            native 100 m/px for the area in view, live from Lunaserv (ASU),
 *            a public map server that allows browser access. Inside the NAC
 *            mosaic (about 84 S to the pole) detail goes down to about 10 m/px
 *   Sun      JPL DE421 subsolar point on the chosen PSR trip date
 * Coordinates are planetocentric, east longitude, on the 1737.4 km sphere.
 */
const R = 1737.4;                            // km, LOLA reference sphere
const DEG = Math.PI / 180;
const CAP_IMG = 612.7;                       // km, half width of the polar imagery (lat 70)
const CAP_DEM = 650.0;                       // km, half width of the polar DEM grids (lat 68.9)
const CAP_IN = 304.0;                        // km, half width of the inner south cap (lat 80)
const LUNASERV = 'https://wms.im-ldi.com/?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&FORMAT=image/jpeg';
const NAC_LAT = -84.2;                       // the NAC south pole mosaic covers about 84 S to the pole
const inNAC = (lat) => lat < NAC_LAT;
const COARSE = matchMedia('(pointer: coarse)').matches;
const TAP_SLOP = COARSE ? 14 : 6;             // px a tap may move and still count as a tap

export async function startExplorer({ renderer, THREE, trip, onExit, onLand, at, sky }) {
  // full size imagery on desktops; phones and small GPUs get half size sheets
  const big = renderer.capabilities.maxTextureSize >= 8192 && !matchMedia('(pointer: coarse)').matches;
  const ui = buildUI(big);
  renderer.setRenderTarget(null);
  renderer.autoClear = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  document.body.classList.remove('intro', 'feedon');

  ui.status('Loading names and LOLA relief');
  const A = './assets/moon/';
  const [names, subs, elev, visits] = await Promise.all([
    fetch(A + 'names.json').then((r) => r.json()),
    fetch(A + 'subpoints.json').then((r) => r.json()),
    loadElevation(A),
    fetch(A + 'visits.json').then((r) => r.json()).catch(() => ({ v: [] }))]);
  ui.status('Loading the LROC WAC mosaic');
  const loader = new THREE.TextureLoader();
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const [tex, texS, texN, texI] = await Promise.all([
    loader.loadAsync(A + (big ? 'wac_8k.jpg' : 'wac_4k.jpg')),
    loader.loadAsync(A + (big ? 'wac_sp_4096.jpg' : 'wac_sp_2048.jpg')),
    loader.loadAsync(A + (big ? 'wac_np_2048.jpg' : 'wac_np_1024.jpg')),
    big ? loader.loadAsync(A + 'wac_spi_4096.jpg') : Promise.resolve(null)]);
  for (const t of [tex, texS, texN, texI]) if (t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; }
  for (const t of [texS, texN, texI]) if (t) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;

  // --- scene ------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020306);
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 250000);
  const sp = sky ? { sun: sky.sun } : subs[Math.max(0, Math.min(subs.length - 1, Math.max(1, trip) - 1))];
  const sunDir = dir(sp.sun[0], sp.sun[1], new THREE.Vector3());
  const sun = new THREE.DirectionalLight(0xffffff, 3.0);
  sun.position.copy(sunDir).multiplyScalar(10000);
  // fill so the night side still reads, far brighter than real earthshine;
  // turn the sunlight off to see any site in full
  const amb = new THREE.AmbientLight(0xffffff, sky ? 0.32 : 0.04);
  scene.add(sun, amb);
  {
    const n = 4000, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(90000);
      p.set([v.x, v.y, v.z], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, color: 0xb8c4d6 })));
  }

  // Latitude rows are denser toward the poles, where the polar DEM grids are
  // finer than the global sheet: 0.05 deg south of 70 S, 0.1 deg north of 70 N.
  const W = big ? 1440 : 960;
  const lats = [];
  const band = (a, b, step) => { for (let t = a; t < b - 1e-9; t += step) lats.push(t); };
  band(-90, -70, big ? 0.05 : 0.1);
  band(-70, 70, big ? 0.25 : 0.375);
  band(70, 90, big ? 0.1 : 0.2);
  lats.push(90);
  const H = lats.length - 1;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((W + 1) * (H + 1) * 3), uv = new Float32Array((W + 1) * (H + 1) * 2);
  const idx = new Uint32Array(W * H * 6);
  let t = 0;
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1;
      idx[t++] = a; idx[t++] = b; idx[t++] = c; idx[t++] = b; idx[t++] = d; idx[t++] = c;
    }
  }
  for (let j = 0; j <= H; j++) {
    for (let i = 0; i <= W; i++) {
      const k = j * (W + 1) + i;
      uv[k * 2] = i / W; uv[k * 2 + 1] = (lats[j] + 90) / 180;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  let exag = 1;
  const _v = new THREE.Vector3();
  function displace() {
    for (let j = 0; j <= H; j++) {
      const lat = lats[j];
      for (let i = 0; i <= W; i++) {
        const lon = -180 + 360 * i / W;
        dir(lat, lon, _v).multiplyScalar(R + elev.at(lat, lon) / 1000 * exag);
        const k = (j * (W + 1) + i) * 3;
        pos[k] = _v.x; pos[k + 1] = _v.y; pos[k + 2] = _v.z;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
  displace();

  // Both materials sample the global sheet, and the polar caps poleward of
  // 70 deg, blended between 70 and 72 deg so there is no seam.
  const capUniforms = { tSouth: { value: texS }, tNorth: { value: texN }, tInner: { value: texI || texS },
    uRm: { value: R }, uRb: { value: CAP_IMG }, uRi: { value: CAP_IN }, uInner: { value: texI ? 1 : 0 },
    tDetail: { value: texS }, uDMode: { value: 0 }, uDBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
  const withCaps = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, capUniforms);
      sh.vertexShader = 'varying vec3 vSph;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n\tvSph = position;');
      sh.fragmentShader = 'varying vec3 vSph;\nuniform sampler2D tSouth;\nuniform sampler2D tNorth;\nuniform sampler2D tInner;\n'
        + 'uniform float uRm;\nuniform float uRb;\nuniform float uRi;\nuniform float uInner;\n'
        + 'uniform sampler2D tDetail;\nuniform float uDMode;\nuniform vec4 uDBox;\n'
        + sh.fragmentShader.replace('#include <map_fragment>', `
#ifdef USE_MAP
  // Polar stereographic coordinates straight from the unit vector, with no
  // asin near the poles, where GPU precision would smear the caps:
  // rho = 2R sin(colat) / (1 + cos(colat)), so x = 2R (-z) / (1 + |y|), y = +-2R x / (1 + |y|).
  vec3 sp3 = normalize( vSph );
  float hz = length( sp3.xz );                               // sine of the colatitude
  float south = step( sp3.y, 0.0 );
  vec2 sxy = 2.0 * uRm * vec2( -sp3.z, ( 2.0 * south - 1.0 ) * sp3.x ) / ( 1.0 + abs( sp3.y ) );
  vec2 puv = clamp( sxy / ( 2.0 * uRb ) + 0.5, 0.0, 1.0 );
  vec4 cS = texture2D( tSouth, puv );
  vec4 cI = texture2D( tInner, clamp( sxy / ( 2.0 * uRi ) + 0.5, 0.0, 1.0 ) );
  cS = mix( cS, cI, uInner * ( 1.0 - smoothstep( 0.1564, 0.1736, hz ) ) * south );   // inner cap inside 81 S, out at 80 S
  vec4 cN = texture2D( tNorth, puv );
  vec4 cG = texture2D( map, vMapUv );
  float w = 1.0 - smoothstep( 0.3090, 0.3420, hz );          // caps inside 72 deg, global sheet outside 70
  vec4 sampledDiffuseColor = mix( cG, south > 0.5 ? cS : cN, w );
  // live detail tile: 1 = lon lat box in degrees, 2 = south polar, 3 = north polar box in km
  vec2 dq = uDMode < 1.5 ? vec2( degrees( atan( -sp3.z, sp3.x ) ), degrees( atan( sp3.y, hz ) ) ) : sxy;
  vec2 duv = ( dq - uDBox.xy ) / ( uDBox.zw - uDBox.xy );
  float hemi = uDMode < 1.5 ? 1.0 : uDMode < 2.5 ? south : 1.0 - south;
  float edge = min( min( duv.x, 1.0 - duv.x ), min( duv.y, 1.0 - duv.y ) );
  float wD = step( 0.5, uDMode ) * hemi * smoothstep( 0.0, 0.05, edge );
  vec4 cD = texture2D( tDetail, clamp( duv, 0.0, 1.0 ) );
  sampledDiffuseColor = mix( sampledDiffuseColor, cD, wD );
  diffuseColor *= sampledDiffuseColor;
#endif`);
    };
    m.customProgramCacheKey = () => 'moonCaps';
    return m;
  };
  const lit = withCaps(new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
  // unlit: the mosaic as LROC published it, no tone mapping
  const flat = withCaps(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const moon = new THREE.Mesh(geo, flat);
  scene.add(moon);

  // selection ring, drawn just above the surface
  const ringGeo = new THREE.BufferGeometry();
  ringGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(129 * 3), 3));
  const ring = new THREE.Line(ringGeo, new THREE.LineBasicMaterial({ color: 0x5cc8ff }));
  ring.visible = false;
  scene.add(ring);
  function drawRing(f) {
    const p = ringGeo.attributes.position.array;
    const c = dir(f.la, f.lo, new THREE.Vector3());
    const e = new THREE.Vector3(0, 1, 0).cross(c);
    if (e.lengthSq() < 1e-8) e.set(1, 0, 0); else e.normalize();
    const nn = new THREE.Vector3().crossVectors(c, e).normalize();
    const ang = (f.d / 2) / R;
    for (let i = 0; i <= 128; i++) {
      const a = i / 128 * Math.PI * 2;
      const v = c.clone().multiplyScalar(Math.cos(ang))
        .addScaledVector(e, Math.sin(ang) * Math.cos(a)).addScaledVector(nn, Math.sin(ang) * Math.sin(a)).normalize();
      const ll = toLatLon(v);
      v.multiplyScalar(R + (elev.at(ll[0], ll[1]) / 1000) * exag + 0.6);
      p.set([v.x, v.y, v.z], i * 3);
    }
    ringGeo.attributes.position.needsUpdate = true;
    ringGeo.computeBoundingSphere();
    ring.visible = true;
  }

  // --- view ---------------------------------------------------------------------
  const PRISM = { n: 'Prism landing site, Nobile Rim 2', c: 'PRISM', d: 0.25, la: -83.68346, lo: 57.00097,
    o: 'Home of the Prism rover. The drivable 5 m LOLA terrain in the mission is centered here.', y: '' };
  const view = { lat: -60, lon: 60, alt: 4200, anim: null };
  const _c = new THREE.Vector3(), _n = new THREE.Vector3(), _off = new THREE.Vector3(), _tg = new THREE.Vector3();
  function place() {
    dir(view.lat, view.lon, _c);
    _tg.copy(_c).multiplyScalar(R + elev.at(view.lat, view.lon) / 1000 * exag);
    // straight down from high up, tilting toward the horizon below 900 km
    const tilt = Math.max(0, Math.min(55, (900 - view.alt) / 900 * 55)) * DEG;
    _n.set(0, 1, 0).addScaledVector(_c, -_c.y);
    if (_n.lengthSq() < 1e-10) _n.set(1, 0, 0); else _n.normalize();
    _off.copy(_c).multiplyScalar(Math.cos(tilt)).addScaledVector(_n, -Math.sin(tilt));
    camera.position.copy(_tg).addScaledVector(_off, view.alt);
    // never inside a mountain, whatever the relief exaggeration
    const [cla, clo] = toLatLon(camera.position);
    const floor = R + Math.max(0, elev.at(cla, clo)) / 1000 * exag + Math.max(2, view.alt * 0.15);
    if (camera.position.length() < floor) camera.position.setLength(floor);
    camera.up.copy(_n);
    camera.lookAt(_tg);
    camera.near = Math.max(0.05, view.alt * 0.01);
    camera.updateProjectionMatrix();
  }
  function flyTo(f, alt) {
    view.anim = { t0: performance.now(), from: { lat: view.lat, lon: view.lon, alt: view.alt },
      to: { lat: f.la, lon: f.lo, alt: alt || Math.max(inNAC(f.la) ? 8 : 40, Math.min(6000, (f.c === 'ST' || f.c === 'PRISM' ? 30 : f.d || 20) * 2.4)) } };
    select(f);
  }
  let selected = null;
  function select(f) {
    selected = f;
    if (f && f.d > 0.5) drawRing(f); else ring.visible = false;
    ui.info(f, names.types);
  }

  // drag to move, wheel or pinch to zoom; the panels keep their own clicks
  const el = renderer.domElement;
  const inUI = (e) => e.target.closest && e.target.closest('.xpbar, #xpinfo, #xpsug, #xpland');
  let drag = null, dragDist = 0;
  const pts = new Map();
  let pinch = 0;
  const pdist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const zoomBy = (f) => {
    view.anim = null;
    detail.still = performance.now();
    view.alt = Math.max(inNAC(view.lat) ? 5 : 35, Math.min(9000, view.alt * f));
  };
  const onDown = (e) => {
    if (inUI(e) || e.button > 0) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    // a second finger turns the drag into a pinch, and no tap follows it
    if (pts.size >= 2) { pinch = pdist(); drag = null; dragDist = 99; return; }
    drag = { x: e.clientX, y: e.clientY }; dragDist = 0; view.anim = null;
  };
  const onMove = (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size >= 2 && pinch) {
      const d = pdist();
      if (d > 8) { zoomBy(pinch / d); pinch = d; }
      return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      dragDist += Math.abs(dx) + Math.abs(dy);
      const k = view.alt / R * 0.9 / innerHeight * 57.3;
      view.lat = Math.max(-89.95, Math.min(89.95, view.lat + dy * k));
      view.lon = wrap(view.lon - dx * k / Math.max(0.05, Math.cos(view.lat * DEG)));
      drag = { x: e.clientX, y: e.clientY };
    }
    hover(e.clientX, e.clientY);
  };
  const onUp = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = 0;
    drag = null;
  };
  const onWheel = (e) => {
    if (inUI(e)) return;
    e.preventDefault();
    zoomBy(Math.exp(Math.max(-200, Math.min(200, e.deltaY)) * 0.0016));
  };
  addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);
  addEventListener('wheel', onWheel, { passive: false });
  el.style.cursor = 'grab';

  // what is under the pointer: the relief surface, found by a few fixed point
  // passes on the ray against a sphere at the local height
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(x, y) {
    ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    let rr = R, la = 0, lo = 0, hit = false;
    for (let it = 0; it < 4; it++) {
      const b = o.dot(d), c = o.lengthSq() - rr * rr, disc = b * b - c;
      if (disc < 0) break;
      const p = o.clone().addScaledVector(d, -b - Math.sqrt(disc));
      [la, lo] = toLatLon(p);
      rr = R + elev.at(la, lo) / 1000 * exag;
      hit = true;
    }
    return hit ? [la, lo] : null;
  }
  function hover(x, y) {
    const ll = pick(x, y);
    if (!ll) { ui.cursor(null); return; }
    const [la, lo] = ll;
    let best = null;
    for (const f of names.f) {
      if (f.d < 1) break;
      const g = gc(la, lo, f.la, f.lo);
      if (g < f.d / 2 && (!best || f.d < best.d)) best = f;
    }
    ui.cursor({ la, lo, z: elev.at(la, lo), f: best });
  }

  // Labels: biggest features first, only those large enough on screen, facing
  // the camera, and not overlapping a label already placed.
  const pool = [];
  function labelFor(i) {
    if (!pool[i]) {
      const d = document.createElement('div');
      d.className = 'xpl';
      d.onclick = () => { if (dragDist < TAP_SLOP) flyTo(d._f); };
      ui.labels.appendChild(d);
      pool[i] = d;
    }
    return pool[i];
  }
  const NOW = sky ? [
    { n: 'Sun overhead now', c: 'SUN', d: 0.01, la: sky.sun[0], lo: sky.sun[1], y: '',
      o: 'The subsolar point at ' + sky.utc + ' UTC. Noon here, and the hottest ground on the Moon, near 390 K.' },
    { n: 'Earth overhead now', c: 'EARTH', d: 0.01, la: sky.earth[0], lo: sky.earth[1], y: '',
      o: 'The sub Earth point at ' + sky.utc + ' UTC. Earth hangs straight up from here and barely moves in the sky.' }] : [];
  const VIS = visits.v.map(([n, co, y, ty, la, lo, note]) => ({ n, c: 'V', co, y: String(y), ty, la, lo, d: 0.05, o: note }));
  let showVisits = false;
  const first = [PRISM].concat(NOW, names.f.filter((f) => f.c === 'ST').map((f) => Object.assign(f, { _first: true })));
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _to = new THREE.Vector3();
  let lastLab = 0;
  const boxes = [];
  function labels(now) {
    if (now - lastLab < 80) return;
    lastLab = now;
    const pxPerKm = innerHeight / (2 * Math.tan(camera.fov * DEG / 2));
    boxes.length = 0;
    let n = 0;
    for (const f of (showVisits ? VIS : []).concat(first, names.f)) {
      if (n >= (showVisits ? 150 : 90)) break;
      if (f.c === 'ST' && !f._first) continue;
      dir(f.la, f.lo, _p);
      _s.copy(_p).multiplyScalar(R + elev.at(f.la, f.lo) / 1000 * exag);
      _to.copy(camera.position).sub(_s);
      const dist = _to.length();
      if (_to.dot(_p) / dist < 0.18) continue;                 // on the far side or at the limb
      const px = (f.c === 'ST' ? 40 : Math.max(f.d, 0.01)) / dist * pxPerKm;
      const need = f.c === 'PRISM' || f.c === 'V' || f.c === 'SUN' || f.c === 'EARTH' ? 0 : f.c === 'S' ? 90 : 26;
      if (px < need) continue;
      _s.project(camera);
      if (_s.z > 1 || Math.abs(_s.x) > 1.02 || Math.abs(_s.y) > 1.02) continue;
      const x = (_s.x + 1) / 2 * innerWidth, y = (1 - _s.y) / 2 * innerHeight;
      const big2 = px > 300 && f.c !== 'S';
      const w = f.n.length * (big2 ? 8.2 : 6.8) + 10, h = big2 ? 18 : 15;
      const bx = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      if (f.c !== 'PRISM' && f.c !== 'SUN' && f.c !== 'EARTH' && boxes.some((b) => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) continue;
      boxes.push(bx);
      const d = labelFor(n++);
      d._f = f;
      if (d.textContent !== f.n) d.textContent = f.n;
      d.className = 'xpl' + (f.c === 'PRISM' ? ' xpp' : f.c === 'ST' ? ' xpst' : f.c === 'S' ? ' xps'
        : f.c === 'V' ? ' xpv xpv' + f.co.replace(/[^A-Za-z]/g, '') : f.c === 'SUN' ? ' xpsun' : f.c === 'EARTH' ? ' xpearth' : big2 ? ' xpb' : '')
        + (f === selected ? ' xpsel' : '');
      d.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-50%)';
      d.style.display = 'block';
    }
    for (let i = n; i < pool.length; i++) pool[i].style.display = 'none';
  }

  // The name a landing point goes by: the smallest named feature it lies in,
  // otherwise the nearest one, by distance over its size.
  function nameAt(la, lo) {
    let inside = null, near = null, nearQ = 1e9;
    for (const f of names.f) {
      if (f.d < 1 || f.c === 'S' && f.d < 3) continue;
      const g = gc(la, lo, f.la, f.lo);
      if (g < f.d / 2 && (!inside || f.d < inside.d)) inside = f;
      const q = g / Math.max(5, f.d);
      if (q < nearQ) { nearQ = q; near = f; }
    }
    if (inside) return inside.n;
    if (near && nearQ < 3) return 'near ' + near.n;
    return '';
  }
  function land(la, lo, name) {
    if (!onLand) return;
    ui.status('Landing at ' + (name || (Math.abs(la).toFixed(3) + (la < 0 ? ' S ' : ' N ') + Math.abs(lo).toFixed(3) + (lo < 0 ? ' W' : ' E'))));
    onLand(la, lo, name);
  }
  ui.onLand(() => land(view.lat, view.lon, nameAt(view.lat, view.lon)), (f) => land(f.la, f.lo, f.c === 'PRISM' ? 'Nobile Rim 2' : f.n));

  // search: accents ignored, names that start with the text first
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  for (const f of names.f) f._k = norm(f.n);
  ui.onSearch((q) => {
    q = norm(q.trim());
    if (!q) return [];
    const out = [];
    if ('prism nobile rim 2 landing site'.includes(q)) out.push(PRISM);
    for (const f of VIS) if (out.length < 12 && f.n.toLowerCase().includes(q)) out.push(f);
    for (const f of names.f) {
      if (out.length >= 12) break;
      if (f._k.startsWith(q)) out.push(f);
    }
    for (const f of names.f) {
      if (out.length >= 12) break;
      if (!f._k.startsWith(q) && f._k.includes(q)) out.push(f);
    }
    return out;
  }, (f) => flyTo(f));
  ui.onLight((on) => { moon.material = on ? lit : flat; });
  if (sky) { ui.sunNow(sky); moon.material = lit; }
  ui.onVisits((on) => { showVisits = on; lastLab = 0; });
  ui.onExag((x) => { exag = x; displace(); if (selected) select(selected); });
  ui.onExit(() => { teardown(); onExit(); });
  ui.onHome(() => flyTo(PRISM));
  ui.status('');
  if (!sky) ui.sun(sp.sun, trip);
  if (at && isFinite(at.lat) && isFinite(at.lon)) {
    // back from a landing site: start right over it
    view.lat = at.lat; view.lon = at.lon; view.alt = Math.max(40, at.alt || 120);
  } else flyTo(PRISM, 2200);

  function teardown() {
    removeEventListener('pointerdown', onDown);
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
    removeEventListener('wheel', onWheel);
    ui.root.remove();
  }

  // --- live detail from Lunaserv --------------------------------------------------
  const detail = { tex: null, req: null, have: null, still: 0, failed: 0 };
  function detailBox() {
    const la = view.lat, lo = view.lon, nac = inNAC(la);
    const half = Math.max(nac ? 4 : 50, Math.min(900, view.alt * 1.25));          // km
    if (Math.abs(la) > 72) {
      const south = la < 0, rho = 2 * R * Math.tan((90 - Math.abs(la)) * DEG / 2);
      const x = rho * Math.sin(lo * DEG), y = (south ? 1 : -1) * rho * Math.cos(lo * DEG);
      return { mode: south ? 2 : 3, half, c: [x, y], box: [x - half, y - half, x + half, y + half],
        srs: south ? 'IAU2000:30120' : 'IAU2000:30118', scale: 1000, nac: south && rho < 200,
        layers: south ? 'luna_wac_global,luna_nac_pole_control_south&STYLES=,' : 'luna_wac_global&STYLES=' };
    }
    const dLat = half / R / DEG, dLon = Math.min(170, dLat / Math.max(0.05, Math.cos(la * DEG)));
    const box = [Math.max(-180, lo - dLon), Math.max(-90, la - dLat), Math.min(180, lo + dLon), Math.min(90, la + dLat)];
    return { mode: 1, half, c: [lo, la], box, srs: 'EPSG:4326', scale: 1, nac: false, layers: 'luna_wac_global&STYLES=' };
  }
  function wantsNew(b, h = detail.have) {
    if (!h || h.mode !== b.mode) return true;
    if (b.half < h.half / 1.7 || b.half > h.half * 1.7) return true;
    const dx = b.mode === 1 ? (b.c[0] - h.c[0]) * Math.cos(b.c[1] * DEG) * R * DEG : b.c[0] - h.c[0];
    const dy = b.mode === 1 ? (b.c[1] - h.c[1]) * R * DEG : b.c[1] - h.c[1];
    return Math.hypot(dx, dy) > h.half * 0.35;
  }
  function requestDetail(b) {
    if (detail.req) { detail.req.img.onload = detail.req.img.onerror = null; detail.req.img.src = ''; }
    ui.detail('loading');
    const bb = b.box.map((v) => (v * b.scale).toFixed(b.mode === 1 ? 5 : 0)).join(',');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';            // the page address is not sent to the map server
    detail.req = { img, b };
    img.onload = () => {
      detail.req = null;
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; t.needsUpdate = true;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      if (detail.tex) detail.tex.dispose();
      detail.tex = t; detail.have = b; detail.failed = 0;
      capUniforms.tDetail.value = t;
      capUniforms.uDMode.value = b.mode;
      capUniforms.uDBox.value.set(b.box[0], b.box[1], b.box[2], b.box[3]);
      ui.detail('on', (2 * b.half / 1024 * 1000).toFixed(0), b.nac && inNAC(view.lat));
    };
    img.onerror = () => { detail.req = null; detail.failed++; ui.detail('off'); };
    img.src = LUNASERV + '&LAYERS=' + b.layers + '&SRS=' + b.srs + '&BBOX=' + bb + '&WIDTH=1024&HEIGHT=1024';
  }
  function updateDetail(now) {
    if (view.anim || drag) { detail.still = now; return; }
    if (view.alt > 700) {
      if (capUniforms.uDMode.value) { capUniforms.uDMode.value = 0; ui.detail('high'); }
      detail.have = null;
      return;
    }
    if (detail.failed > 3 || now - detail.still < 350) return;
    const b = detailBox();
    // a request already on its way for this view is left to finish
    if (detail.req ? wantsNew(b, detail.req.b) : wantsNew(b)) requestDetail(b);
  }

  function frame(now) {
    updateDetail(now);
    if (view.anim) {
      const a = view.anim, u = Math.min(1, (now - a.t0) / 1800);
      const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      // rise, travel, descend
      const hop = Math.sin(Math.PI * u) * Math.min(3000, gc(a.from.lat, a.from.lon, a.to.lat, a.to.lon) * 0.8);
      view.lat = a.from.lat + (a.to.lat - a.from.lat) * e;
      view.lon = wrap(a.from.lon + wrap(a.to.lon - a.from.lon) * e);
      view.alt = Math.exp(Math.log(a.from.alt) + (Math.log(a.to.alt) - Math.log(a.from.alt)) * e) + hop;
      if (u >= 1) view.anim = null;
    }
    camera.aspect = innerWidth / innerHeight;
    place();
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    labels(now);
    ui.alt(view.alt, view.lat, view.lon);
    ui.landable(!!onLand && view.alt < 900 && !view.anim);
  }
  return { frame, flyTo, view, uniforms: capUniforms, elev, moon, get selected() { return selected; } };
}

// ---------------------------------------------------------------------------
function dir(lat, lon, v) {
  const a = lat * DEG, b = lon * DEG;
  return v.set(Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b));
}
function toLatLon(v) {
  const l = v.length();
  return [Math.asin(v.y / l) / DEG, Math.atan2(-v.z, v.x) / DEG];
}
function wrap(lon) { return ((lon + 540) % 360) - 180; }
function gc(la1, lo1, la2, lo2) {
  const a = la1 * DEG, b = la2 * DEG, d = (lo2 - lo1) * DEG;
  return R * Math.acos(Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(d)));
}

// Elevation, metres above the 1737.4 km sphere. Each PNG stores metres + 10000
// as red (high byte) and green (low byte).
async function readGrid(url) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, img.width, img.height).data;
  const w = img.width, h = img.height, z = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) z[i] = d[i * 4] * 256 + d[i * 4 + 1] - 10000;
  return { w, h, z };
}
async function loadElevation(A) {
  const [G, S, N] = await Promise.all([readGrid(A + 'lola_4ppd.png'), readGrid(A + 'lola_sp_1024.png'), readGrid(A + 'lola_np_1024.png')]);
  const bil = (P, fx, fy, wrapX) => {
    const w = P.w, h = P.h, z = P.z;
    let x0 = Math.floor(fx);
    const y0 = Math.max(0, Math.min(h - 2, Math.floor(fy)));
    const u = wrapX ? fx - x0 : Math.max(0, Math.min(1, fx - x0)), v = Math.max(0, Math.min(1, fy - y0));
    const X = wrapX ? (x) => ((x % w) + w) % w : (x) => Math.max(0, Math.min(w - 1, x));
    if (!wrapX) x0 = Math.max(0, Math.min(w - 2, x0));
    const a = z[y0 * w + X(x0)], b = z[y0 * w + X(x0 + 1)];
    const c = z[(y0 + 1) * w + X(x0)], e = z[(y0 + 1) * w + X(x0 + 1)];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v;
  };
  const global = (lat, lon) => bil(G, (lon + 180) / 360 * G.w - 0.5, (90 - lat) / 180 * G.h - 0.5, true);
  const polar = (P, lat, lon, south) => {
    const rho = 2 * R * Math.tan((90 - Math.abs(lat)) * DEG / 2);
    const x = rho * Math.sin(lon * DEG), y = (south ? 1 : -1) * rho * Math.cos(lon * DEG);
    return bil(P, (x + CAP_DEM) / (2 * CAP_DEM) * P.w - 0.5, (CAP_DEM - y) / (2 * CAP_DEM) * P.h - 0.5, false);
  };
  return {
    at(lat, lon) {
      const al = Math.abs(lat);
      if (al < 69) return global(lat, lon);
      const p = polar(lat < 0 ? S : N, lat, lon, lat < 0);
      if (al >= 70) return p;
      const w = al - 69;
      return global(lat, lon) * (1 - w) + p * w;
    },
  };
}

function buildUI(big) {
  const root = document.createElement('div');
  root.id = 'xp';
  root.innerHTML = `
    <div class="xpbar"><b>THE MOON</b><span>LROC WAC imagery, LOLA relief, IAU names</span>
      <input id="xpq" placeholder="Search 9,087 named features" autocomplete="off" spellcheck="false">
      <button id="xphome">Prism site</button><button id="xplight">Sun on trip date</button><button id="xpvis" title="Who landed where: every soft landing to 2025 and the best known impacts, by country">Landings</button>
      <select id="xpex" title="Relief exaggeration"><option value="1">Relief 1x</option><option value="5">Relief 5x</option><option value="15">Relief 15x</option></select>
      <button id="xpexit">Title screen</button></div>
    <div id="xpsug"></div>
    <div id="xpinfo"></div>
    <div id="xplegend"></div>
    <div id="xpcur"></div>
    <div id="xpalt"></div>
    <div id="xpstat"></div>
    <div id="xpdet"></div>
    <div id="xpcross"></div>
    <button id="xpland">Land the rover here</button>
    <div id="xplab"></div>
    <div class="xpsrc">Imagery: LROC WAC global morphologic mosaic, ${big ? '1.3' : '2.7'} km per pixel, with polar caps at
      ${big ? '0.15 km south of 80 S, 0.30 km to 70 S' : '0.60 km'} and ${big ? '0.60' : '1.2'} km in the north${big ? '; LROC NAC south pole mosaic inside 84 S' : ''}.
      Relief: LOLA 118 m DEM, shown at 7.6 km, 1.3 km near the poles. Names: IAU Gazetteer of Planetary Nomenclature (USGS). Drag to move, ${COARSE ? 'pinch' : 'wheel'} to zoom.</div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const fmt = (la, lo) => Math.abs(la).toFixed(3) + (la < 0 ? ' S  ' : ' N  ') + Math.abs(lo).toFixed(3) + (lo < 0 ? ' W' : ' E');
  let light = false, landHere = null;
  return {
    onLand(center, feature) {
      $('xpland').onclick = center;
      landHere = feature;
    },
    landable(on) {
      $('xpland').style.display = on ? 'block' : 'none';
      $('xpcross').style.display = on ? 'block' : 'none';
    },
    root, labels: $('xplab'),
    status(t) { $('xpstat').textContent = t; $('xpstat').style.display = t ? 'block' : 'none'; },
    info(f, types) {
      const box = $('xpinfo');
      if (!f) { box.style.display = 'none'; return; }
      const TY = { crewed: 'crewed landing', landed: 'soft landing', rover: 'lander and rover', sample: 'sample return',
        impact: 'impact', crash: 'crash landing' };
      const type = f.c === 'PRISM' ? 'Mission site' : f.c === 'S' ? 'Satellite crater' : f.c === 'ST' ? 'Landing site (Statio)'
        : f.c === 'V' ? f.co + ', ' + f.y + ', ' + (TY[f.ty] || f.ty)
        : f.c === 'SUN' ? 'Subsolar point, now' : f.c === 'EARTH' ? 'Sub Earth point, now'
        : (types[f.c] || f.c).split(',')[0];
      box.innerHTML = '<h3>' + f.n + '</h3><div class="xpt">' + type + '</div>' +
        (landHere ? '<div style="margin:2px 0 10px"><button id="xpland2">Land the rover here</button></div>' : '') +
        '<table><tr><td>Centre</td><td>' + fmt(f.la, f.lo) + '</td></tr>' +
        (f.d && !/^(V|SUN|EARTH)$/.test(f.c) ? '<tr><td>Diameter</td><td>' + (f.d >= 1 ? f.d.toFixed(1) + ' km' : (f.d * 1000).toFixed(0) + ' m') + '</td></tr>' : '') +
        (f.y && f.c !== 'V' ? '<tr><td>IAU approved</td><td>' + f.y + '</td></tr>' : '') +
        (f.c === 'V' ? '<tr><td>Position</td><td>NSSDC artifact list, LROC</td></tr>' : '') + '</table>' +
        (f.o ? '<p>' + f.o + '</p>' : '') +
        (f.id ? '<a href="https://planetarynames.wr.usgs.gov/Feature/' + f.id + '" target="_blank" rel="noopener">IAU gazetteer entry</a>' : '');
      if (landHere) root.querySelector('#xpland2').onclick = () => landHere(f);
      box.style.top = Math.round(root.querySelector('.xpbar').getBoundingClientRect().bottom + 8) + 'px';
      box.style.display = 'block';
    },
    cursor(c) {
      $('xpcur').textContent = c ? fmt(c.la, c.lo) + '   ' + (c.z >= 0 ? '+' : '') + Math.round(c.z) + ' m' + (c.f ? '   ' + c.f.n : '') : '';
    },
    detail(state, m, nac) {
      const d = $('xpdet');
      d.textContent = state === 'loading' ? 'loading detail from Lunaserv'
        : state === 'on' ? (nac ? 'LROC NAC' : 'LROC WAC') + ' detail live from Lunaserv (ASU), '
          + Math.max(nac ? 5 : 100, +m) + ' m per pixel'
          : state === 'off' ? 'Lunaserv detail unavailable, showing the bundled mosaic' : '';
    },
    alt(a, la, lo) { $('xpalt').textContent = 'altitude ' + (a >= 100 ? Math.round(a) : a.toFixed(1)) + ' km   view ' + fmt(la, lo); },
    sun(s, trip) {
      $('xplight').title = 'Sunlight for PSR trip ' + trip + ': subsolar point ' + fmt(s[0], s[1])
        + ' (JPL DE421). Slopes are lit; terrain does not cast shadows here.';
    },
    onSearch(find, go) {
      const q = $('xpq'), sug = $('xpsug');
      q.addEventListener('input', () => {
        const r = find(q.value);
        sug.innerHTML = '';
        for (const f of r) {
          const d = document.createElement('div');
          d.textContent = f.n + (f.d >= 1 ? '  ·  ' + f.d.toFixed(0) + ' km' : '');
          d.onclick = () => { go(f); sug.innerHTML = ''; q.value = f.n; q.blur(); };
          sug.appendChild(d);
        }
        // the list hangs under the search box, wherever the bar put it
        const b = q.getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
        sug.style.top = Math.round(b.bottom + 6) + 'px';
        sug.style.left = Math.round(Math.max(8, Math.min(b.left, innerWidth - w - 8))) + 'px';
        sug.style.width = w + 'px';
        sug.style.transform = 'none';
      });
      q.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && sug.firstChild) sug.firstChild.click();
        if (e.key === 'Escape') { sug.innerHTML = ''; q.blur(); }
      });
      q.addEventListener('keyup', (e) => e.stopPropagation());
    },
    onLight(cb) { $('xplight').onclick = () => { light = !light; $('xplight').classList.toggle('on', light); cb(light); }; },
    sunNow(sky) {
      light = true;
      $('xplight').textContent = 'Sunlight now';
      $('xplight').classList.add('on');
      $('xplight').title = 'The real sun at ' + sky.utc + ' UTC (JPL DE421): subsolar point '
        + fmt(sky.sun[0], sky.sun[1]) + '. Day and night on the Moon right now.';
    },
    onVisits(cb) {
      let on = false;
      $('xpvis').onclick = () => {
        on = !on;
        $('xpvis').classList.toggle('on', on);
        const L = $('xplegend');
        L.style.display = on ? 'block' : 'none';
        L.innerHTML = 'Spacecraft on the Moon<br>' + [['USA', 'United States'], ['USSR', 'Soviet Union'], ['Russia', 'Russia'],
          ['China', 'China'], ['India', 'India'], ['Japan', 'Japan'], ['ESA', 'Europe (ESA)'], ['Israel', 'Israel']]
          .map(([k, t]) => '<span class="xpv xpv' + k + '">' + t + '</span>').join('')
          + '<p>No country owns any part of the Moon: the 1967 Outer Space Treaty rules out national claims. '
          + 'These are where each nation\'s spacecraft landed or struck. Positions from LROC.</p>';
        cb(on);
      };
    },
    onExag(cb) { $('xpex').onchange = (e) => cb(+e.target.value); },
    onExit(cb) { $('xpexit').onclick = cb; },
    onHome(cb) { $('xphome').onclick = cb; },
  };
}
