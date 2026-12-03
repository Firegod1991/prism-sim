// Heritage sites, for the curious driver. At the Apollo landing sites: the
// descent stage, the flag (Apollo 11's was blown over by the ascent engine;
// LRO saw the flags of Apollo 12, 16 and 17 still standing in 2012), bootprint
// trails, the rover where the crew parked it to film the liftoff (Apollo 15 to
// 17) with its tracks, the laser reflectors still in use (11, 14, 15), and at
// Apollo 16 the family photo Charlie Duke left on the ground. Any other
// spacecraft inside the 4 km field gets a marker.
// Lander positions: NSSDC list of lunar artifacts, imaged by LROC. Everything
// around them (flags, trails, rovers, reflectors) is placed approximately.
//
// NASA's Recommendations to Space Faring Entities (July 20, 2011): stay out of
// the artifact boundary, 75 m around the Apollo 11 descent stage and 225 m
// around Apollo 17's; at Apollo 12 and 14 to 16 keep 3 m from the descent stage
// and 1 m from the rover, flag and other hardware; 1 m from Surveyor hardware.
// The sim draws the two boundaries and says when you cross them. It does not
// stop you: it is a sim, and the point is to look.

const APOLLO = {
  'Apollo 11, Eagle': { flag: [-6, -2], down: true, walk: 60, lrrr: [-12, -10], bound: 75,
    crew: 'Neil Armstrong and Buzz Aldrin', date: 'July 20, 1969',
    plaque: 'The plaque on the ladder leg reads, in part, "We came in peace for all mankind."' },
  'Apollo 12, Intrepid': { flag: [-8, 6], walk: 120, to: 'Surveyor 3', crew: 'Pete Conrad and Alan Bean', date: 'November 19, 1969' },
  'Apollo 14, Antares': { flag: [-9, 3], walk: 300, lrrr: [-150, 40], crew: 'Alan Shepard and Edgar Mitchell', date: 'February 5, 1971' },
  'Apollo 15, Falcon': { flag: [8, 10], walk: 90, lrv: [90, 0], lrrr: [-110, 30], crew: 'David Scott and James Irwin', date: 'July 30, 1971' },
  'Apollo 16, Orion': { flag: [-10, 2], walk: 90, lrv: [90, 0], photo: [-6, 3], crew: 'John Young and Charlie Duke', date: 'April 21, 1972' },
  'Apollo 17, Challenger': { flag: [-6, -13], walk: 90, lrv: [145, 0], bound: 225, crew: 'Gene Cernan and Harrison Schmitt', date: 'December 11, 1972' },
};
// how far a drop must sit from a heritage lander: just outside the boundary
// at Apollo 11 and 17, clear of the hardware buffers elsewhere
export function keepFor(name, type) {
  const a = APOLLO[name];
  return a && a.bound ? a.bound + 15 : type === 'crewed' ? 25 : 12;
}

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// the flag, drawn: 13 stripes and 50 stars, faded the way half a century of
// unfiltered sunlight leaves fabric
function flagTexture(THREE) {
  const cv = document.createElement('canvas'); cv.width = 380; cv.height = 200;
  const c = cv.getContext('2d');
  const fade = (r, g, b) => `rgb(${r + (235 - r) * 0.35 | 0},${g + (235 - g) * 0.35 | 0},${b + (235 - b) * 0.35 | 0})`;
  for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? fade(245, 245, 245) : fade(178, 34, 52); c.fillRect(0, i * 200 / 13, 380, 200 / 13 + 1); }
  c.fillStyle = fade(60, 59, 110); c.fillRect(0, 0, 152, 200 * 7 / 13);
  c.fillStyle = fade(250, 250, 250);
  const star = (x, y, r) => {
    c.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.4 : r; c.lineTo(x + rr * Math.cos(a), y + rr * Math.sin(a)); }
    c.closePath(); c.fill();
  };
  const h = 200 * 7 / 13;
  for (let row = 0; row < 9; row++) {
    const n = row % 2 ? 5 : 6;
    for (let col = 0; col < n; col++) star(152 / 12 * (col * 2 + (row % 2 ? 2 : 1)), h / 10 * (row + 1), 5);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function descentStage(THREE) {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xd6a64a, roughness: 0.55, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x343436, roughness: 0.75, metalness: 0.1 });
  const grey = new THREE.MeshStandardMaterial({ color: 0xb0b2b6, roughness: 0.6, metalness: 0.15 });
  // octagonal body about 4.2 m across, its top about 3.2 m up
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.65, 8), gold);
  body.position.y = 2.35; body.rotation.y = Math.PI / 8;
  g.add(body);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.12, 8), dark);
  deck.position.y = 3.22; deck.rotation.y = Math.PI / 8; g.add(deck);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, 0.9, 20, 1, true), dark);
  bell.position.y = 1.25; g.add(bell);
  // four legs, front, back and sides, to 0.94 m footpads: 9.4 m across them
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, cx = Math.cos(a), cz = Math.sin(a);
    const top = new THREE.Vector3(cx * 2.0, 2.6, cz * 2.0), foot = new THREE.Vector3(cx * 4.25, 0.18, cz * 4.25);
    const len = top.distanceTo(foot);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 8), grey);
    leg.position.copy(top).add(foot).multiplyScalar(0.5);
    leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), foot.clone().sub(top).normalize());
    g.add(leg);
    for (const side of [-1, 1]) {                         // the two secondary struts
      const from = new THREE.Vector3(cx * 1.9 - cz * side * 1.2, 1.55, cz * 1.9 + cx * side * 1.2);
      const to = top.clone().lerp(foot, 0.55);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, from.distanceTo(to), 6), grey);
      st.position.copy(from).add(to).multiplyScalar(0.5);
      st.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      g.add(st);
    }
    if (k === 2) {                                        // the ladder, on the forward leg, facing west
      const t0 = 0.02, t1 = 0.70, dirv = foot.clone().sub(top), len = dirv.length() * (t1 - t0);
      const ld = new THREE.Mesh(new THREE.BoxGeometry(0.05, len, 0.48), grey);
      ld.position.copy(top).addScaledVector(dirv, (t0 + t1) / 2).add(new THREE.Vector3(-0.1, 0.1, 0));
      ld.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirv.clone().normalize());
      g.add(ld);
      const porch = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.9), grey);
      porch.position.set(-2.15, 2.75, 0); g.add(porch);
    }
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.4, 0.14, 16), grey);
    pad.position.copy(foot); g.add(pad);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function flag(THREE, tex, down) {
  const g = new THREE.Group();
  const pole = new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.45, metalness: 0.2 });
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 2.45, 8), pole);
  p.position.y = 1.2; g.add(p);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.55, 6), pole);
  bar.rotation.z = Math.PI / 2; bar.position.set(0.77, 2.38, 0); g.add(bar);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.91, 12, 6),
    new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 }));
  // the crossbar held it out, with the wrinkles from being stowed
  const pos = cloth.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.03 * Math.sin(pos.getX(i) * 7) * (pos.getX(i) + 0.76));
  cloth.geometry.computeVertexNormals();
  cloth.position.set(0.77, 1.92, 0); g.add(cloth);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Apollo 11's flag, as the ascent engine left it: the pole flat on the ground
