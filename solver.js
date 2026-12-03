/**
 * 3D Rubik's Cube Solver & Pedagogical Step-by-Step Guide Engine
 * Supports 2x2, 3x3, 4x4, Mirror Cube, Fisher Cube, and WitEden & Oskar Mixup 3x3.
 */

function simplifyMoves(moves) {
  if (!moves || moves.length === 0) return [];
  const clean = moves.filter(m => m && typeof m === 'string' && m.trim().length > 0);
  const out = [];

  const invertToken = (m) => {
    if (!m) return '';
    if (m.endsWith("2")) return m;
    if (m.endsWith("'")) return m.slice(0, -1);
    return m + "'";
  };

  const parseStandard = (m) => {
    const match = m.match(/^([UDLRFBxyzMESudlrfb]|(?:[UDLRFB]w))(['2]?)$/);
    if (!match) return null;
    const base = match[1];
    const mod = match[2];
    let count = 1;
    if (mod === "'") count = 3;
    else if (mod === '2') count = 2;
    return { base, count };
  };

  const formatStandard = (base, count) => {
    const mod = ((count % 4) + 4) % 4;
    if (mod === 0) return null;
    if (mod === 1) return base;
    if (mod === 2) return base + "2";
    if (mod === 3) return base + "'";
    return null;
  };

  for (const m of clean) {
    if (out.length > 0) {
      const last = out[out.length - 1];
      if (invertToken(last) === m || invertToken(m) === last) {
        out.pop();
        continue;
      }
      const pLast = parseStandard(last);
      const pCurr = parseStandard(m);
      if (pLast && pCurr && pLast.base === pCurr.base) {
        out.pop();
        const comb = formatStandard(pCurr.base, pLast.count + pCurr.count);
        if (comb) out.push(comb);
        continue;
      }
    }
    out.push(m);
  }

  return out;
}

class VirtualCube {
  constructor() {
    this.reset();
  }

  reset() {
    this.faces = {
      U: Array(9).fill('U'),
      D: Array(9).fill('D'),
      F: Array(9).fill('F'),
      B: Array(9).fill('B'),
      L: Array(9).fill('L'),
      R: Array(9).fill('R')
    };
  }

  static fromFaceletMap(map) {
    const c = new VirtualCube();
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) {
      if (map[f] && Array.isArray(map[f])) {
        c.faces[f] = [...map[f]];
      }
    }
    return c;
  }

  clone() {
    const c = new VirtualCube();
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) {
      c.faces[f] = [...this.faces[f]];
    }
    return c;
  }

  setFacelet(face, idx, val) {
    this.faces[face][idx] = val;
  }

  getFacelet(face, idx) {
    return this.faces[face][idx];
  }

  rotFaceCW(f) {
    const o = [...f];
    f[0] = o[6]; f[1] = o[3]; f[2] = o[0];
    f[3] = o[7]; f[4] = o[4]; f[5] = o[1];
    f[6] = o[8]; f[7] = o[5]; f[8] = o[2];
  }

  move(m) {
    if (!m) return;
    if (m.endsWith("'")) {
      const b = m[0];
      this.move(b); this.move(b); this.move(b);
      return;
    }
    if (m.endsWith('2')) {
      const b = m[0];
      this.move(b); this.move(b);
      return;
    }

    const { U, D, F, B, L, R } = this.faces;

    switch(m) {
      case 'U': {
        this.rotFaceCW(U);
        const t = [F[0], F[1], F[2]];
        F[0] = R[0]; F[1] = R[1]; F[2] = R[2];
        R[0] = B[0]; R[1] = B[1]; R[2] = B[2];
        B[0] = L[0]; B[1] = L[1]; B[2] = L[2];
        L[0] = t[0]; L[1] = t[1]; L[2] = t[2];
        break;
      }
      case 'D': {
        this.rotFaceCW(D);
        const t = [F[6], F[7], F[8]];
        F[6] = L[6]; F[7] = L[7]; F[8] = L[8];
        L[6] = B[6]; L[7] = B[7]; L[8] = B[8];
        B[6] = R[6]; B[7] = R[7]; B[8] = R[8];
        R[6] = t[0]; R[7] = t[1]; R[8] = t[2];
        break;
      }
      case 'F': {
        this.rotFaceCW(F);
        const t = [U[6], U[7], U[8]];
        U[6] = L[8]; U[7] = L[5]; U[8] = L[2];
        L[2] = D[0]; L[5] = D[1]; L[8] = D[2];
        D[0] = R[6]; D[1] = R[3]; D[2] = R[0];
        R[0] = t[0]; R[3] = t[1]; R[6] = t[2];
        break;
      }
      case 'B': {
        this.rotFaceCW(B);
        const t = [U[0], U[1], U[2]];
        U[0] = R[2]; U[1] = R[5]; U[2] = R[8];
        R[2] = D[8]; R[5] = D[7]; R[8] = D[6];
        D[8] = L[6]; D[7] = L[3]; D[6] = L[0];
        L[0] = t[2]; L[3] = t[1]; L[6] = t[0];
        break;
      }
      case 'R': {
        this.rotFaceCW(R);
        const t = [U[2], U[5], U[8]];
        U[2] = F[2]; U[5] = F[5]; U[8] = F[8];
        F[2] = D[2]; F[5] = D[5]; F[8] = D[8];
        D[2] = B[6]; D[5] = B[3]; D[8] = B[0];
        B[6] = t[0]; B[3] = t[1]; B[0] = t[2];
        break;
      }
      case 'L': {
        this.rotFaceCW(L);
        const t = [U[0], U[3], U[6]];
        U[0] = B[8]; U[3] = B[5]; U[6] = B[2];
        B[8] = D[0]; B[5] = D[3]; B[2] = D[6];
        D[0] = F[0]; D[3] = F[3]; D[6] = F[6];
        F[0] = t[0]; F[3] = t[1]; F[6] = t[2];
        break;
      }
    }
  }

  exec(seq) {
    if (!seq) return;
    const moves = seq.trim().split(/\s+/);
    for (const m of moves) {
      if (m) this.move(m);
    }
  }

  isSolved() {
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) {
      const c = this.faces[f][4];
      for (const s of this.faces[f]) {
        if (s !== c) return false;
      }
    }
    return true;
  }
}

