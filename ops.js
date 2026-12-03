/*
 * NISA camera downlink, as ground controllers would see it.
 *
 * Each frame is a real capture from the camera's position on the chassis: the
 * scene is rendered into a cube around the lens and remapped through an
 * equidistant fisheye (r = f * theta) using the Canadensys NISA numbers, 186 deg
 * field, 0.066173 deg per pixel, 4000 x 3000 sensor, image circle radius about
 * 1405 px. A sensor stage adds exposure, relative illumination falloff, shot and
 * read noise, a few hot pixels and 8 bit output. Frames are captured on a
 * cadence, held on board while there is no link, and only appear on the ground
 * after the one way light time.
 */
import * as THREE from 'three';

export const NISA = { FOV: 186, IFOV: 0.066173, W: 4000, H: 3000, R: 1405,
  THUMB_W: 1024, THUMB_H: 768 };

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const FISHEYE_FS = `
  uniform samplerCube uCube;
  uniform vec3 uFwd, uRight, uUp;
  uniform float uExposure, uSeed, uRead;
  varying vec2 vUv;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
  void main(){
    vec2 px = (vUv - 0.5) * vec2(${NISA.W}.0, ${NISA.H}.0);
    float r = length(px);
    vec2 cell = floor(vUv * vec2(${NISA.THUMB_W}.0, ${NISA.THUMB_H}.0));
    float n = (h(cell) - 0.5) * 2.0;
    if (r > ${NISA.R}.0) {
      gl_FragColor = vec4(vec3(0.010 + 0.006 * n), 1.0);
      return;
    }
    float th = radians(r * ${NISA.IFOV});
    float ph = atan(px.y, px.x);
    vec3 d = normalize(uFwd * cos(th) + (uRight * cos(ph) + uUp * sin(ph)) * sin(th));
    vec3 c = textureCube(uCube, d).rgb;
    // relative illumination of a fisheye falls toward the rim
    float e = th / radians(93.0);
    c *= uExposure * mix(1.0, 0.52, e * e);
    // shot noise grows with signal, read noise is a floor
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c += vec3(n) * (uRead + 0.035 * sqrt(max(lum, 0.0)));
    c = max(c, 0.0);
    // a handful of hot pixels, fixed in place as they are on a real detector
    if (fract(sin(dot(cell, vec2(41.3, 289.1))) * 9137.7) > 0.99993) c += vec3(0.8);
    // camera response, then slightly muted colour the way a raw nav frame reads
    c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
    float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l2), c, 0.78);
    c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
    // soft edge to the image circle
    c *= 1.0 - smoothstep(${NISA.R - 14}.0, ${NISA.R}.0, r);
    gl_FragColor = vec4(c, 1.0);
  }`;

const SHOW_FS = `
  uniform sampler2D uTex;
  uniform float uZoom, uAspect, uHave;
  uniform vec2 uPan;
  varying vec2 vUv;
  void main(){
    float ia = 4.0 / 3.0;
    vec2 s = uAspect > ia ? vec2(uAspect / ia, 1.0) : vec2(1.0, ia / uAspect);
    vec2 p = (vUv - 0.5) * s / uZoom + uPan;
    vec2 t = p + 0.5;
    if (uHave < 0.5 || t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) {
      gl_FragColor = vec4(0.018, 0.022, 0.028, 1.0); return;
    }
    gl_FragColor = vec4(texture2D(uTex, t).rgb, 1.0);
  }`;

