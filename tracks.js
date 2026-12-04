// Wheel tracks: the physics core's soil deformation (2 cm grid) copied into a
// half float texture that follows the rover. The terrain shader bends its
// normals with it, darkens pressed soil the way rover tracks look dark in
// orbital images, and shades the ruts and berms from the low polar sun.
import * as THREE from 'three';

export class Tracks {
  constructor(renderer, core, n = 1024) {
    this.renderer = renderer;
    this.core = core;
    this.n = n;
    this.res = core.res;
    this.cells = core.tileCells;
    this.tileM = this.cells * this.res;
    this.data = new Uint16Array(n * n);
    this.tex = new THREE.DataTexture(this.data, n, n, THREE.RedFormat, THREE.HalfFloatType);
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.ti0 = null;
    this.tj0 = null;
    this.win = new THREE.Vector4(0, 0, n * this.res, 0);
    this.uploaded = false;
    this.pending = new Set();
    this.full = true;
  }

  // the window's lower left tile, centred on (x, y)
  recentre(x, y) {
    const half = this.n / this.cells / 2;
    const ti0 = Math.floor(x / this.tileM) - half + 1, tj0 = Math.floor(y / this.tileM) - half + 1;
    if (ti0 === this.ti0 && tj0 === this.tj0) return false;
    this.ti0 = ti0; this.tj0 = tj0;
    this.data.fill(0);
    const all = this.core.tiles(true);
    for (let k = 0; k < all.length; k += 2) this.copy(all[k], all[k + 1]);
    this.win.set(ti0 * this.tileM - this.res / 2, tj0 * this.tileM - this.res / 2, this.n * this.res, 1);
    this.full = true;
    return true;
  }

  copy(ti, tj) {
    const a = ti - this.ti0, b = tj - this.tj0, per = this.n / this.cells;
    if (a < 0 || b < 0 || a >= per || b >= per) return false;
    const d = this.core.tile(ti, tj);
    if (!d) return false;
    const c = this.cells, toHalf = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < c; j++) {
      const row = (b * c + j) * this.n + a * c;
      for (let i = 0; i < c; i++) this.data[row + i] = toHalf(d[j * c + i]);
    }
    this.pending.add(a + ',' + b);
    return true;
  }

  update(x, y) {
    const cx = (this.ti0 + this.n / this.cells / 2) * this.tileM;
    const cy = (this.tj0 + this.n / this.cells / 2) * this.tileM;
    if (this.ti0 === null || Math.abs(x - cx) > this.n * this.res * 0.22 || Math.abs(y - cy) > this.n * this.res * 0.22) this.recentre(x, y);
    const dirty = this.core.tiles(false);
    for (let k = 0; k < dirty.length; k += 2) this.copy(dirty[k], dirty[k + 1]);
    if (this.full || !this.uploaded) {
      this.tex.needsUpdate = true;
      this.uploaded = true;
      this.full = false;
      this.pending.clear();
      return;
    }
    if (!this.pending.size) return;
    // upload only the tiles that changed
    const props = this.renderer.properties.get(this.tex);
    const gl = this.renderer.getContext();
    if (!props || !props.__webglTexture) { this.tex.needsUpdate = true; this.pending.clear(); return; }
    this.renderer.state.bindTexture(gl.TEXTURE_2D, props.__webglTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    const c = this.cells, tile = new Uint16Array(c * c);
    for (const key of this.pending) {
      const [a, b] = key.split(',').map(Number);
      for (let j = 0; j < c; j++) tile.set(this.data.subarray((b * c + j) * this.n + a * c, (b * c + j) * this.n + a * c + c), j * c);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, a * c, b * c, c, c, gl.RED, gl.HALF_FLOAT, tile);
    }
    this.pending.clear();
  }
}