// ---------------------------------------------------------------------------
// Module access (browser globals or CommonJS) for the real solver back-ends
// ---------------------------------------------------------------------------
const _isNode = typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports;
const _lib = (file, glob) => (_isNode ? require(file) : (typeof window !== 'undefined' ? window[glob] : null));
const _beginner = () => _lib('./beginner_solver.js', 'BeginnerSolvers');
const _big = () => _lib('./big_solvers.js', 'BigSolvers');
const _mixup = () => (_isNode
  ? { Model: require('./mixup_model.js').MixupModel, Solver: require('./mixup_solver.js') }
  : { Model: window.MixupModel, Solver: window.MixupSolver });
/** Real Mixup solve (reduction to a true 3x3) from the exact piece state; returns {stages, moves} or throws. */
function solveMixupPieces(pieces, precomputed) {
  if (precomputed) { // result computed in the Web Worker
    if (precomputed.ok === false) throw new Error(precomputed.error || 'Mixup solve failed.');
    return precomputed.result || precomputed;
  }
  const { Model, Solver } = _mixup();
  if (!Model || !Solver) throw new Error('Mixup solver module is not loaded.');
  const model = Model.fromPieces(pieces);
  if (model.isSolved()) return { stages: [], moves: [] };
  return Solver.fullSolve(model);
}
const _engine = () => (_isNode ? require('./puzzle_engine.js') : { PuzzleModel: window.PuzzleModel });
const _now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Derive [Nx, Ny, Nz] from the facelet array lengths of a map (works for any cuboid). */
function dimsFromMap(map) {
  const a = map.U.length, b = map.F.length, c = map.L.length; // Nx*Nz, Nx*Ny, Nz*Ny
  const Nx = Math.round(Math.sqrt((a * b) / c));
  const Ny = Math.round(b / Nx);
  const Nz = Math.round(a / Nx);
  return [Nx, Ny, Nz];
}