export function createOps(renderer, scene) {
  const cubeRT = new THREE.WebGLCubeRenderTarget(512, {
    type: THREE.HalfFloatType, generateMipmaps: false });
  const cubeCam = new THREE.CubeCamera(0.035, 45000, cubeRT);

  const fishMat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FISHEYE_FS, depthTest: false, depthWrite: false,
    uniforms: { uCube: { value: cubeRT.texture }, uFwd: { value: new THREE.Vector3() },
      uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() },
      uExposure: { value: 1 }, uSeed: { value: 0 }, uRead: { value: 0.006 } } });
  const showMat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: SHOW_FS, depthTest: false, depthWrite: false,
    uniforms: { uTex: { value: null }, uZoom: { value: 1 }, uAspect: { value: 1 },
      uHave: { value: 0 }, uPan: { value: new THREE.Vector2() } } });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fishMat);
  quad.frustumCulled = false;
  const qScene = new THREE.Scene();
  qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // ring of downlinked frames, each its own texture
  const ring = [];
  for (let i = 0; i < 8; i++) {
    ring.push({ rt: new THREE.WebGLRenderTarget(NISA.THUMB_W, NISA.THUMB_H,
      { generateMipmaps: false, depthBuffer: false }), id: -1, tCap: 0, tRx: Infinity, meta: null });
  }
  let head = 0, nextId = 1, shown = null;
  const view = { zoom: 1, pan: new THREE.Vector2() };

  const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
  // node: the camera's mount empty. sign: +1 front camera looks along rover +X,
  // -1 rear camera looks along -X. tiltDeg: boresight below the horizontal.
  function capture(node, sign, tiltDeg, exposure, meta, tCap, tRx) {
    node.getWorldPosition(_p);
    node.getWorldQuaternion(_q);
    const fwd = new THREE.Vector3(sign, 0, 0).applyQuaternion(_q);
    const up0 = new THREE.Vector3(0, 1, 0).applyQuaternion(_q);
    const t = tiltDeg * Math.PI / 180;
    const f = fwd.clone().multiplyScalar(Math.cos(t)).addScaledVector(up0, -Math.sin(t)).normalize();
    const up = up0.clone().multiplyScalar(Math.cos(t)).addScaledVector(fwd, Math.sin(t)).normalize();
    // right handed image: x to the right of the boresight, y up
    const right = new THREE.Vector3().crossVectors(f, up).normalize();
    cubeCam.position.copy(_p).addScaledVector(f, 0.03);
    cubeCam.updateMatrixWorld();
    cubeCam.update(renderer, scene);

    const slot = ring[head];
    head = (head + 1) % ring.length;
    fishMat.uniforms.uFwd.value.copy(f);
    fishMat.uniforms.uRight.value.copy(right);
    fishMat.uniforms.uUp.value.copy(up);
    fishMat.uniforms.uExposure.value = exposure;
    fishMat.uniforms.uSeed.value = Math.random() * 100;
    quad.material = fishMat;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(slot.rt);
    renderer.render(qScene, qCam);
    renderer.setRenderTarget(prev);
    slot.id = nextId++;
    slot.tCap = tCap; slot.tRx = tRx; slot.meta = meta;
    return slot.id;
  }

  // frames held on board during loss of signal are released when the link is back
  function release(tNow, owlt) {
    for (const s of ring) if (s.id > 0 && s.tRx === Infinity) s.tRx = tNow + owlt;
  }

  // newest frame that has reached the ground by mission time tNow
  function latest(tNow) {
    let best = null;
    for (const s of ring) if (s.id > 0 && s.tRx <= tNow && (!best || s.id > best.id)) best = s;
    return best;
  }

  function pending(tNow) {
    let n = 0;
    for (const s of ring) if (s.id > 0 && s.tRx > tNow) n++;
    return n;
  }

  function present(tNow, aspect) {
    shown = latest(tNow);
    showMat.uniforms.uTex.value = shown ? shown.rt.texture : null;
    showMat.uniforms.uHave.value = shown ? 1 : 0;
    showMat.uniforms.uZoom.value = view.zoom;
    showMat.uniforms.uAspect.value = aspect;
    showMat.uniforms.uPan.value.copy(view.pan);
    quad.material = showMat;
    renderer.setRenderTarget(null);
    renderer.render(qScene, qCam);
    return shown;
  }

  function reset() { view.zoom = 1; view.pan.set(0, 0); }

  return { capture, release, latest, pending, present, view, reset, ring };
}
