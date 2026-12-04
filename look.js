/*
 * PRISM look module.
 * Procedural regolith maps, lunar photometry, and the post processing stack.
 *
 * The Moon is not a Lambert surface. It backscatters, so it reads as a flat bright
 * disc rather than a shaded sphere, and it has a strong opposition surge around the
 * antisolar point. Rendering it with the default diffuse term is the single thing
 * that makes lunar scenes look like plastic, so the terrain uses a Lommel Seeliger
 * term with an opposition peak instead.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

// ---------------------------------------------------------------------------
// tileable procedural maps
// ---------------------------------------------------------------------------
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function tileNoise(size, grid, seed) {
  const rnd = lcg(seed);
  const lat = new Float32Array(grid * grid);
  for (let i = 0; i < grid * grid; i++) lat[i] = rnd();
  const out = new Float32Array(size * size);
  const sc = grid / size;
  for (let y = 0; y < size; y++) {
    const fy = y * sc, j = fy | 0, ty = fy - j;
    const sy = ty * ty * (3 - 2 * ty);
    const j0 = j % grid, j1 = (j + 1) % grid;
    for (let x = 0; x < size; x++) {
      const fx = x * sc, i = fx | 0, tx = fx - i;
      const sx = tx * tx * (3 - 2 * tx);
      const i0 = i % grid, i1 = (i + 1) % grid;
      const a = lat[j0 * grid + i0], b = lat[j0 * grid + i1];
      const c = lat[j1 * grid + i0], d = lat[j1 * grid + i1];
      out[y * size + x] = (a * (1 - sx) + b * sx) * (1 - sy)
        + (c * (1 - sx) + d * sx) * sy;
    }
  }
  return out;
}

/**
 * Regolith detail map. RGB carries a tangent space normal built from fractal
 * noise plus a dense field of small craters; alpha carries an albedo variation
 * so bowls read slightly darker and fresh rims slightly brighter.
 */