function invertMoveList(moves) {
  const inv = (m) => (m.endsWith('2') ? m : m.endsWith("'") ? m.slice(0, -1) : m + "'");
  return moves.map(inv).reverse();
}

/** The raw move tokens of the history up to the pointer (null if it contains non-move entries). */
function historyMoves(history, pointer) {
  if (!history || history.length < 2) return null;
  const upto = typeof pointer === 'number' ? history.slice(1, pointer + 1) : history.slice(1);
  const raws = upto.map((h) => h.raw);
  if (!raws.length || raws.some((m) => !m || m === 'Rebuild')) return null;
  return raws;
}

/**
 * Move history -> a solution candidate (the inverse). It is only trusted when it really
 * solves the CURRENT facelets, which is verified by simulation. Entries after the history
 * pointer are ignored, and anything that is not a plain move (Rebuild, ...) invalidates it.
 * 45-degree Mixup moves cannot be simulated, so they are returned unverified (flag `unverified`).
 */
function historyInverse(map, history, pointer) {
  const raws = historyMoves(history, pointer);
  if (!raws) return null;
  const sol = simplifyMoves(invertMoveList(raws));
  if (raws.some((m) => /45/.test(m))) { sol.unverified = true; return sol; }
  try {
    const { PuzzleModel } = _engine();
    const model = new PuzzleModel(dimsFromMap(map));
    return model.isSolved(model.applySequence(model.fromMap(map), sol)) ? sol : null;
  } catch (e) {
    return null;
  }
}

/**
 * 3x3 Layer-by-Layer guide. Kept under its old name for the UI; the implementation is the
 * simulation-verified BeginnerSolver3 (the previous hand-written version failed on every scramble).
 */
class LBLSolver {
  constructor(cube) {
    this.cube = cube.clone ? cube.clone() : cube;
    this.stages = [];
  }
  solve() {
    const B = _beginner();
    if (!B) throw new Error('Beginner solver module is not loaded.');
    this.stages = new B.BeginnerSolver3(this.cube.faces).solve();
    return this.stages;
  }
}

/** 2x2 guide (bidirectional search, verified). */
class Cube2Solver {
  constructor() { this.stages = []; }
  generateGuide(faceletMap) {
    const B = _beginner();
    if (!B) throw new Error('Beginner solver module is not loaded.');
    if (!faceletMap) throw new Error('2x2 guide needs the current facelet map.');
    this.stages = new B.Solver2(faceletMap).guide();
    return this.stages;
  }
}

/** Descriptive fields for the 4x4 stages (the moves themselves are computed). */
const CUBE4_STAGE_TEXT = {
  cube4_centers: {
    badge: 'Centers',
    goal: 'Build a solid 2×2 block of one colour in the middle of each of the 6 faces.',
    explanation: 'Group the centre stickers with slice commutators (inner-layer turns combined with outer turns). The moves are computed from your exact position and checked by simulation.',
    algReference: "Slice commutator, e.g. 2R U 2R' U'"
  },
  cube4_edges: {
    badge: 'Edges',
    goal: 'Pair the 24 edge wings into 12 matching edge pairs without breaking the centres.',
    explanation: 'Each sequence is a commutator that moves edge wings next to their partner while leaving the finished centres intact.',
    algReference: 'Slice-flip-slice / edge commutators'
  },
  cube4_parity: {
    badge: 'Parity',
    goal: 'Fix a parity case that cannot occur on a 3×3 (single flipped edge or two swapped edges).',
    explanation: 'After pairing, the cube may have OLL parity (one edge flipped) and/or PLL parity (two edges swapped). These fixed algorithms repair it while keeping centres and pairs intact.',
    algReference: "OLL: Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw' | PLL: 2R2 U2 2R2 Uw2 2R2 Uw2"
  },
  cube4_3x3: {
    badge: 'Solved! 🏆',
    goal: 'With centres solved and edges paired, solve the cube like a 3×3.',
    explanation: 'Corners and paired edges are now solved with ordinary outer-layer turns (computed with the two-phase algorithm).',
    algReference: 'Standard 3×3 solve (outer turns only)'
  }
};