// along `head`, the cloth beside it lying over the regolith. Built in world
// coordinates so the cloth can follow the ground under it.
function fallenFlag(THREE, tex, fx, fz, head, ground) {
  const dx = Math.cos(head), dz = Math.sin(head), px = -dz, pz = dx;   // along the pole, across it
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 2.45, 8),
    new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.45, metalness: 0.2 }));
  pole.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, 0, dz));
  const geo = new THREE.PlaneGeometry(1.52, 0.91, 16, 8);
  const pos = geo.attributes.position, at = [];
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.76, v = pos.getY(i) + 0.455;   // across from the pole, up from the bottom hem
    const a = 1.47 + v;                                       // the crossbar was 2.38 m up the pole
    at.push([fx + dx * a + px * u, fz + dz * a + pz * u, 0.012 * Math.sin(u * 9 + v * 4)]);
  }
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  cloth.receiveShadow = true; pole.castShadow = true;
  function drape() {
    at.forEach(([x, z, w], i) => pos.setXYZ(i, x, ground(x, z) + 0.02 + Math.abs(w), z));
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mx = fx + dx * 1.225, mz = fz + dz * 1.225;
    pole.position.set(mx, Math.max(ground(fx, fz), ground(mx, mz), ground(fx + dx * 2.45, fz + dz * 2.45)) + 0.02, mz);
  }
  drape();
  return { pole, cloth, drape };
}

