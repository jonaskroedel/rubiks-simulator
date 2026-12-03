/**
 * Real solvers for puzzles beyond the 3x3: 4x4 (reduction) and, built on the same
 * machinery, cuboids. Every result is verified by simulation on PuzzleModel.
 */
(function (root) {
  const _req = (name, glob) => (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports)
    ? require(name) : root[glob];
  const PM = () => (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports)
    ? require('./puzzle_engine.js').PuzzleModel : root.PuzzleModel;
  const ML = () => (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports)
    ? require('./macro_solver.js').MacroLibrary : root.MacroLibrary;
  const KOC = () => (typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports)
    ? require('./kociemba.js') : root.KociembaSolver;

  const OPP = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' };
  const inverseToken = (t) => (t.endsWith("'") ? t.slice(0, -1) : t.endsWith('2') ? t : t + "'");

  /** Number of boundary axes of a sticker's cubie: 1 = centre, 2 = edge/wing, 3 = corner. */
  function classify(model) {
    return model.sticker.map((s) => {
      let c = 0;
      for (const ax of ['x', 'y', 'z']) {
        const g = { x: s.gx, y: s.gy, z: s.gz }[ax];
        if (g === 0 || g === model.dims[ax] - 1) c++;
      }
      return c;
    });
  }

  /**
   * Colour scheme for a puzzle without fixed centres: take the corner currently at
   * D-B-L and declare its three colours to belong on D, B and L (opposites follow).
   */
  function schemeFromCorner(model, state) {
    const find = (face) => model._lookup.get(`0,0,0,${face}`);
    const cD = state[find('D')], cB = state[find('B')], cL = state[find('L')];
    const scheme = { D: cD, B: cB, L: cL, U: OPP[cD], F: OPP[cB], R: OPP[cL] };
    const set = new Set(Object.values(scheme));
    if (set.size !== 6) throw new Error('Invalid colour scheme: the corner stickers do not match a standard cube colouring.');
    return scheme;
  }

  /** Simplify a token list by merging moves that act on the same axis/layer. */
  function simplifyTokens(model, tokens) {
    const elem = [];
    for (const t of tokens) {
      for (const p of model.parseToken(t)) {
        let amount = p.amount;
        if (!model.quarterAllowed(p.axis) && ((amount % 2) + 2) % 2 === 1) amount = 2;
        elem.push({ axis: p.axis, layer: p.layer, amount });
      }
    }
    const out = [];
    let i = 0;
    while (i < elem.length) {
      let j = i;
      const sums = new Map();
      while (j < elem.length && elem[j].axis === elem[i].axis) {
        const k = elem[j].layer;
        sums.set(k, (sums.get(k) || 0) + elem[j].amount);
        j++;
      }
      for (const [layer, a] of [...sums.entries()].sort((x, y) => x[0] - y[0])) {
        const am = ((a % 4) + 4) % 4;
        if (am) out.push({ axis: elem[i].axis, layer, amount: am });
      }
      i = j;
    }
    return out.map((e) => model.tokenFor(e.axis, e.layer, e.amount));
  }

  const PARITY_ALGS = [
    '2R2 U2 2R2 Uw2 2R2 Uw2',                                          // PLL parity (swaps two wings)
    "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'"         // OLL parity (flips an edge)
  ];

  // ---------------------------------------------------------------------------
  // 4x4
  // ---------------------------------------------------------------------------
  function reducedFaces4(model4, model3, state, scheme) {
    const map = {};
    for (const f of ['U', 'D', 'F', 'B', 'L', 'R']) map[f] = [];
    const g4 = (k) => (k === 0 ? 0 : k === 2 ? 3 : 1);
    const inv = {};
    for (const f of Object.keys(scheme)) inv[scheme[f]] = f;
    model3.sticker.forEach((s) => {
      const j = model4._lookup.get(`${g4(s.gx)},${g4(s.gy)},${g4(s.gz)},${s.face}`);
      const isCentre = (s.gx === 1 ? 1 : 0) + (s.gy === 1 ? 1 : 0) + (s.gz === 1 ? 1 : 0) === 2;
      map[s.face][s.idx] = isCentre ? s.face : inv[state[j]];
    });
    return map;
  }

  function solve4x4(faceletMap, opts = {}) {
    const PuzzleModel = PM(), MacroLibrary = ML(), K = KOC();
    const t0 = Date.now();
    const model = new PuzzleModel([4, 4, 4]);
    let state = model.fromMap(faceletMap);
    const original = state.slice();
    const lib = MacroLibrary.get(model, { maxSupport: 28 });
    const scheme = schemeFromCorner(model, state);
    const cls = classify(model);
    const n = model.n;
    const stages = [];
    const extras = lib.makeExtras(PARITY_ALGS);

    const addStage = (id, title, toks) => {
      const clean = simplifyTokens(model, toks);
      stages.push({ id, title, moves: clean });
      return clean;
    };

    // Stage 1: centres
    const tCentre = model.sticker.map((s, i) => (cls[i] === 1 ? scheme[s.face] : null));
    const noProt = new Uint8Array(n);
    let r = lib.runStage(state, { target: tCentre, prot: noProt }, { maxSteps: 60 });
    if (!r.ok) throw new Error('4x4 solver: could not complete the centres.');
    state = r.state;
    addStage('cube4_centers', 'Step 1: Solve the 6 centres', r.tokens);

    // Stage 2: pair the edge wings (two wings of an edge must show identical colours)
    const partner = new Int16Array(n).fill(-1);
    model.sticker.forEach((s, i) => {
      if (cls[i] !== 2) return;
      const g = { x: s.gx, y: s.gy, z: s.gz };
      const free = ['x', 'y', 'z'].find((ax) => g[ax] !== 0 && g[ax] !== model.dims[ax] - 1);
      const o = { ...g, [free]: model.dims[free] - 1 - g[free] };
      partner[i] = model._lookup.get(`${o.x},${o.y},${o.z},${s.face}`);
    });
    const protC = new Uint8Array(n);
    cls.forEach((c, i) => { if (c === 1) protC[i] = 1; });
    r = lib.runStage(state, { partner, prot: protC }, { maxSteps: 250, deep: true, extras });
    if (!r.ok) throw new Error('4x4 solver: could not pair the edges. score ' + r.score + '/' + r.total + ' steps ' + r.steps);
    state = r.state;
    addStage('cube4_edges', 'Step 2: Pair up the 24 edge wings', r.tokens);

    // Stage 3: corners / reduced 3x3
    const model3 = new PuzzleModel([3, 3, 3]);
    const parityToks = [];
    let solution = null;
    for (let attempt = 0; attempt < 3 && !solution; attempt++) {
      try {
        const cube = K.cubeFromFaces(reducedFaces4(model, model3, state, scheme));
        solution = K.formatAlgorithm(K.solve(cube, { effort: 'fast' }));
      } catch (e) {
        const name = e && e.constructor ? e.constructor.name : '';
        const alg = name === 'EdgeFlipError' ? PARITY_ALGS[1] : name === 'ParityError' ? PARITY_ALGS[0] : null;
        if (!alg) throw e;
        parityToks.push(...alg.split(' '));
        state = model.applySequence(state, alg);
      }
    }
    if (solution === null) throw new Error('4x4 solver: reduction to 3x3 failed.');
    if (parityToks.length) addStage('cube4_parity', 'Step 3: Fix 4x4 parity', parityToks);
    const finalToks = solution.trim() ? solution.trim().split(/\s+/) : [];
    state = model.applySequence(state, finalToks);
    addStage('cube4_3x3', 'Step 4: Solve like a 3x3 (corners + edges)', finalToks);

    if (!model.isSolved(state)) throw new Error('4x4 solver produced an unsolved state (internal error).');
    const all = stages.flatMap((s) => s.moves);
    // final safety check against the original facelets
    const check = model.applySequence(original, all);
    if (!model.isSolved(check)) throw new Error('4x4 solution failed verification.');
    return { stages, moves: all, timeMs: Date.now() - t0 };
  }

  // ---------------------------------------------------------------------------
  // Cuboids (any dimensions) - used when no move history is available
  // ---------------------------------------------------------------------------
  /** Bidirectional BFS over complete colour states (fine for small cuboids). */
  function fullBidirectional(model, start, goal, moves, maxEach, nodeLimit) {
    const key = (s) => s.join('');
    const sk = key(start), gk = key(goal);
    if (sk === gk) return [];
    const fwd = new Map([[sk, null]]), bwd = new Map([[gk, null]]);
    let ff = [start], bf = [goal];
    const invMoves = moves.map((mv) => {
      const inv = new Int16Array(model.n);
      for (let i = 0; i < model.n; i++) inv[mv.perm[i]] = i;
      return inv;
    });
    const step = (frontier, seen, other, forward) => {
      const next = [];
      for (const s of frontier) {
        const k = key(s);
        for (let m = 0; m < moves.length; m++) {
          const perm = forward ? moves[m].perm : invMoves[m];
          const t = new Array(model.n);
          for (let i = 0; i < model.n; i++) t[perm[i]] = s[i];
          const tk = key(t);
          if (seen.has(tk)) continue;
          seen.set(tk, { prev: k, m });
          if (other.has(tk)) return { meet: tk };
          next.push(t);
        }
      }
      return { next };
    };
    const path = (meet) => {
      const left = [];
      let k = meet;
      while (fwd.get(k)) { const e = fwd.get(k); left.push(moves[e.m].token); k = e.prev; }
      left.reverse();
      const right = [];
      k = meet;
      while (bwd.get(k)) { const e = bwd.get(k); right.push(moves[e.m].token); k = e.prev; }
      return [...left, ...right];
    };
    for (let d = 0; d < maxEach * 2; d++) {
      if (fwd.size + bwd.size > nodeLimit) return null;
      const useF = ff.length <= bf.length;
      const r = useF ? step(ff, fwd, bwd, true) : step(bf, bwd, fwd, false);
      if (r.meet) return path(r.meet);
      if (useF) ff = r.next; else bf = r.next;
    }
    return null;
  }

  /** Bidirectional BFS on colour strings of a closed slot subset ("band"). */
  function bandBidirectional(start, goal, perms, tokens, maxEach, nodeLimit) {
    const m = start.length;
    const sk = start.join(''), gk = goal.join('');
    if (sk === gk) return [];
    const inv = perms.map((p) => { const r = new Int16Array(m); for (let i = 0; i < m; i++) r[p[i]] = i; return r; });
    const fwd = new Map([[sk, null]]), bwd = new Map([[gk, null]]);
    let ff = [start], bf = [goal];
    const step = (frontier, seen, other, forward) => {
      const next = [];
      for (const s of frontier) {
        const k = s.join('');
        for (let q = 0; q < perms.length; q++) {
          const perm = forward ? perms[q] : inv[q];
          const t = new Array(m);
          for (let i = 0; i < m; i++) t[perm[i]] = s[i];
          const tk = t.join('');
          if (seen.has(tk)) continue;
          seen.set(tk, { prev: k, q });
          if (other.has(tk)) return { meet: tk };
          next.push(t);
        }
      }
      return { next };
    };
    for (let d = 0; d < maxEach * 2; d++) {
      if (fwd.size + bwd.size > nodeLimit) return null;
      const useF = ff.length <= bf.length;
      const r = useF ? step(ff, fwd, bwd, true) : step(bf, bwd, fwd, false);
      if (r.meet) {
        const left = [];
        let k = r.meet;
        while (fwd.get(k)) { const e = fwd.get(k); left.push(tokens[e.q]); k = e.prev; }
        left.reverse();
        const right = [];
        k = r.meet;
        while (bwd.get(k)) { const e = bwd.get(k); right.push(tokens[e.q]); k = e.prev; }
        return [...left, ...right];
      }
      if (useF) ff = r.next; else bf = r.next;
    }
    return null;
  }

  /**
   * 3 x N x 3 towers (N >= 4, long axis = y, e.g. the 3x3x4): solve the middle band by search,
   * then finish the reduced 3x3 with phase 2 of the two-phase algorithm (its group
   * <U,D,L2,R2,F2,B2> is exactly what such a cuboid can do).
   */
  function solveTower(model, start, scheme) {
    const PuzzleModel = PM(), K = KOC();
    const N = model.dims.y;
    const n = model.n;
    const A = 3; // width = depth = 3
    const bandSlots = [];
    model.sticker.forEach((s, i) => {
      const single = A === 3 && s.gx === 1 && s.gz === 1 && (s.face === 'U' || s.face === 'D');
      if ((s.gy > 0 && s.gy < N - 1) || single) bandSlots.push(i);
    });
    const bandIdx = new Map(bandSlots.map((s, i) => [s, i]));
    const moves = model.allMoves().filter((mv) => !(mv.axis === 'y' && (mv.layer === 0 || mv.layer === N - 1)));
    const perms = [], tokens = [];
    for (const mv of moves) {
      const p = new Int16Array(bandSlots.length);
      for (let i = 0; i < bandSlots.length; i++) {
        const j = bandIdx.get(mv.perm[bandSlots[i]]);
        if (j === undefined) throw new Error('Band is not closed under the moves.');
        p[i] = j;
      }
      perms.push(p); tokens.push(mv.token);
    }
    const goalBand = bandSlots.map((s) => scheme[model.sticker[s].face]);
    const model3 = new PuzzleModel([A, A, A]);
    const inv = {};
    for (const f of Object.keys(scheme)) inv[scheme[f]] = f;
    const reduce = (st) => {
      const map = { U: [], D: [], F: [], B: [], L: [], R: [] };
      model3.sticker.forEach((s) => {
        const y = s.gy === 0 ? 0 : s.gy === 1 ? 1 : N - 1;
        const j = model._lookup.get(`${s.gx},${y},${s.gz},${s.face}`);
        map[s.face][s.idx] = inv[st[j]];
      });
      return K.cubeFromFaces(map);
    };

    // Solve the band; if the reduced cube then has the wrong parity, retry behind a different prefix move.
    const singles = moves.filter((mv) => mv.amount === 2 || mv.axis === 'y');
    const prefixes = [null, ...singles.map((mv) => ({ perm: mv.perm, toks: [mv.token] }))];
    for (const p of singles) for (const q of singles) {
      if (p.axis === q.axis && p.layer === q.layer) continue;
      const perm = new Int16Array(n);
      for (let i = 0; i < n; i++) perm[i] = q.perm[p.perm[i]];
      prefixes.push({ perm, toks: [p.token, q.token] });
    }
    let lastErr = null;
    for (const pre of prefixes) {
      const st0 = pre ? model.applyPerm(start, pre.perm) : start;
      const bandSol = bandBidirectional(bandSlots.map((s) => st0[s]), goalBand, perms, tokens, 8, 600000);
      if (!bandSol) { lastErr = new Error('Could not solve the middle band of the cuboid.'); continue; }
      const st = model.applySequence(st0, bandSol);
      let cube;
      try { cube = reduce(st); } catch (err) { lastErr = err; continue; }
      const sol = K.formatAlgorithm(K.solve(cube, { nodeBudget: 0 }));
      const finalToks = sol.trim() ? sol.trim().split(/\s+/) : [];
      if (finalToks.some((t) => /^[LRFB]/.test(t) && !t.endsWith('2'))) { lastErr = new Error('Reduced cuboid left the half-turn group.'); continue; }
      return { bandSol: pre ? [...pre.toks, ...bandSol] : bandSol, finalToks };
    }
    throw lastErr || new Error('Tower solve failed.');
  }

  function solveCuboid(faceletMap, opts = {}) {
    const PuzzleModel = PM(), MacroLibrary = ML();
    const t0 = Date.now();
    const a = faceletMap.U.length, bb = faceletMap.F.length, c = faceletMap.L.length;
    const Nx = Math.round(Math.sqrt((a * bb) / c)), Ny = Math.round(bb / Nx), Nz = Math.round(a / Nx);
    const model = new PuzzleModel([Nx, Ny, Nz]);
    const n = model.n;
    const start = model.fromMap(faceletMap);
    const moves = model.allMoves();
    const identity = { U: 'U', D: 'D', F: 'F', B: 'B', L: 'L', R: 'R' };
    const schemes = [identity];
    try { const cs = schemeFromCorner(model, start); if (JSON.stringify(cs) !== JSON.stringify(identity)) schemes.push(cs); } catch (e) { /* ignore */ }
    const mk = (id, title, toks) => ({ id, title, moves: simplifyTokens(model, toks) });
    const finish = (stages) => {
      const all = stages.flatMap((s) => s.moves);
      if (!model.isSolved(model.applySequence(start, all))) return null;
      return { stages, moves: all, timeMs: Date.now() - t0 };
    };

    for (const scheme of schemes) {
    const goal = model.sticker.map((s) => scheme[s.face]);
    // 1) small puzzles: exact meet-in-the-middle over the whole state
    const small = n <= 64 && !opts.skipSearch ? fullBidirectional(model, start, goal, moves, 8, 1500000) : null;
    if (small) {
      const r = finish([mk('cuboid_search', 'Shortest solution (exhaustive search)', small)]);
      if (r) return r;
    }

    // 2) 3 x N x 3 towers (3x3x4, 3x3x5, ...): band search + two-phase phase 2
    if (((Nx === 3 && Nz === 3 && Ny >= 4) )) {
      try {
        const t = solveTower(model, start, scheme);
        const r = finish([
          mk('cuboid_band', 'Step 1: Pair up the middle layers', t.bandSol),
          mk('cuboid_final', 'Step 2: Solve the outer layers (half-turns only on the sides)', t.finalToks)
        ]);
        if (r) return r;
      } catch (e) { if (opts.log) opts.log.push(e.message); }
    }

    // 3) staged commutator solver: centres -> edges -> corners, with random restarts
    //    (only for puzzles too large for exhaustive search; it does not help the small ones)
    if (n <= 64) continue;
    const cls = classify(model);
    const lib = MacroLibrary.get(model, { maxSupport: 28, setupDepth: 3 });
    const attempts = opts.attempts || 25;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let st = start.slice();
      const prot = new Uint8Array(n);
      const stages = [];
      let ok = true;
      const names = { 1: 'Centres', 2: 'Edges', 3: 'Corners' };
      for (const k of [1, 2, 3]) {
        const target = model.sticker.map((s, i) => (cls[i] === k ? scheme[s.face] : null));
        if (!target.some((x) => x != null)) continue;
        const r = lib.runStage(st, { target, prot }, { maxSteps: 200, deep: attempt === 0 });
        st = r.state;
        if (r.tokens.length) stages.push(mk('cuboid_' + names[k].toLowerCase(), 'Step: ' + names[k], r.tokens));
        if (!r.ok) { ok = false; break; }
        cls.forEach((cc, i) => { if (cc === k) prot[i] = 1; });
      }
      if (ok && model.isSolved(st)) {
        const r = finish(stages);
        if (r) return r;
      }
    }
    }
    throw new Error('This painted cuboid position could not be solved automatically. Use moves from the solved cuboid (the history is then reversed exactly), or check the sticker colours.');
  }

  const api = { solveCuboid, solve4x4, schemeFromCorner, classify, simplifyTokens, PARITY_ALGS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BigSolvers = api;
})(typeof window !== 'undefined' ? window : globalThis);