const GuideBuilder = {
  /** @returns {{stages: Array, error?: string}} */
  build(type, faceletMap, history, pointer, extra) {
    try {
      const B = _beginner();
      let stages = null;
      const stage = (id, title, moves, extra) => ({
        id, title, badge: 'Solution', goal: '', explanation: '', algReference: '', ...extra, moves, moveCount: moves.length
      });
      const inverseStage = (id, moves, badge) => stage(id, 'Reverse your moves', moves, {
        badge,
        goal: 'Return the puzzle to its solved state.',
        explanation: 'Your move history leads exactly back to the solved puzzle. Where possible every move is checked against the current stickers.',
        algReference: 'Inverse of your move history'
      });

      if (type === 'cube2') {
        stages = new Cube2Solver().generateGuide(faceletMap);
      } else if (type === 'cube3' || type === 'mirror' || type === 'fisher') {
        stages = new B.BeginnerSolver3(faceletMap).solve();
      } else if (type === 'cube4') {
        const r = _big().solve4x4(faceletMap);
        stages = r.stages.map((s) => stage(s.id, s.title, s.moves, CUBE4_STAGE_TEXT[s.id] || {}));
      } else if (type === 'mixup' && extra && extra.pieces) {
        const r = solveMixupPieces(extra.pieces, extra.precomputed);
        const TEXT = {
          mixup_shape: { badge: 'Shape', goal: 'Get every piece back into a slot of its own kind (centres on centre slots, edges on edge slots).', explanation: 'Tilted 45° slices are straightened and displaced centres/edges are moved back with slice and face turns.', algReference: '45° slice turns + face turns' },
          mixup_centres: { badge: 'Centres', goal: 'Put the six centres into the standard 3×3 frame.', explanation: 'A centre that sits in the wrong place swaps roles with an edge through a 45° slice turn, then goes back into its own slot.', algReference: "M45 U2 M45 (centre/edge role swap)" },
          mixup_edges: { badge: 'Edges', goal: 'Turn every edge piece so its stickers face outwards.', explanation: 'Edge pieces can be rotated by 90° in their slot without parity using the conjugated edge twist.', algReference: "M45' U M E M' U' M E' M45'" },
          mixup_parity: { badge: 'Parity', goal: 'Fix an edge flip or corner swap that a true 3×3 cannot have.', explanation: 'Edge twist (90° rotations) or the corner-swap algorithm fix the parity, then the shape is rebuilt.', algReference: 'Edge twist / corner swap' },
          mixup_3x3: { badge: 'Solved! 🏆', goal: 'The cube is a true 3×3 now: solve it normally.', explanation: 'Outer-layer turns only (two-phase algorithm).', algReference: 'Standard 3×3 solve' }
        };
        stages = r.stages.map((s) => stage(s.id, s.title, s.moves, TEXT[s.id] || {}));
      } else if (type === 'mixup') {
        const raws = historyMoves(history, pointer);
        if (raws && raws.some((m) => /45/.test(m))) {
          stages = [inverseStage('mixup_undo', simplifyMoves(invertMoveList(raws)), 'Shape Mod')];
        } else {
          try { stages = new B.BeginnerSolver3(faceletMap).solve(); }
          catch (e) {
            const inv = historyInverse(faceletMap, history, pointer);
            if (!inv) throw e;
            stages = [inverseStage('mixup_undo', inv, 'Shape Mod')];
          }
        }
      } else {
        const inv = historyInverse(faceletMap, history, pointer);
        if (inv) {
          stages = [inverseStage('cuboid_inverse', inv, 'Cuboid')];
        } else {
          const r = _big().solveCuboid(faceletMap);
          stages = r.stages.map((s) => stage(s.id, s.title, s.moves, s));
        }
      }
      return { stages };
    } catch (err) {
      return { stages: [], error: err.message || String(err) };
    }
  }
};


/**
 * Specialized Knowledge Base & Interactive Strategy Guides for Complex Cubes
 */