function lrv(THREE) {
  const g = new THREE.Group();
  const al = new THREE.MeshStandardMaterial({ color: 0xc8cbcf, roughness: 0.55, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.8 });
  const fender = new THREE.MeshStandardMaterial({ color: 0x8a8e94, roughness: 0.7 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.12, 1.3), al);
  chassis.position.y = 0.55; g.add(chassis);
  for (const sx of [-1.15, 1.15]) for (const sz of [-0.92, 0.92]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 8, 24), dark);
    w.position.set(sx, 0.41, sz); g.add(w);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.23, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x8a8d92, roughness: 0.6, metalness: 0.15, wireframe: true }));
    mesh.rotation.x = Math.PI / 2; mesh.position.copy(w.position); g.add(mesh);
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.3, 12, 1, true, 0, Math.PI), fender);
    f.rotation.x = Math.PI / 2; f.rotation.y = Math.PI / 2; f.position.set(sx, 0.45, sz); g.add(f);
  }
  for (const sz of [-0.3, 0.3]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), dark);
    seat.position.set(-0.1, 0.72, sz); g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.45), dark);
    back.position.set(-0.34, 0.92, sz); g.add(back);
  }
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.35, 0.5), al);
  consoleBox.position.set(0.45, 0.85, 0); g.add(consoleBox);
  // the high gain antenna on its mast, and the TV camera on the front
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6), al);
  mast.position.set(1.0, 1.1, -0.35); g.add(mast);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 8, 0, Math.PI * 2, 0, 0.6), al);
  dish.position.set(1.0, 1.55, -0.35); dish.rotation.z = 1.1; g.add(dish);
  const cam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.14), dark);
  cam.position.set(1.35, 1.05, 0.25); g.add(cam);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// the Laser Ranging Retroreflector: a tilted panel of corner cubes on a stand
function reflector(THREE, big) {
  const g = new THREE.Group();
  const al = new THREE.MeshStandardMaterial({ color: 0xd0d2d5, roughness: 0.5, metalness: 0.15 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2a33, roughness: 0.08, metalness: 0.9 });
  const w = big ? 1.05 : 0.46, h = big ? 0.64 : 0.46;
  const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, h), al);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.9), glass);
  face.rotation.x = -Math.PI / 2; face.position.y = 0.031; panel.add(face);
  panel.position.y = 0.35; panel.rotation.z = 0.35;      // tipped toward Earth
  g.add(panel);
  for (const sx of [-0.4, 0.4]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), al);
    leg.position.set(sx * w, 0.17, 0); g.add(leg);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function printTexture(THREE) {
  const cv = document.createElement('canvas'); cv.width = 130; cv.height = 90;
  const c = cv.getContext('2d');
  c.fillStyle = '#efece4'; c.fillRect(0, 0, 130, 90);
  const gr = c.createLinearGradient(0, 8, 0, 82);
  gr.addColorStop(0, '#b7c3c9'); gr.addColorStop(0.6, '#9aa892'); gr.addColorStop(1, '#8c8a72');
  c.fillStyle = gr; c.fillRect(8, 8, 114, 74);           // a sun faded print, no faces to make out
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function smallLander(THREE, rover) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xc4c1b8, roughness: 0.6, metalness: 0.15 });
  const body = new THREE.Mesh(rover ? new THREE.BoxGeometry(1.6, 0.5, 1.2) : new THREE.CylinderGeometry(0.8, 0.9, 1.0, 6), m);
  body.position.y = rover ? 0.6 : 1.3; g.add(body);
  if (!rover) for (let k = 0; k < 3; k++) {
    const a = k * 2.094, leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), m);
    leg.position.set(Math.cos(a) * 1.1, 0.75, Math.sin(a) * 1.1);
    leg.rotation.z = Math.cos(a) * 0.5; leg.rotation.x = -Math.sin(a) * 0.5; g.add(leg);
  }
  else for (const sx of [-0.6, 0.6]) for (const sz of [-0.7, 0.7]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.15, 12), m);
    w.rotation.x = Math.PI / 2; w.position.set(sx, 0.25, sz); g.add(w);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// bootprints and wheel tracks as instanced dark marks pressed into the regolith
