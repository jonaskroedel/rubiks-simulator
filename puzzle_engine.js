/**
 * Generic facelet engine for cubes and cuboids of any dimensions.
 *
 * The facelet layout is IDENTICAL to RubiksCube3D.getFaceletMap() in cube.js
 * (faces U D F B L R, row-major index formulas), so a map from the 3D cube can be
 * fed directly into this model. All layer turns are derived from geometry, which
 * is what lets the solvers work for 2x2, 4x4 and arbitrary cuboids alike.
 *
 * Move tokens use the same notation as notation.js: R R' R2 Rw 2R 2R2 3Rw ...
 */
(function (root) {
  const FACES = ['U', 'D', 'F', 'B', 'L', 'R'];
  const OPPOSITE = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' };
  const AXIS_OF = { R: 'x', L: 'x', U: 'y', D: 'y', F: 'z', B: 'z' };
  const HIGH = { R: true, U: true, F: true, L: false, D: false, B: false };
  const HIGH_FACE = { x: 'R', y: 'U', z: 'F' };
  const LOW_FACE = { x: 'L', y: 'D', z: 'B' };

  class PuzzleModel {
    /** @param {number[]} dims [Nx, Ny, Nz] (width, height, depth) */
    constructor(dims) {
      this.dims = { x: dims[0], y: dims[1], z: dims[2] };
      const { x: Nx, y: Ny, z: Nz } = this.dims;
      this.faceSize = { U: Nx * Nz, D: Nx * Nz, F: Nx * Ny, B: Nx * Ny, L: Nz * Ny, R: Nz * Ny };
      this.faceOffset = {};
      let n = 0;
      for (const f of FACES) { this.faceOffset[f] = n; n += this.faceSize[f]; }
      this.n = n;

      // Geometry per sticker: grid coordinates of the cubie + outward normal face.
      this.sticker = new Array(n);
      for (let gx = 0; gx < Nx; gx++) for (let gy = 0; gy < Ny; gy++) for (let gz = 0; gz < Nz; gz++) {
        if (gy === Ny - 1) this._add('U', gz * Nx + gx, gx, gy, gz);
        if (gy === 0) this._add('D', (Nz - 1 - gz) * Nx + gx, gx, gy, gz);
        if (gz === Nz - 1) this._add('F', (Ny - 1 - gy) * Nx + gx, gx, gy, gz);
        if (gz === 0) this._add('B', (Ny - 1 - gy) * Nx + (Nx - 1 - gx), gx, gy, gz);
        if (gx === Nx - 1) this._add('R', (Ny - 1 - gy) * Nz + (Nz - 1 - gz), gx, gy, gz);
        if (gx === 0) this._add('L', (Ny - 1 - gy) * Nz + gz, gx, gy, gz);
      }
      this._lookup = new Map();
      this.sticker.forEach((s, i) => this._lookup.set(`${s.gx},${s.gy},${s.gz},${s.face}`, i));
      this._moveCache = new Map();
    }

    _add(face, idx, gx, gy, gz) {
      this.sticker[this.faceOffset[face] + idx] = { face, idx, gx, gy, gz };
    }

    dim(axis) { return this.dims[axis]; }

    /** Can this axis make quarter turns? (the two other dimensions must be equal) */
    quarterAllowed(axis) {
      const o = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] }[axis];
      return this.dims[o[0]] === this.dims[o[1]];
    }

    solvedState() {
      const s = new Array(this.n);
      for (let i = 0; i < this.n; i++) s[i] = this.sticker[i].face;
      return s;
    }

    /** facelet map ({U:[..],...}) <-> flat state */
    fromMap(map) {
      const s = new Array(this.n);
      for (const f of FACES) for (let i = 0; i < this.faceSize[f]; i++) s[this.faceOffset[f] + i] = map[f][i];
      return s;
    }

    toMap(state) {
      const m = {};
      for (const f of FACES) m[f] = state.slice(this.faceOffset[f], this.faceOffset[f] + this.faceSize[f]);
      return m;
    }

    /** Permutation `to` for turning layer `layer` of `axis` by `amount` quarter turns
     *  in the direction of the HIGH face (R/U/F) clockwise. newState[to[i]] = state[i]. */
    layerPerm(axis, layer, amount) {
      const a = ((amount % 4) + 4) % 4;
      const key = `${axis}${layer}:${a}`;
      let perm = this._moveCache.get(key);
      if (perm) return perm;
      perm = new Array(this.n);
      const { x: Nx, y: Ny, z: Nz } = this.dims;
      const off = { x: (Nx - 1) / 2, y: (Ny - 1) / 2, z: (Nz - 1) / 2 };
      for (let i = 0; i < this.n; i++) {
        const st = this.sticker[i];
        const g = { x: st.gx, y: st.gy, z: st.gz };
        if (g[axis] !== layer || a === 0) { perm[i] = i; continue; }
        // centered coordinates + normal
        let p = [g.x - off.x, g.y - off.y, g.z - off.z];
        let nv = { U: [0, 1, 0], D: [0, -1, 0], F: [0, 0, 1], B: [0, 0, -1], L: [-1, 0, 0], R: [1, 0, 0] }[st.face];
        for (let k = 0; k < a; k++) { p = this._rot(axis, p); nv = this._rot(axis, nv); }
        const nf = nv[1] === 1 ? 'U' : nv[1] === -1 ? 'D' : nv[2] === 1 ? 'F' : nv[2] === -1 ? 'B' : nv[0] === 1 ? 'R' : 'L';
        const ng = [Math.round(p[0] + off.x), Math.round(p[1] + off.y), Math.round(p[2] + off.z)];
        const j = this._lookup.get(`${ng[0]},${ng[1]},${ng[2]},${nf}`);
        if (j === undefined) throw new Error(`Move ${key} is not valid for dims ${Nx}x${Ny}x${Nz}`);
        perm[i] = j;
      }
      this._moveCache.set(key, perm);
      return perm;
    }

    // One clockwise quarter turn of the high face (viewed from outside).
    _rot(axis, v) {
      if (axis === 'x') return [v[0], v[2], -v[1]];   // (y,z) -> (z,-y)
      if (axis === 'y') return [-v[2], v[1], v[0]];   // (x,z) -> (-z,x)
      return [v[1], -v[0], v[2]];                      // (x,y) -> (y,-x)
    }

    /** Apply an elementary layer turn in place-free manner. Returns a new state. */
    applyPerm(state, perm) {
      const out = new Array(this.n);
      for (let i = 0; i < this.n; i++) out[perm[i]] = state[i];
      return out;
    }

    /** Elementary move descriptor -> token in app notation. Amount is relative to the
     *  clockwise direction of the HIGH face of the axis (as used by layerPerm). */
    tokenFor(axis, layer, amount) {
      const dim = this.dims[axis];
      const a = ((amount % 4) + 4) % 4;
      if (a === 0) return null;
      const depthHigh = dim - 1 - layer;
      const useHigh = depthHigh <= layer;
      const face = useHigh ? HIGH_FACE[axis] : LOW_FACE[axis];
      const depth = useHigh ? depthHigh : layer;
      const turns = useHigh ? a : (4 - a) % 4;
      const prefix = depth > 0 ? String(depth + 1) : '';
      const suffix = turns === 1 ? '' : turns === 2 ? '2' : "'";
      return `${prefix}${face}${suffix}`;
    }

    /** Parse a token (R, R', 2R2, Rw, 3Rw2, M, x, ...) into elementary layer turns. */
    parseToken(tok) {
      const m = tok.match(/^([1-9])?([UDLRFB]w?|[udlrfb]|[MESxyz])(['2]*)$/);
      if (!m) throw new Error(`Unsupported token "${tok}"`);
      const prefix = m[1] ? parseInt(m[1], 10) : null;
      let base = m[2];
      const suffix = m[3];
      let turns = suffix === "'" ? 3 : (suffix === '2' || suffix === "2'") ? 2 : 1;
      const out = [];
      const addLayers = (axis, layers, cwHigh) => {
        for (const l of layers) out.push({ axis, layer: l, amount: cwHigh ? turns : -turns });
      };
      if (base === 'x' || base === 'y' || base === 'z') {
        const axis = base;
        addLayers(axis, [...Array(this.dims[axis]).keys()], true);
        return out;
      }
      if (base === 'M' || base === 'E' || base === 'S') {
        // M follows L, E follows D, S follows F
        const axis = base === 'M' ? 'x' : base === 'E' ? 'y' : 'z';
        const dim = this.dims[axis];
        const layers = [];
        for (let l = 1; l < dim - 1; l++) layers.push(l);
        addLayers(axis, layers, base === 'S');
        return out;
      }
      let wide = false;
      if (base.length === 2) { wide = true; base = base[0]; }
      else if (base >= 'a') { wide = true; base = base.toUpperCase(); }
      const axis = AXIS_OF[base];
      const dim = this.dims[axis];
      const high = HIGH[base];
      let depths;
      if (prefix !== null) depths = wide ? [...Array(prefix).keys()] : [prefix - 1];
      else depths = wide ? [0, 1] : [0];
      const layers = depths.map(d => (high ? dim - 1 - d : d));
      addLayers(axis, layers, high);
      return out;
    }

    /** Apply a token to a state, honouring the cuboid half-turn rule used by cube.js. */
    applyToken(state, tok) {
      const parts = this.parseToken(tok);
      let s = state;
      for (const p of parts) {
        let amount = p.amount;
        if (!this.quarterAllowed(p.axis) && ((amount % 2) + 2) % 2 === 1) amount = 2;
        s = this.applyPerm(s, this.layerPerm(p.axis, p.layer, amount));
      }
      return s;
    }

    applySequence(state, seq) {
      const toks = Array.isArray(seq) ? seq : seq.trim().split(/\s+/).filter(Boolean);
      let s = state;
      for (const t of toks) s = this.applyToken(s, t);
      return s;
    }

    isSolved(state) {
      for (const f of FACES) {
        const o = this.faceOffset[f];
        const c = state[o];
        for (let i = 1; i < this.faceSize[f]; i++) if (state[o + i] !== c) return false;
      }
      return true;
    }

    /** All elementary single-layer moves available on this puzzle as {axis, layer, amount, token, perm}. */
    allMoves(opts = {}) {
      const list = [];
      for (const axis of ['x', 'y', 'z']) {
        const quarter = this.quarterAllowed(axis);
        for (let layer = 0; layer < this.dims[axis]; layer++) {
          if (opts.skipLayer0 && layer === 0) continue;
          for (const amount of (quarter ? [1, 2, 3] : [2])) {
            list.push({
              axis, layer, amount,
              token: this.tokenFor(axis, layer, amount),
              perm: this.layerPerm(axis, layer, amount)
            });
          }
        }
      }
      return list;
    }
  }

  const api = { PuzzleModel, FACES, OPPOSITE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.PuzzleModel = PuzzleModel; root.PuzzleEngine = api; }
})(typeof window !== 'undefined' ? window : globalThis);