const PUZZLE_GUIDES = {
  cube3: {
    title: "3×3 Standard Rubik's Cube Guide",
    difficulty: "Medium",
    stagesCount: 7,
    summary: "The classic layer-by-layer CFOP method: White Cross -> First Layer Corners -> Second Layer Edges -> Yellow Cross -> Align Cross -> Corner Positioning -> Final Twist.",
    specialTips: [
      "Keep White on the bottom (D) and Yellow on top (U) throughout the solve.",
      "Centers never move relative to each other: White is opposite Yellow, Green opposite Blue, Red opposite Orange.",
      "The 4-move 'Sexy Move' (R U R' U') is the foundation for corners and triggers!"
    ]
  },
  cube2: {
    title: "2×2 Pocket Cube Guide",
    difficulty: "Easy",
    stagesCount: 3,
    summary: "Solved using the 3-step Ortega / Beginner Method: First Layer (White) -> Orient Top Layer (OLL) -> Permute Both Layers (PBL).",
    specialTips: [
      "Since a 2×2 has no centers, pick any piece with White as your reference point.",
      "Sune (R U R' U R U2 R') or Anti-Sune (R U2 R' U' R U' R') orients the top face quickly.",
      "Adjacent corner swap: T-Perm (R U R' U' R' F R2 U' R' U' R U R' F')."
    ]
  },
  cube4: {
    title: "4×4 Rubik's Revenge (Reduction Method)",
    difficulty: "Advanced",
    stagesCount: 4,
    summary: "1. Solve 6 Centers (using slice commutators) -> 2. Pair 12 Edge Wings -> 3. Solve 3×3 Stage -> 4. Fix OLL Parity & PLL Parity.",
    specialTips: [
      "Step 1 (Centers): Group 2×2 center blocks on each face. Remember: White opposite Yellow, Green opposite Blue, Red opposite Orange (with White on top, Green on front, Orange is on left!).",
      "Step 2 (Edge Pairing): Pair the 24 edge wings into 12 composite edge pairs using (R U R' F R' F' R) or slice-flip-slice (Uw' R U R' F R' F' R Uw).",
      "Step 3 (3×3 Solve): Once centers and edges are paired, treat the 4×4 as a standard 3×3!",
      "OLL Parity (1 flipped edge): Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'",
      "PLL Parity (2 swapped opposite edges): 2R2 U2 2R2 Uw2 2R2 Uw2"
    ]
  },
  cuboid: {
    title: "Cuboid Solution Guide",
    difficulty: "Advanced",
    stagesCount: 1,
    summary: "Cuboids only allow half-turns on their non-square faces. The guide reverses your own moves, or solves the cuboid by reduction when the history is unknown.",
    specialTips: [
      "Only faces whose two neighbouring dimensions are equal can make quarter turns; all other faces turn 180°."
    ]
  },
  mirror: {
    title: "🪞 Mirror / Bump Cube Solution Guide",
    difficulty: "Hard (Shape-Recognition)",
    stagesCount: 7,
    summary: "Mechanically 100% identical to a standard 3×3 speedcube! Solved strictly by geometry and piece dimensions instead of colors.",
    specialTips: [
      "1. Identify the 3 layer thicknesses: Thin (0.65), Medium (1.0), and Thick (1.35).",
      "2. Start with the THICKEST layer as your bottom cross: its center is the most recessed, and its edges are the longest blocks on the puzzle.",
      "3. You know a layer or piece is correctly placed when its outer surfaces form an unbroken, completely FLUSH flat plane with zero bumps or ridges.",
      "4. The algorithms are identical to the standard 3×3: Cross -> Corners (R U R' U') -> F2L Belt -> Top Cross -> Sune -> Niklas -> Final Corner Twist!"
    ]
  },
  fisher: {
    title: "🐟 Tony Fisher 45° Shape-Mod Guide",
    difficulty: "Very Hard (Shape & Parities)",
    stagesCount: 7,
    summary: "A 3×3 core rotated 45° around the vertical Y axis. Corners act as edges, edges act as corners, and single-color square centers have visible 90° orientation!",
    specialTips: [
      "1. Edge-Corner Duality: The 4 corner pieces of the 3×3 mechanism are flat triangular wedges, while the 4 middle-layer edges form the 4 vertical corners of the cube!",
      "2. Center Orientation Parity: Square centers must be rotated to match the directional grain. To rotate the top center by 90°: (R U R' U) × 5 or (M' U M U') × 2.",
      "3. Fisher 1-Edge-Flip Parity: Because the triangular corners are symmetrical, placing a corner upside-down appears solved but causes a single flipped edge on the last layer! Fix by popping out a middle-layer edge, flipping it, and resolving."
    ]
  },
  mixup: {
    title: "🔀 WitEden & Oskar Mixup 3×3 Solution Guide",
    difficulty: "Master (45° Jumbling & Orbit Interchanges)",
    stagesCount: 3,
    summary: "Invented by Oskar van Deventer. 45° slice turns allow centers and edges to swap orbits and interchange physical roles!",
    specialTips: [
      "Phase 1: Shape Restoration — Identify displaced centers sitting in edge tracks and edges in center tracks. Use 45° slice commutators (M45 M45 U2 M45' M45' U2) to return pieces to their proper tracks and restore the cubic shape.",
      "Phase 2: Center Interchange — Group centers onto their correct faces using slice swaps and outer face triggers.",
      "Phase 3: Standard 3×3 Solve & Parity — Solve the remaining cube using 3×3 algorithms. If an edge parity occurs, use an M45 slice adjustment to break symmetry and resolve."
    ]
  }
};