export function makeRegolithMap(size = 1024, seed = 1) {
  const h = new Float32Array(size * size);
  const oct = [[4, 1.0], [8, 0.55], [16, 0.32], [32, 0.19], [64, 0.11],
               [128, 0.07], [256, 0.045]];
  let norm = 0;
  for (const [g, a] of oct) {
    const n = tileNoise(size, g, seed * 7919 + g);
    for (let i = 0; i < h.length; i++) h[i] += n[i] * a;
    norm += a;
  }
  for (let i = 0; i < h.length; i++) h[i] /= norm;

  // Crater field, wrapped so the map tiles. Real cratered ground is patchy and
  // its craters range from fresh and sharp to almost erased, so density is gated
  // by a low frequency field and freshness varies per crater.
  const rnd = lcg(seed * 104729 + 17);
  const dens = tileNoise(size, 5, seed * 13 + 5);
  const craters = 1500;
  for (let c = 0; c < craters; c++) {
    const cx = rnd() * size, cy = rnd() * size;
    const dv = dens[((cy | 0) % size) * size + ((cx | 0) % size)];
    if (rnd() > 0.25 + dv * 1.05) continue;
    const t = rnd();
    const R = 1.6 + Math.pow(t, 3.2) * 34;
    const fresh = 0.18 + rnd() * rnd() * 1.5;
    const depth = R * 0.040 * fresh;
    const R2 = Math.ceil(R * 1.7);
    for (let dy = -R2; dy <= R2; dy++) {
      const yy = (((cy + dy) | 0) % size + size) % size;
      for (let dx = -R2; dx <= R2; dx++) {
        const d = Math.hypot(dx, dy) / R;
        if (d > 1.7) continue;
        const xx = (((cx + dx) | 0) % size + size) % size;
        let v = 0;
        if (d < 1) v -= depth * (1 - d * d);
        if (d > 0.72) v += depth * (0.26 + fresh * 0.22) * Math.exp(-Math.pow((d - 1.04) / 0.26, 2));
        h[yy * size + xx] += v;
      }
    }
  }

  // small rocks sitting proud of the surface
  for (let c = 0; c < 520; c++) {
    const cx = rnd() * size, cy = rnd() * size;
    const R = 1 + rnd() * 3.0;
    const R2 = Math.ceil(R);
    for (let dy = -R2; dy <= R2; dy++) {
      const yy = (((cy + dy) | 0) % size + size) % size;
      for (let dx = -R2; dx <= R2; dx++) {
        const d = Math.hypot(dx, dy) / R;
        if (d > 1) continue;
        const xx = (((cx + dx) | 0) % size + size) % size;
        h[yy * size + xx] += R * 0.32 * Math.sqrt(1 - d * d);
      }
    }
  }

  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < h.length; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; }
  const inv = 1 / (hi - lo || 1);

  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  const S = 1.15;
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) + size) % size, yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = ((x - 1) + size) % size, xp = (x + 1) % size;
      const hl = h[y * size + xm], hr = h[y * size + xp];
      const hd = h[ym * size + x], hu = h[yp * size + x];
      let nx = (hl - hr) * S, ny = (hu - hd) * S, nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const k = (y * size + x) * 4;
      px[k] = ((nx / len) * 0.5 + 0.5) * 255;
      px[k + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      px[k + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      px[k + 3] = ((h[y * size + x] - lo) * inv) * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Fine crinkle for the multi layer insulation, so the foil is not glass smooth. */
export function makeFoilMap(size = 512, seed = 5) {
  const h = new Float32Array(size * size);
  for (const [g, a] of [[16, 1.0], [32, 0.6], [64, 0.35], [128, 0.2], [256, 0.12]]) {
    const n = tileNoise(size, g, seed * 31 + g);
    for (let i = 0; i < h.length; i++) h[i] += Math.abs(n[i] - 0.5) * a;
  }
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(size, size);
  const px = img.data;
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1) + size) % size, yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = ((x - 1) + size) % size, xp = (x + 1) % size;
      let nx = (h[y * size + xm] - h[y * size + xp]) * 14;
      let ny = (h[ym * size + x] - h[yp * size + x]) * 14;
      const len = Math.hypot(nx, ny, 1);
      const k = (y * size + x) * 4;
      px[k] = ((nx / len) * 0.5 + 0.5) * 255;
      px[k + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      px[k + 2] = (1 / len * 0.5 + 0.5) * 255;
      px[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// shader patching. The text to patch lives inside #include chunks, which three
// only expands after onBeforeCompile runs, so expand first, then patch, and keep
// a record so a patch that misses is reported rather than silently skipped.
// ---------------------------------------------------------------------------
export const patchLog = {};
function expand(src, chunk) {
  return src.replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk]);
}
function patch(src, re, rep, tag) {
  const out = src.replace(re, rep);
  patchLog[tag] = out !== src;
  if (out === src) console.warn('PRISM shader patch did not apply: ' + tag);
  return out;
}
const RE_DIFFUSE = /reflectedLight\.directDiffuse\s*\+=\s*irradiance\s*\*\s*BRDF_Lambert\(\s*material\.diffuseColor\s*\)\s*;/;
const RE_NORMALMAP = /vec3\s+mapN\s*=\s*texture2D\(\s*normalMap,\s*vNormalMapUv\s*\)\.xyz\s*\*\s*2\.0\s*-\s*1\.0\s*;\s*mapN\.xy\s*\*=\s*normalScale\s*;/;
const RE_IRRADIANCE = /vec3\s+irradiance\s*=\s*dotNL\s*\*\s*directLight\.color\s*;/;
const RE_DIRLIGHT = /getDirectionalLightInfo\(\s*directionalLight,\s*directLight\s*\)\s*;/;

// ---------------------------------------------------------------------------
// lunar photometry
// ---------------------------------------------------------------------------
const LUNAR_DIFFUSE = `
	float mu0 = max( dotNL, 0.0 );
	float muV = max( dot( geometryNormal, geometryViewDir ), 0.035 );
	float ls = 1.0 / ( mu0 + muV );
	float cg = clamp( dot( geometryViewDir, directLight.direction ), -1.0, 1.0 );
	float gph = acos( cg );
	float surge = 1.0 + uOppB0 * exp( -gph / uOppW );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor ) * ( uLS * ls * surge );
`;

const DETAIL_NORMAL = `
	// three octaves, each rotated so their tiling never lines up, with the sampled
	// slope rotated back so the lighting stays consistent
	const mat2 R1 = mat2( 0.7986, 0.6018, -0.6018, 0.7986 );
	const mat2 R2 = mat2( 0.3420, -0.9397, 0.9397, 0.3420 );
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	vec3 mapNb = texture2D( normalMap, R1 * vNormalMapUv * 0.1370 + 0.37 ).xyz * 2.0 - 1.0;
	vec3 mapNc = texture2D( normalMap, R2 * vNormalMapUv * 4.3000 + 0.71 ).xyz * 2.0 - 1.0;
	mapN = vec3( mapN.xy + ( transpose( R1 ) * mapNb.xy ) * 0.45
		+ ( transpose( R2 ) * mapNc.xy ) * 0.32, mapN.z );
	mapN = normalize( mapN );
	mapN.xy *= normalScale;
`;

// Wheel tracks from the soil physics: the deformation (metres, 2 cm texels, a
// window that follows the rover) bends the normals, darkens pressed soil, and
// is ray marched toward the sun so ruts and berms shade each other.
export const trackUniforms = {
  uTrack: { value: null },
  uTrackWin: { value: new THREE.Vector4(0, 0, 1, 0) },
  uTrackN: { value: 1024 },
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
};
const TRACK_PARS = `
uniform sampler2D uTrack;
uniform vec4 uTrackWin;
uniform float uTrackN;
uniform vec3 uSunW;
varying vec3 vTrkW;
`;
const TRACK_FRAG = `
	float trkShade = 1.0;
	{
		vec2 sp = vec2( vTrkW.x, -vTrkW.z );
		vec2 tuv = ( sp - uTrackWin.xy ) / uTrackWin.z;
		float dcam = length( vViewPosition );
		if ( uTrackWin.w > 0.5 && dcam < 80.0 && tuv.x > 0.001 && tuv.y > 0.001 && tuv.x < 0.999 && tuv.y < 0.999 ) {
			float e = 1.0 / uTrackN, ts = uTrackWin.z * e;
			float d0 = texture2D( uTrack, tuv ).r;
			float gx = ( texture2D( uTrack, tuv + vec2( e, 0.0 ) ).r - texture2D( uTrack, tuv - vec2( e, 0.0 ) ).r ) / ( 2.0 * ts );
			float gy = ( texture2D( uTrack, tuv + vec2( 0.0, e ) ).r - texture2D( uTrack, tuv - vec2( 0.0, e ) ).r ) / ( 2.0 * ts );
			float fade = 1.0 - smoothstep( 40.0, 80.0, dcam );
			normal = normalize( normal + ( viewMatrix * vec4( -gx, 0.0, gy, 0.0 ) ).xyz * fade );
			diffuseColor.rgb *= 1.0 - 0.16 * smoothstep( 0.0008, 0.006, abs( d0 ) ) * fade;
			vec2 sd = vec2( uSunW.x, -uSunW.z );
			float hz = length( sd );
			if ( hz > 1e-4 && uSunW.y > -0.02 ) {
				vec2 dir = sd / hz;
				vec3 nW = inverseTransformDirection( normalize( vNormal ), viewMatrix );
				float rise = uSunW.y / hz + ( nW.x * dir.x - nW.z * dir.y ) / max( nW.y, 0.2 );
				float occ = 0.0;
				for ( int k = 1; k <= 16; k ++ ) {
					float s = float( k ) * 1.6;
					occ = max( occ, texture2D( uTrack, tuv + dir * e * s ).r - d0 - s * ts * rise );
				}
				trkShade = mix( 1.0, 1.0 - smoothstep( 0.0, 0.0025, occ ), fade );
			}
		}
	}
`;

/**
 * Terrain material: standard PBR for the specular side, lunar diffuse, and three
 * octaves of the same detail map so the tiling never reads.
 */
export function lunarMaterial(opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: opts.vertexColors !== false,
    roughness: 1.0,
    metalness: 0.0,
    normalMap: opts.map || null,
    normalScale: new THREE.Vector2(opts.normalScale ?? 1.0, opts.normalScale ?? 1.0),
    dithering: true,
  });
  m.userData.uniforms = {
    uLS: { value: opts.ls ?? 0.55 },
    uOppB0: { value: opts.opp ?? 0.70 },
    uOppW: { value: opts.oppWidth ?? 0.10 },
    uVar: { value: opts.variation ?? 0.22 },
  };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.uniforms);
    if (opts.tracks) {
      Object.assign(sh.uniforms, trackUniforms);
      sh.vertexShader = 'varying vec3 vTrkW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n\tvTrkW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = TRACK_PARS + sh.fragmentShader;
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', TRACK_FRAG + '\n#include <emissivemap_fragment>');
    }
    if (opts.bakedShade) {
      sh.vertexShader = '#define PRISM_BAKED_SHADE\nattribute float aShade;\n'
        + 'varying float vShade;\n' + sh.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\n\tvShade = aShade;');
      sh.fragmentShader = '#define PRISM_BAKED_SHADE\nvarying float vShade;\n'
        + sh.fragmentShader;
    }
    sh.fragmentShader = 'uniform float uLS;\nuniform float uOppB0;\n'
      + 'uniform float uOppW;\nuniform float uVar;\n' + sh.fragmentShader;
    sh.fragmentShader = expand(sh.fragmentShader, 'lights_physical_pars_fragment');
    if (opts.bakedShade) {
      // only the sun is shaded by the bake; headlights still light the PSR
      sh.fragmentShader = expand(sh.fragmentShader, 'lights_fragment_begin');
      sh.fragmentShader = patch(sh.fragmentShader, RE_DIRLIGHT,
        'getDirectionalLightInfo( directionalLight, directLight );\n'
        + '\t\tdirectLight.color *= vShade' + (opts.tracks ? ' * trkShade' : '') + ';', 'baked shade');
    }
    sh.fragmentShader = patch(sh.fragmentShader, RE_DIFFUSE, LUNAR_DIFFUSE, 'terrain diffuse');
    if (opts.map) {
      sh.fragmentShader = expand(sh.fragmentShader, 'normal_fragment_maps');
      sh.fragmentShader = patch(sh.fragmentShader, RE_NORMALMAP, DETAIL_NORMAL, 'detail normal');
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
	{
		float av = texture2D( normalMap, vNormalMapUv ).a;
		float bv = texture2D( normalMap, mat2( 0.7986, 0.6018, -0.6018, 0.7986 ) * vNormalMapUv * 0.1370 + 0.37 ).a;
		diffuseColor.rgb *= 1.0 + uVar * ( av - 0.5 ) + uVar * 0.9 * ( bv - 0.5 );
	}`);
    }
  };
  m.customProgramCacheKey = () => 'lunar' + (opts.map ? 'd' : '')
    + (opts.bakedShade ? 's' : '') + (opts.tracks ? 't' : '');
  return m;
}

/** The same backscatter law for anything else standing on the surface. */
export function applyLunarDiffuse(material, ls = 0.72, opp = 0.6) {
  const u = { uLS: { value: ls }, uOppB0: { value: opp }, uOppW: { value: 0.10 },
    uVar: { value: 0 } };
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uLS;\nuniform float uOppB0;\n'
      + 'uniform float uOppW;\n' + sh.fragmentShader;
    sh.fragmentShader = expand(sh.fragmentShader, 'lights_physical_pars_fragment');
    sh.fragmentShader = patch(sh.fragmentShader, RE_DIFFUSE, LUNAR_DIFFUSE, 'boulder diffuse');
  };
  material.customProgramCacheKey = () => 'lunarsimple';
  return material;
}

/**
 * Sun visibility for objects that move through the terrain's baked shadows. Only
 * the directional light is scaled, so the headlights and fill still work in the
 * dark. One shared uniform drives every material it is applied to.
 */
export const sunVis = { value: 1.0 };
export function applySunVisibility(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uSunVis = sunVis;
    sh.fragmentShader = 'uniform float uSunVis;\n' + sh.fragmentShader;
    sh.fragmentShader = expand(sh.fragmentShader, 'lights_fragment_begin');
    sh.fragmentShader = patch(sh.fragmentShader, RE_DIRLIGHT,
      'getDirectionalLightInfo( directionalLight, directLight );\n'
      + '\t\tdirectLight.color *= uSunVis;', 'sun visibility');
  };
  const key = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.customProgramCacheKey = () => key + 'sunvis';
  material.needsUpdate = true;
  return material;
}

/**
 * Instanced rocks: the instance colour carries the baked sun visibility at each
 * rock (red) and a small albedo variation (green), so a rock in a terrain shadow
 * gets no sun while the headlights still light it.
 */
export function applyInstanceSun(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>',
      '#if defined( USE_COLOR )\n\tdiffuseColor.rgb *= vColor.g;\n#endif');
    sh.fragmentShader = expand(sh.fragmentShader, 'lights_fragment_begin');
    sh.fragmentShader = patch(sh.fragmentShader, RE_DIRLIGHT,
      'getDirectionalLightInfo( directionalLight, directLight );\n'
      + '\t\t#if defined( USE_COLOR )\n\t\tdirectLight.color *= vColor.r;\n\t\t#endif', 'instance sun');
  };
  const key = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.customProgramCacheKey = () => key + 'isun';
  material.needsUpdate = true;
  return material;
}

// ---------------------------------------------------------------------------
// grade pass: runs after tone mapping, so it works in display space
// ---------------------------------------------------------------------------
export const GradeShader = {
  name: 'PrismGrade',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.46 },
    uGrain: { value: 0.030 },
    uAberration: { value: 0.0022 },
    uLift: { value: 0.012 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uAberration, uLift;
    varying vec2 vUv;

    float hash( vec2 p ) {
      return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
    }

    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot( c, c );

      // lateral colour error grows toward the corners, as a real lens does
      vec2 off = c * uAberration * ( 0.35 + r2 * 2.6 );
      vec3 col;
      col.r = texture2D( tDiffuse, vUv + off ).r;
      col.g = texture2D( tDiffuse, vUv ).g;
      col.b = texture2D( tDiffuse, vUv - off ).b;

      // vignette
      col *= 1.0 - uVignette * smoothstep( 0.08, 0.72, r2 );

      // a hint of lift in the shadows, and cool them very slightly
      float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
      col += uLift * ( 1.0 - smoothstep( 0.0, 0.35, l ) ) * vec3( 0.70, 0.80, 1.0 );

      // sensor grain, stronger in the dark where a real sensor shows it
      float n = hash( vUv * 1024.0 + fract( uTime ) * 311.7 ) - 0.5;
      col += n * uGrain * ( 1.0 - 0.72 * smoothstep( 0.0, 0.6, l ) );

      gl_FragColor = vec4( max( col, 0.0 ), 1.0 );
    }`,
};

export function buildComposer(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y), 0.24, 0.50, 1.02);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  const smaa = new SMAAPass(size.x, size.y);
  composer.addPass(smaa);

  return { composer, bloom, grade, smaa };
}