// a mark's shape, white with alpha, the length along x (toe or travel to +x)
function treadTexture(THREE, kind) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 56;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(255,255,255,0.38)';
  if (kind === 'boot') {
    // the A7L overshoe sole: a wide forefoot, a narrower heel, ribs across it
    c.beginPath();                                      // heel at the left, toe at the right
    c.moveTo(4, 28); c.quadraticCurveTo(4, 9, 22, 10); c.quadraticCurveTo(44, 12, 58, 15);
    c.quadraticCurveTo(80, 3, 104, 5); c.quadraticCurveTo(126, 8, 125, 28); c.quadraticCurveTo(126, 48, 104, 51);
    c.quadraticCurveTo(80, 53, 58, 41); c.quadraticCurveTo(44, 44, 22, 46); c.quadraticCurveTo(4, 47, 4, 28);
    c.closePath(); c.fill();
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = 'rgba(255,255,255,1)';
    for (let x = 9; x < 124; x += 12) c.fillRect(x, 0, 5, 56);
  } else {
    // the LRV's woven wire tyre, half its contact area covered by titanium chevrons
    c.fillRect(0, 0, 128, 56);
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 5;
    for (let x = -20; x < 140; x += 16) { c.beginPath(); c.moveTo(x, 4); c.lineTo(x + 12, 28); c.lineTo(x, 52); c.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}
function marks(THREE, list, w, l, col, opacity, kind, ground) {
  if (!list.length) return null;
  const geo = new THREE.PlaneGeometry(l, w);
  geo.rotateX(-Math.PI / 2);
  // the scene writes a logarithmic depth, so polygon offset does nothing: the
  // marks are lifted a few millimetres and laid on the slope instead
  const mat = new THREE.MeshBasicMaterial({ color: col, map: treadTexture(THREE, kind), transparent: true, opacity, depthWrite: false });
  const im = new THREE.InstancedMesh(geo, mat, list.length);
  im.frustumCulled = false;
  im.renderOrder = 2;
  seat(THREE, im, list, ground);
  return im;
}
// each mark at the drawn ground, tilted to its slope, turned to its heading
function seat(THREE, im, list, ground) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qa = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0),
    n = new THREE.Vector3(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
  list.forEach((r, i) => {
    const [x, , z, a] = r, e = 0.15;
    r[1] = ground(x, z);
    n.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();
    q.setFromUnitVectors(up, n).multiply(qa.setFromAxisAngle(up, a));
    p.set(x, r[1] + 0.008, z); m4.compose(p, q, s); im.setMatrixAt(i, m4);
  });
  im.instanceMatrix.needsUpdate = true;
}