/**
 * Instant solve: the best reliable solution for every supported puzzle.
 *  - 2x2: optimal (bidirectional search)
 *  - 3x3 / Mirror / Fisher: Kociemba two-phase (near optimal)
 *  - 4x4: reduction (centres, edge pairing, 3x3 stage, parity)
 *  - cuboids / Mixup: exact inverse of the move history when available, otherwise a solver
 * Every result is verified by simulation before it is returned.
 *
 * Call: OptimalSolver.solve(type, faceletMap, size, effort, history, { pointer })
 */
class OptimalSolver {
  static solve(arg1, arg2, arg3, arg4, arg5, arg6) {
    let faceletMap = null, type = 'cube3', effort = 'full', history = [], pointer, pieces = null, precomputed = null;
    for (const a of [arg1, arg2, arg3, arg4, arg5, arg6]) {
      if (Array.isArray(a)) history = a;
      else if (a && typeof a === 'object' && a.U) faceletMap = a;
      else if (a && typeof a === 'object' && (typeof a.pointer === 'number' || a.pieces)) { if (typeof a.pointer === 'number') pointer = a.pointer; if (a.pieces) pieces = a.pieces; if (a.precomputed) precomputed = a.precomputed; }
      else if (typeof a === 'string') { if (a === 'fast' || a === 'full' || a === 'deep') effort = a; else type = a; }
    }
    const t0 = _now();
    const fail = (msg) => ({
      error: msg, moves: [], moveCount: 0, formatted: '', algorithm: '', isSolved: false,
      timeMs: Math.round(_now() - t0), method: 'Validator'
    });
    try {
      if (!faceletMap) throw new Error('No cube state available.');
      // Mixup: the real reduction solver works on the exact piece state (45° slices included)
      if (type === 'mixup' && pieces) {
        try {
          const r = solveMixupPieces(pieces, precomputed);
          const mv = r.moves.slice();
          return {
            moves: mv, moveCount: mv.length, formatted: mv.join(' '), algorithm: mv.join(' '),
            isSolved: mv.length === 0, timeMs: Math.round(_now() - t0), optimal: false,
            method: mv.length ? 'Mixup reduction (shape → centres → edges → 3×3, verified in the Mixup model)' : 'Already solved'
          };
        } catch (e) {
          return fail('Mixup solver: ' + (e.message || e));
        }
      }
      const { PuzzleModel } = _engine();
      const model = new PuzzleModel(dimsFromMap(faceletMap));
      const startState = model.fromMap(faceletMap);
      const hist = historyInverse(faceletMap, history, pointer);
      let res = null;

      if (model.isSolved(startState)) {
        res = { moves: [], method: 'Already solved', optimal: true };
      } else if (type === 'cube2') {
        const o = new (_beginner().Solver2)(faceletMap).optimal();
        res = { moves: o.moves, method: 'Optimal 2×2 search (fewest moves, verified)', optimal: true };
      } else if (type === 'cube3' || type === 'mirror' || type === 'fisher' || type === 'mixup') {
        const label = { mirror: 'Mirror Cube', fisher: 'Fisher Cube', mixup: 'Mixup 3×3', cube3: '3×3' }[type];
        let kc = null;
        try {
          kc = this.solve3x3(faceletMap, effort);
          if (!model.isSolved(model.applySequence(startState, kc.moves))) kc = null;
        } catch (e) { kc = null; }
        if (kc && (!hist || kc.moves.length <= hist.length)) {
          res = { moves: kc.moves, method: label + ' – Kociemba two-phase (near optimal)', optimal: false };
        } else if (hist) {
          res = { moves: hist, method: label + ' – exact inverse of your move history', optimal: false };
        } else {
          throw new Error('This position is not a valid ' + label + ' state (check for twisted corners, flipped edges or colour counts).');
        }
      } else if (type === 'cube4') {
        const r = _big().solve4x4(faceletMap);
        res = { moves: r.moves, method: '4×4 reduction (centres → edge pairing → 3×3 → parity)', optimal: false };
        if (hist && hist.length < res.moves.length) res = { moves: hist, method: '4×4 – exact inverse of your move history', optimal: false };
      } else {
        if (hist) {
          res = { moves: hist, method: 'Cuboid – exact inverse of your move history', optimal: false };
        } else {
          const r = _big().solveCuboid(faceletMap);
          res = { moves: r.moves, method: 'Cuboid reduction solver (verified)', optimal: false };
        }
      }

      // Safety net: never return something that does not solve the cube (45° Mixup histories can't be simulated)
      if (!res.moves.unverified && !model.isSolved(model.applySequence(startState, res.moves))) {
        throw new Error('Internal error: the computed solution did not solve the cube.');
      }
      const moves = Array.from(res.moves);
      return {
        moves, moveCount: moves.length, formatted: moves.join(' '), algorithm: moves.join(' '),
        isSolved: moves.length === 0, timeMs: Math.round(_now() - t0), method: res.method, optimal: !!res.optimal
      };
    } catch (err) {
      return fail(err.message || String(err));
    }
  }

