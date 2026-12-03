/**
 * Headless piece-level model of the Mixup cube.
 *
 * This is a faithful port of the Mixup dynamics in cube.js (layer selection by coordinate,
 * 45-degree slice turns, snapMixupPosition) so that solver output behaves exactly as it
 * does in the app. A piece is a rigid body: position, rotation matrix and the sticker
 * colour on each of its six local faces.
 *
 * Moves: U D L R F B (+ ' and 2), M E S (+ ' and 2), M45 E45 S45 (+ ').
 * Whole-cube rotations (x y z) are not used by solvers and not supported here.
 */
(function (root) {
  const S = 3.0 / (2 + Math.SQRT2);
  const M = S * Math.SQRT2;
  const RC = M / 2 + S / 2;       // 1.0607  (centre radius)
  const RE = RC * Math.SQRT2;     // 1.5     (edge radius)
  const GRID = [-RC, 0, RC];
  const LOCAL_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; // R L U D F B
  const FACE_NAMES = ['R', 'L', 'U', 'D', 'F', 'B'];
  const AX = { x: 0, y: 1, z: 2 };

  const matMul = (a, b) => {
    const r = new Array(9);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
    }
    return r;
  };
  const matVec = (m, v) => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
  ];
  const rotation = (axis, a) => {
    const c = Math.cos(a), s = Math.sin(a);
    if (axis === 'x') return [1, 0, 0, 0, c, -s, 0, s, c];
    if (axis === 'y') return [c, 0, s, 0, 1, 0, -s, 0, c];
    return [c, -s, 0, s, c, 0, 0, 0, 1];
  };
  const SNAP_VALUES = [0, 0.5, -0.5, 1, -1, Math.SQRT1_2, -Math.SQRT1_2];
  const snapEntry = (v) => {
    for (const s of SNAP_VALUES) if (Math.abs(v - s) < 1e-6) return s;
    return v;
  };

  class MixupModel {
    constructor() {
      this.pieces = [];
      for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) for (let z = 0; z < 3; z++) {
        if (x === 1 && y === 1 && z === 1) continue;
        this.pieces.push({
          id: this.pieces.length,
          pos: [GRID[x], GRID[y], GRID[z]],
          rot: [1, 0, 0, 0, 1, 0, 0, 0, 1],
          keys: [x === 2 ? 'R' : null, x === 0 ? 'L' : null, y === 2 ? 'U' : null, y === 0 ? 'D' : null, z === 2 ? 'F' : null, z === 0 ? 'B' : null]
        });
      }
    }

    clone() {
      const c = Object.create(MixupModel.prototype);
      c.pieces = this.pieces.map((p) => ({ id: p.id, pos: p.pos.slice(), rot: p.rot.slice(), keys: p.keys }));
      return c;
    }

    /**
     * Build a model from the live cubies: list of {pos:[x,y,z], quat:[x,y,z,w]} in cube.js creation order
     * (x, y, z loops, centre skipped), which equals this model's piece order.
     */
    static fromPieces(list) {
      const m = new MixupModel();
      if (list.length !== m.pieces.length) throw new Error('Mixup state needs 26 pieces.');
      list.forEach((src, i) => {
        const p = m.pieces[i];
        const [x, y, z, w] = src.quat;
        p.rot = [
          1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
          2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
          2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
        ].map((v) => snapEntry(Math.abs(v) < 1e-6 ? 0 : v));
        p.pos = src.pos.slice();
        // snap onto the exact lattice values the dynamics use
        for (let a = 0; a < 3; a++) {
          const c = p.pos[a];
          const known = [0, RC, -RC, RE, -RE, RC / 2, -RC / 2, RC * Math.SQRT1_2, -RC * Math.SQRT1_2];
          for (const k of known) if (Math.abs(c - k) < 0.02) p.pos[a] = k;
        }
      });
      return m;
    }

    /** token -> {kind:'face'|'slice', axis, layerFace/high, mult} using the default (un-rotated) view */
    static parse(token) {
      const m = token.match(/^([UDLRFBMES])(45)?(['2]?)$/);
      if (!m) throw new Error(`Unsupported Mixup token "${token}"`);
      const base = m[1], is45 = !!m[2], suf = m[3];
      let mult;
      if (is45) { if (suf === '2') throw new Error('45 degree moves cannot be doubled'); mult = suf === "'" ? -0.5 : 0.5; }
      else mult = suf === "'" ? -1 : suf === '2' ? 2 : 1;
      if ('MES'.includes(base)) {
        // M follows L (sign -1, axis x), E follows D (sign -1, axis y), S follows F (sign +1, axis z)
        const axis = base === 'M' ? 'x' : base === 'E' ? 'y' : 'z';
        const sign = base === 'S' ? 1 : -1;
        return { slice: true, axis, layers: [1], angle: -sign * (Math.PI / 2) * mult };
      }
      if (is45) throw new Error('45 degree turns only apply to slices');
      const axis = base === 'L' || base === 'R' ? 'x' : base === 'U' || base === 'D' ? 'y' : 'z';
      const sign = base === 'R' || base === 'U' || base === 'F' ? 1 : -1;
      return { slice: false, axis, layers: [sign === 1 ? 2 : 0], angle: -sign * (Math.PI / 2) * mult };
    }

    layerIndex(piece, axis) {
      const coord = piece.pos[AX[axis]];
      if (coord < -0.55) return 0;
      if (coord > 0.55) return 2;
      if (Math.abs(coord) < 0.25) return 1;
      return -1; // tilted across the cut
    }

    /** Pure single-piece step: returns {pos, rot} after the move, or null if the piece is not in the turned layer. */
    static stepPiece(pos, rot, mv) {
      const probe = { pos: pos.slice(), rot: rot.slice() };
      const coord = pos[AX[mv.axis]];
      const idx = coord < -0.55 ? 0 : coord > 0.55 ? 2 : Math.abs(coord) < 0.25 ? 1 : -1;
      if (!mv.layers.includes(idx)) return null;
      const R = rotation(mv.axis, mv.angle);
      probe.pos = matVec(R, probe.pos);
      probe.rot = matMul(R, probe.rot).map(snapEntry);
      MixupModel.snapPiece(probe, mv.axis);
      return probe;
    }

    move(token) {
      const mv = MixupModel.parse(token);
      const sel = this.pieces.filter((p) => mv.layers.includes(this.layerIndex(p, mv.axis)));
      if (!mv.slice && sel.length < 9) {
        throw new Error(`Face move ${token} is blocked by a 45 degree slice`);
      }
      for (const p of sel) {
        const r = MixupModel.stepPiece(p.pos, p.rot, mv);
        p.pos = r.pos; p.rot = r.rot;
      }
    }

    static snapPiece(p, axis) {
      const uK = axis === 'x' ? 1 : 0;
      const vK = axis === 'z' ? 1 : 2;
      const u = p.pos[uK], v = p.pos[vK];
      const r = Math.sqrt(u * u + v * v);
      if (r >= 0.1) {
        const targetR = Math.abs(r - RC) < 0.22 ? RC : (Math.abs(r - RE) < 0.22 ? RE : r);
        const theta = Math.atan2(v, u);
        const step = Math.PI / 4;
        const th = Math.round(theta / step) * step;
        let su = targetR * Math.cos(th), sv = targetR * Math.sin(th);
        if (Math.abs(su) < 0.04) su = 0;
        if (Math.abs(sv) < 0.04) sv = 0;
        if (Math.abs(su - RC) < 0.04) su = RC;
        if (Math.abs(su + RC) < 0.04) su = -RC;
        if (Math.abs(sv - RC) < 0.04) sv = RC;
        if (Math.abs(sv + RC) < 0.04) sv = -RC;
        p.pos[uK] = su; p.pos[vK] = sv;
      }
      const a = p.pos[AX[axis]];
      if (Math.abs(a) < 0.04) p.pos[AX[axis]] = 0;
      else if (Math.abs(a - RC) < 0.04) p.pos[AX[axis]] = RC;
      else if (Math.abs(a + RC) < 0.04) p.pos[AX[axis]] = -RC;
    }

    applySequence(seq) {
      const toks = Array.isArray(seq) ? seq : seq.trim().split(/\s+/).filter(Boolean);
      for (const t of toks) this.move(t);
      return this;
    }

    /** true when every piece sits on the 3x3x3 grid with an axis-aligned rotation */
    isCubic() {
      return this.pieces.every((p) =>
        p.pos.every((c) => GRID.some((g) => Math.abs(c - g) < 1e-3)) &&
        p.rot.every((e) => Math.abs(e) < 1e-6 || Math.abs(Math.abs(e) - 1) < 1e-6));
    }

    /** grid index [x,y,z] in 0..2 of a cubic piece */
    gridOf(p) { return p.pos.map((c) => GRID.findIndex((g) => Math.abs(c - g) < 1e-3)); }

    /**
     * Visible sticker colours of a CUBIC state, per face, in the same facelet order as
     * RubiksCube3D.getFaceletMap (3x3). Returns null entries for hidden/unpainted spots.
     */
    facelets() {
      const out = { U: Array(9).fill(null), D: Array(9).fill(null), F: Array(9).fill(null), B: Array(9).fill(null), L: Array(9).fill(null), R: Array(9).fill(null) };
      for (const p of this.pieces) {
        const g = this.gridOf(p);
        if (g.some((v) => v < 0)) throw new Error('facelets() needs a cubic state');
        for (let f = 0; f < 6; f++) {
          const key = p.keys[f];
          if (!key) continue;
          const n = matVec(p.rot, LOCAL_NORMALS[f]).map(Math.round);
          const [gx, gy, gz] = g;
          let face = null, idx = 0;
          if (n[1] === 1) { face = 'U'; idx = gz * 3 + gx; }
          else if (n[1] === -1) { face = 'D'; idx = (2 - gz) * 3 + gx; }
          else if (n[2] === 1) { face = 'F'; idx = (2 - gy) * 3 + gx; }
          else if (n[2] === -1) { face = 'B'; idx = (2 - gy) * 3 + (2 - gx); }
          else if (n[0] === 1) { face = 'R'; idx = (2 - gy) * 3 + (2 - gz); }
          else if (n[0] === -1) { face = 'L'; idx = (2 - gy) * 3 + gz; }
          // a sticker only counts when its piece is on that face of the cube
          const outer = { U: gy === 2, D: gy === 0, F: gz === 2, B: gz === 0, R: gx === 2, L: gx === 0 }[face];
          if (outer) out[face][idx] = key;
        }
      }
      return out;
    }

    isSolved() {
      if (!this.isCubic()) return false;
      const f = this.facelets();
      return ['U', 'D', 'F', 'B', 'L', 'R'].every((k) => f[k].every((v) => v === k));
    }

    /** compact description of what moved relative to the solved cube (for debugging) */
    describe() {
      return this.pieces.map((p) => {
        const home = new MixupModel().pieces[p.id].pos;
        const moved = p.pos.some((c, i) => Math.abs(c - home[i]) > 1e-3) || p.rot.some((e, i) => Math.abs(e - [1, 0, 0, 0, 1, 0, 0, 0, 1][i]) > 1e-6);
        return moved ? `${p.id}:${p.pos.map((c) => c.toFixed(2)).join(',')}` : null;
      }).filter(Boolean);
    }
  }

  const api = { MixupModel, RC, RE, GRID };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MixupModel = MixupModel;
})(typeof window !== 'undefined' ? window : globalThis);