// A walk out and back from (x0, z0): a gently wandering heading, a loop, home.
function trail(rnd, x0, z0, reach, step) {
  const pts = [];
  let x = x0, z = z0, h = rnd() * Math.PI * 2, out = true, n = 0;
  const far = reach * (0.5 + 0.5 * rnd());
  while (n++ < 4000) {
    const r = Math.hypot(x - x0, z - z0);
    if (out && r > far) out = false;
    if (!out && r < 3) break;
    const home = Math.atan2(z0 - z, x0 - x);
    const want = out ? h + (rnd() - 0.5) * 0.5 : home;
    let d = ((want - h + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    h += Math.max(-0.12, Math.min(0.12, d)) + (rnd() - 0.5) * 0.08;
    x += Math.cos(h) * step; z += Math.sin(h) * step;
    pts.push([x, z, h]);
  }
  return pts;
}

export function addHeritage({ THREE, scene, XS, terrainH, visits }) {
  const near = [], hard = [], zones = [], groups = [], prints = [], rings = [], drapes = [];
  const flagTex = flagTexture(THREE);
  const half = 1900;                                     // the 8 m field reaches about 2 km
  const at = (la, lo) => { const [x, y] = XS.xy(la, lo); return [x, -y]; };   // sim x east, world z south
  const ground = (x, z) => terrainH(x, z);
  const where = {};
  for (const [name, , , , la, lo] of visits) where[name] = at(la, lo);
  const put = (o, x, z, lift = 0) => { o.position.set(x, ground(x, z) + lift, z); o.userData.lift = lift; scene.add(o); groups.push(o); };
  for (const [name, co, year, ty, la, lo, note] of visits) {
    const [x, z] = at(la, lo);
    if (Math.abs(x) > half || Math.abs(z) > half) continue;
    const ap = APOLLO[name];
    if (ap) {
      const short = name.split(',')[0];
      put(descentStage(THREE), x, z);
      hard.push({ x, z, r: 4.75, name: short + ' descent stage' });
      near.push({ x, z, r: 14, text: name.replace(',', '') + ' descent stage. ' + ap.crew + ' landed here on ' + ap.date + '.'
        + (ap.plaque ? ' ' + ap.plaque : '') });
      if (ap.bound) {
        zones.push({ x, z, r: ap.bound,
          enter: 'Inside NASA\'s ' + ap.bound + ' m ' + short + ' artifact boundary. Its 2011 guidance asks visitors to stay out, to protect every bootprint',
          leave: 'Back outside the ' + short + ' artifact boundary' });
        rings.push(ring(THREE, scene, x, z, ap.bound, ground));
      } else {
        zones.push({ x, z, r: 4.75 + 3, enter: 'Within 3 m of the ' + short + ' descent stage: the buffer NASA\'s 2011 guidance asks visitors to keep',
          leave: 'Clear of the ' + short + ' descent stage buffer' });
      }
      // the flag
      const [fx, fz] = [x + ap.flag[0], z - ap.flag[1]];
      if (ap.down) {
        const ff = fallenFlag(THREE, flagTex, fx, fz, -0.9, ground);
        scene.add(ff.pole, ff.cloth);
        drapes.push(ff.drape);
      } else {
        const f = flag(THREE, flagTex);
        f.rotation.y = 0.6;
        put(f, fx, fz);
        hard.push({ x: fx, z: fz, r: 0.3, name: short + ' flag' });
      }
      near.push({ x: fx, z: fz, r: 6, text: ap.down
        ? 'The Apollo 11 flag. The ascent engine blast knocked it over at liftoff, as Buzz Aldrin saw from the window.'
        : 'The ' + name.split(',')[0] + ' flag. LRO photos show the Apollo flags still standing at 12, 16 and 17, most likely bleached white by now.' });
      // bootprints: pairs a stride apart, out on wandering loops and back
      const rnd = mulberry(Math.round(la * 1000) ^ Math.round(lo * 1000));
      const boots = [];
      const walk = (steps) => steps.forEach(([px, pz, h], i) => {
        const side = i % 2 ? 0.11 : -0.11;
        const qx = px - Math.sin(h) * side, qz = pz + Math.cos(h) * side;
        boots.push([qx, ground(qx, qz), qz, -h]);
      });
      for (let k = 0; k < 7; k++) walk(trail(rnd, x - 3, z, ap.walk, 0.75));
      if (ap.to && where[ap.to]) {                        // Apollo 12's walk to Surveyor 3 and back
        const [tx, tz] = where[ap.to];
        walk(line(rnd, x - 3, z, tx - 2, tz, 0.75));
        walk(line(rnd, tx - 2, tz + 1, x - 3, z + 1, 0.75));
      }
      const pm = marks(THREE, boots, 0.15, 0.33, 0x24211d, 0.5, 'boot', ground);
      if (pm) { scene.add(pm); prints.push([pm, boots]); }
      if (ap.lrrr) {
        const [rx, rz] = [x + ap.lrrr[0], z - ap.lrrr[1]];
        put(reflector(THREE, short === 'Apollo 15'), rx, rz);
        hard.push({ x: rx, z: rz, r: short === 'Apollo 15' ? 0.6 : 0.35, name: short + ' laser reflector' });
        near.push({ x: rx, z: rz, r: 6, text: 'The ' + short + ' Laser Ranging Retroreflector. Observatories on Earth still fire lasers at it '
          + 'and time the echo, measuring the distance to the Moon to a few millimetres.' });
      }
      // the rover and its tracks, out to the stations and back
      if (ap.lrv) {
        const [rx, rz] = [x + ap.lrv[0], z - ap.lrv[1]];
        const v = lrv(THREE);
        v.rotation.y = Math.PI;                          // facing back toward the lander, as parked for the liftoff camera
        put(v, rx, rz);
        hard.push({ x: rx, z: rz, r: 1.6, name: short + ' Lunar Roving Vehicle' });
        near.push({ x: rx, z: rz, r: 8, text: 'The ' + name.split(',')[0] + ' Lunar Roving Vehicle, parked east of the lander so its camera could film the liftoff.' });
        const tracks = [];
        for (let k = 0; k < 4; k++) {
          const path = trail(rnd, rx, rz, 900, 0.5);
          for (const [px, pz, h] of path) for (const side of [-0.92, 0.92]) {
            const qx = px - Math.sin(h) * side, qz = pz + Math.cos(h) * side;
            if (Math.abs(qx) < half && Math.abs(qz) < half) tracks.push([qx, ground(qx, qz), qz, -h]);
          }
        }
        const tm = marks(THREE, tracks, 0.23, 0.52, 0x23211e, 0.55, 'lrv', ground);
        if (tm) { scene.add(tm); prints.push([tm, tracks]); }
      }
      // Charlie Duke's family photo, face up in its plastic sleeve
      if (ap.photo) {
        const [px, pz] = [x + ap.photo[0], z - ap.photo[1]];
        const card = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.09),
          new THREE.MeshStandardMaterial({ map: printTexture(THREE), roughness: 0.35, metalness: 0.1 }));
        card.rotation.x = -Math.PI / 2; card.rotation.z = 0.4;
        put(card, px, pz, 0.015);
        near.push({ x: px, z: pz, r: 5, text: 'A family photo. Charlie Duke left a picture of his wife and two sons here in April 1972. '
          + 'The note on the back said it was the family of an astronaut from planet Earth who landed on the Moon.' });
      }
    } else if (co && ty !== 'impact') {
      put(smallLander(THREE, ty === 'rover'), x, z);
      hard.push({ x, z, r: 1.6, name });
      near.push({ x, z, r: 10, text: name + ', ' + co + ', ' + year + (note ? '. ' + note : '') + '.'
        + (/^Surveyor/.test(name) ? ' NASA asks visitors to keep 1 m from Surveyor hardware.' : '') });
    } else {
      near.push({ x, z, r: 25, text: name + ' struck the Moon near here, ' + year + (note ? '. ' + note : '') + '.' });
    }
  }
  // Sunlit regolith lights the shaded side of anything standing on it, about
  // 5 percent of full sun at albedo 0.12. The scene has no bounce light, so the
  // hardware carries it as a faint glow of its own colour while the sun is up.
  const mats = new Set();
  for (const o of groups) o.traverse((m) => { if (m.isMesh && m.material && m.material.emissive) mats.add(m.material); });
  for (const m of mats) { m.emissive.copy(m.color); m.emissiveIntensity = 0; }
  let lastK = -1;
  function light(sun) {
    const k = 0.01 + 0.11 * Math.max(0, Math.min(1, sun));
    if (Math.abs(k - lastK) < 0.004) return;
    lastK = k;
    for (const m of mats) m.emissiveIntensity = k;
  }
  // after the fine ground under the rover is rebuilt, sit everything back on it
  function refit() {
    for (const o of groups) o.position.y = ground(o.position.x, o.position.z) + (o.userData.lift || 0);
    for (const d of drapes) d();
    for (const L of rings) {
      const a = L.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, ground(a.getX(i) + L.position.x, a.getZ(i) + L.position.z) + 0.06);
      a.needsUpdate = true;
    }
    for (const [im, list] of prints) seat(THREE, im, list, ground);
  }
  return { near, hard, zones, refit, light };
}

// a dashed line on the ground, following it, for an artifact boundary
function ring(THREE, scene, x, z, r, ground) {
  const n = Math.max(96, Math.round(r * 1.5)), pts = [];
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    pts.push(new THREE.Vector3(px - x, ground(px, pz) + 0.06, pz - z));
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const line = new THREE.Line(g, new THREE.LineDashedMaterial({ color: 0xffb347, dashSize: 2, gapSize: 2, transparent: true, opacity: 0.7 }));
  line.computeLineDistances();
  line.position.set(x, 0, z);
  scene.add(line);
  return line;
}

// a walk from one point to another, wandering a little
function line(rnd, x0, z0, x1, z1, step) {
  const pts = [];
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
  const h = Math.atan2(z1 - z0, x1 - x0);
  let w = 0;
  for (let i = 0; i <= n; i++) {
    w += (rnd() - 0.5) * 0.25; w *= 0.96;
    const t = i / n;
    pts.push([x0 + (x1 - x0) * t - Math.sin(h) * w, z0 + (z1 - z0) * t + Math.cos(h) * w, h]);
  }
  return pts;
}