  static solve3x3(faces, effort = 'full') {
    const t0 = _now();
    const solverLib = (typeof window !== 'undefined' ? window.KociembaSolver : null) || (typeof require !== 'undefined' ? require('./kociemba.js') : null);
    if (!solverLib) throw new Error('Kociemba solver module is not loaded.');
    if (!faces) throw new Error('No cube state available.');
    const centerMap = {};
    for (const f of ['U', 'R', 'F', 'D', 'L', 'B']) centerMap[faces[f][4]] = f;
    const normalized = {};
    for (const f of ['U', 'R', 'F', 'D', 'L', 'B']) {
      if (!faces[f] || faces[f].length !== 9) throw new Error('Face ' + f + ' must have exactly 9 facelets.');
      normalized[f] = faces[f].map((val) => centerMap[val] || val);
    }
    const cube = solverLib.cubeFromFaces(normalized);
    const solution = solverLib.solve(cube, { effort });
    const formatted = solverLib.formatAlgorithm(solution);
    const moves = formatted.trim().length > 0 ? formatted.trim().split(/\s+/) : [];
    return { moves, moveCount: moves.length, formatted: moves.join(' '), timeMs: Math.round(_now() - t0) };
  }
}

// Global export for browser UMD & Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { VirtualCube, LBLSolver, Cube2Solver, OptimalSolver, GuideBuilder, PUZZLE_GUIDES, simplifyMoves, historyInverse, dimsFromMap };
} else {
  window.VirtualCube = VirtualCube;
  window.LBLSolver = LBLSolver;
  window.Cube2Solver = Cube2Solver;
  window.OptimalSolver = OptimalSolver;
  window.GuideBuilder = GuideBuilder;
  window.PUZZLE_GUIDES = PUZZLE_GUIDES;
  window.simplifyMoves = simplifyMoves;
}
