/**
 * Verified step-by-step solvers for the 2x2 and the 3x3 (also used for Mirror / Fisher).
 *
 * Every stage is found by SIMULATION on PuzzleModel and checked before it is accepted:
 *  - building stages (cross, first-layer corners, middle edges, 2x2 first layer) use a
 *    bidirectional search over the pieces tracked so far,
 *  - last-layer stages search over compositions of well-known algorithms.
 * Nothing here is a hard-coded move list that is merely assumed to work.
 */
(function (root) {
  const isNode = typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports;
  const PuzzleModel = isNode ? require('./puzzle_engine.js').PuzzleModel : root.PuzzleModel;
  const OPPOSITE = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' };
  const FACE_ORDER = ['U', 'D', 'F', 'B', 'L', 'R'];
  const invTok = (t) => (t.endsWith("'") ? t.slice(0, -1) : t.endsWith('2') ? t : t + "'");

  /** face -> label scheme read from the centres (3x3) */
  function schemeFromCentres(model, state) {
    const scheme = {};
    for (const f of FACE_ORDER) {
      const mid = model._lookup.get(`${f === 'R' ? 2 : f === 'L' ? 0 : 1},${f === 'U' ? 2 : f === 'D' ? 0 : 1},${f === 'F' ? 2 : f === 'B' ? 0 : 1},${f}`);
      scheme[f] = state[mid];
    }
    if (new Set(Object.values(scheme)).size !== 6) throw new Error('The six centre colours must all be different.');
    return scheme;
  }

  /** face -> label scheme read from the corner at D-B-L (2x2) */
  function schemeFromCorner(model, state) {
    const g = (f) => state[model._lookup.get(`0,0,0,${f}`)];
    const cD = g('D'), cB = g('B'), cL = g('L');
    const scheme = { D: cD, B: cB, L: cL, U: OPPOSITE[cD], F: OPPOSITE[cB], R: OPPOSITE[cL] };
    if (new Set(Object.values(scheme)).size !== 6) throw new Error('The corner colours do not form a valid 2x2 colouring.');
    return scheme;
  }

  class Tracker {
    /** Tracks cubies (pieces) of a model whose stickers carry labels. */
    constructor(model, scheme) {
      this.model = model;
      this.scheme = scheme;
      this.faceOfLabel = {};
      for (const f of FACE_ORDER) this.faceOfLabel[scheme[f]] = f;
      // slots grouped per cubie
      this.cubies = new Map();
      model.sticker.forEach((s, i) => {
        const k = `${s.gx},${s.gy},${s.gz}`;
        if (!this.cubies.has(k)) this.cubies.set(k, []);
        this.cubies.get(k).push(i);
      });
    }

    /** current slots of a piece given by its label set -> {label: slot} */
    locate(state, labels) {
      const want = [...labels].sort().join('');
      for (const slots of this.cubies.values()) {
        if (slots.length !== labels.length) continue;
        if (slots.map((i) => state[i]).sort().join('') === want) {
          const out = {};
          for (const i of slots) out[state[i]] = i;
          return out;
        }
      }
      throw new Error(`Piece ${want} not found`);
    }

    /** home slots of a piece {label: slot} */
    home(labels) {
      const faces = labels.map((l) => this.faceOfLabel[l]);
      for (const slots of this.cubies.values()) {
        if (slots.length !== labels.length) continue;
        const fs = slots.map((i) => this.model.sticker[i].face);
        if (faces.every((f) => fs.includes(f))) {
          const out = {};
          for (const l of labels) out[l] = slots.find((i) => this.model.sticker[i].face === this.faceOfLabel[l]);
          return out;
        }
      }
      throw new Error(`No home for ${labels.join('')}`);
    }

    /** tuple of slot indices for a list of pieces (each piece = array of labels) */
    tuple(state, pieces) {
      const t = [];
      for (const p of pieces) { const loc = this.locate(state, p); for (const l of p) t.push(loc[l]); }
      return t;
    }

    goalTuple(pieces) {
      const t = [];
      for (const p of pieces) { const h = this.home(p); for (const l of p) t.push(h[l]); }
      return t;
    }
  }

  /**
   * Bidirectional breadth-first search on tuples of tracked sticker slots.
   * moves: [{perm, inv, token, axis, layer, ...}]  returns array of tokens or null.
   */
  function bidirectional(start, goal, moves, maxDepthEach = 6, nodeLimit = 1.5e6) {
    const key = (t) => t.join(',');
    const sk = key(start), gk = key(goal);
    if (sk === gk) return [];
    const fwd = new Map([[sk, null]]);
    const bwd = new Map([[gk, null]]);
    let ff = [{ t: start, k: sk }], bf = [{ t: goal, k: gk }];
    const same = (a, b) => a.axis === b.axis && a.layer === b.layer;
    const build = (meetKey) => {
      const left = [];
      let k = meetKey;
      while (fwd.get(k)) { const e = fwd.get(k); left.push(e.mv.token); k = e.prev; }
      left.reverse();
      const right = [];
      k = meetKey;
      while (bwd.get(k)) { const e = bwd.get(k); right.push(e.mv.token); k = e.prev; }
      return [...left, ...right];
    };
    const expand = (frontier, seen, other, forward) => {
      const next = [];
      for (const { t, k } of frontier) {
        const last = seen.get(k) ? seen.get(k).mv : null;
        for (const mv of moves) {
          if (last && (same(last, mv) || (last.axis === mv.axis && last.layer > mv.layer))) continue;
          const perm = forward ? mv.perm : mv.invPerm;
          const nt = t.map((s) => perm[s]);
          const nk = key(nt);
          if (seen.has(nk)) continue;
          seen.set(nk, { prev: k, mv });
          if (other.has(nk)) return { meet: nk };
          next.push({ t: nt, k: nk });
        }
      }
      return { next };
    };
    for (let d = 0; d < maxDepthEach * 2; d++) {
      if (fwd.size + bwd.size > nodeLimit) return null;
      const useF = ff.length <= bf.length;
      const r = useF ? expand(ff, fwd, bwd, true) : expand(bf, bwd, fwd, false);
      if (r.meet) return build(r.meet);
      if (useF) ff = r.next; else bf = r.next;
      if (!ff.length && !bf.length) return null;
    }
    return null;
  }

  /** Breadth-first search over compositions of algorithms (with optional U pre-turns). */
  function algSearch(model, state, goalFn, algs, opts = {}) {
    const maxDepth = opts.maxDepth || 3;
    const pre = opts.pre || ['', 'U', 'U2', "U'"];
    const post = opts.post || ['', 'U', 'U2', "U'"];
    const candidates = [];
    for (const a of algs) for (const p of pre) {
      const toks = [...(p ? [p] : []), ...a.trim().split(/\s+/)];
      candidates.push({ toks, len: toks.length });
    }
    const finish = (st, path) => {
      for (const po of post) {
        const s2 = po ? model.applyToken(st, po) : st;
        if (goalFn(s2)) return [...path, ...(po ? [po] : [])];
      }
      return null;
    };
    let level = [{ st: state, path: [] }];
    const f0 = finish(state, []);
    if (f0) return f0;
    const seen = new Set([state.join('')]);
    for (let depth = 1; depth <= maxDepth; depth++) {
      const next = [];
      let best = null;
      for (const { st, path } of level) {
        for (const c of candidates) {
          const s2 = model.applySequence(st, c.toks);
          const k = s2.join('');
          if (seen.has(k) && depth > 1) continue;
          seen.add(k);
          const p2 = [...path, ...c.toks];
          const fin = finish(s2, p2);
          if (fin && (!best || fin.length < best.length)) best = fin;
          next.push({ st: s2, path: p2 });
        }
      }
      if (best) return best;
      level = next;
      if (level.length > 6000) level = level.slice(0, 6000);
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  const sidesMoves = (model, faces) => {
    const out = [];
    for (const mv of model.allMoves()) {
      if (mv.layer !== 0 && mv.layer !== model.dims[mv.axis] - 1) continue;
      const face = (() => {
        const hi = mv.layer === model.dims[mv.axis] - 1;
        return { x: hi ? 'R' : 'L', y: hi ? 'U' : 'D', z: hi ? 'F' : 'B' }[mv.axis];
      })();
      if (faces && !faces.includes(face)) continue;
      const inv = new Int16Array(model.n);
      for (let i = 0; i < model.n; i++) inv[mv.perm[i]] = i;
      out.push({ ...mv, face, invPerm: inv });
    }
    return out;
  };

  const stageInfo = (id, title, badge, goal, explanation, algReference, moves) => ({
    id, title, badge, goal, explanation, algReference, moves, moveCount: moves.length
  });

  const simplify = (model, toks) => {
    // merge neighbouring moves of the same layer (outer faces only, which is all we emit)
    const out = [];
    const parse = (t) => {
      const m = t.match(/^([UDLRFB])(['2]?)$/);
      return m ? { f: m[1], a: m[2] === "'" ? 3 : m[2] === '2' ? 2 : 1 } : null;
    };
    for (const t of toks) {
      const p = parse(t), q = out.length ? parse(out[out.length - 1]) : null;
      if (p && q && p.f === q.f) {
        out.pop();
        const a = (p.a + q.a) % 4;
        if (a) out.push(p.f + (a === 1 ? '' : a === 2 ? '2' : "'"));
      } else out.push(t);
    }
    return out;
  };

  // ---------------------------------------------------------------------------
  // 3x3 beginner method (white = D on the bottom, yellow = U on top)
  // ---------------------------------------------------------------------------
  class BeginnerSolver3 {
    constructor(faceletMap) {
      this.model = new PuzzleModel([3, 3, 3]);
      this.state = this.model.fromMap(faceletMap);
      this.start = this.state.slice();
      this.scheme = schemeFromCentres(this.model, this.state);
      this.tr = new Tracker(this.model, this.scheme);
      this.moves = sidesMoves(this.model);
      this.stages = [];
    }

    run(toks) { this.state = this.model.applySequence(this.state, toks); }

    // label helpers: scheme[face] is the label of that face's centre
    L(f) { return this.scheme[f]; }

    edge(a, b) { return [this.L(a), this.L(b)]; }
    corner(a, b, c) { return [this.L(a), this.L(b), this.L(c)]; }

    buildStage(pieces, maxEach = 6) {
      const tuple = this.tr.tuple(this.state, pieces);
      const goal = this.tr.goalTuple(pieces);
      const sol = bidirectional(tuple, goal, this.moves, maxEach);
      if (!sol) throw new Error('Stage search failed');
      this.run(sol);
      return simplify(this.model, sol);
    }

    solve() {
      const m = this.model;
      const solved = [];
      const push = (...a) => this.stages.push(stageInfo(...a));

      // 1. cross
      let toks = [];
      const crossEdges = [['D', 'F'], ['D', 'R'], ['D', 'B'], ['D', 'L']].map(([a, b]) => this.edge(a, b));
      for (let i = 0; i < 4; i++) {
        solved.push(crossEdges[i]);
        toks.push(...this.buildStage(solved, 7));
      }
      toks = simplify(m, toks);
      push('stage1_cross', 'Step 1: The White Cross', 'Foundation',
        'Form a white cross on the bottom face (D) with every edge colour matching the adjacent centre.',
        'Bring the four white edge pieces to the bottom one by one. Each edge must end up with its second colour matching the centre of the side it touches. Pieces already placed stay in place.',
        'Move each white edge down, then align its side colour with its centre', toks);

      // 2. first-layer corners
      toks = [];
      for (const [a, b] of [['F', 'R'], ['F', 'L'], ['B', 'R'], ['B', 'L']]) {
        solved.push(this.corner('D', a, b));
        toks.push(...this.buildStage(solved, 7));
      }
      toks = simplify(m, toks);
      push('stage2_corners', 'Step 2: First Layer Corners', 'Layer 1',
        'Insert the 4 white corners so the whole white face and the first layer are complete.',
        'Place each white corner above its slot and insert it - the classic trigger is R U R\' U\' repeated until the corner drops in correctly. The cross stays intact.',
        "R U R' U' (repeat)", toks);

      // 3. middle-layer edges
      toks = [];
      for (const [a, b] of [['F', 'R'], ['F', 'L'], ['B', 'R'], ['B', 'L']]) {
        solved.push(this.edge(a, b));
        toks.push(...this.buildStage(solved, 7));
      }
      toks = simplify(m, toks);
      push('stage3_middle', 'Step 3: Second Layer (Middle Belt)', 'F2L Edges',
        'Insert the 4 middle-layer edges to complete the first two layers.',
        'Edges without yellow in the top layer are inserted into the middle layer: align the front colour with its centre, then use the right or left insertion trigger.',
        "Right: U R U' R' U' F' U F | Left: U' L' U L U F U' F'", toks);

      // 4. yellow cross
      const isF2L = (s) => {
        const loc = (pieces) => this.tr.tuple(s, pieces).join(',') === this.tr.goalTuple(pieces).join(',');
        return loc(solved);
      };
      const crossOnTop = (s) => ['F', 'R', 'B', 'L'].every((f) => {
        const slot = m._lookup.get(`${f === 'R' ? 2 : f === 'L' ? 0 : 1},2,${f === 'F' ? 2 : f === 'B' ? 0 : 1},U`);
        return s[slot] === this.L('U');
      });
      let sol = algSearch(m, this.state, (s) => isF2L(s) && crossOnTop(s),
        ["F R U R' U' F'", "F U R U' R' F'"], { maxDepth: 3 });
      if (!sol) throw new Error('Yellow cross search failed');
      this.run(sol);
      push('stage4_yellow_cross', 'Step 4: Top Yellow Cross', 'OLL Cross',
        'Form a yellow cross on the top face (U); the side colours do not matter yet.',
        'Look at the yellow pattern on top: dot, "L" shape or line. Repeat F R U R\' U\' F\' (with the line horizontal or the L at the back-left) until a cross appears.',
        "F R U R' U' F'", simplify(m, sol));

      // 5. align cross edges (PLL edges) - keeps the yellow cross
      const edgesAligned = (s) => ['F', 'R', 'B', 'L'].every((f) => {
        const slot = m._lookup.get(`${f === 'R' ? 2 : f === 'L' ? 0 : 1},2,${f === 'F' ? 2 : f === 'B' ? 0 : 1},${f}`);
        return s[slot] === this.L(f);
      });
      sol = algSearch(m, this.state, (s) => isF2L(s) && crossOnTop(s) && edgesAligned(s),
        ["R U R' U R U2 R' U"], { maxDepth: 3 });
      if (!sol) throw new Error('Edge alignment search failed');
      this.run(sol);
      push('stage5_align_cross', 'Step 5: Align Yellow Cross Edges', 'PLL Edges',
        'Swap the top cross edges so their side colours match the Front, Right, Back and Left centres.',
        'Turn U until as many edges as possible match their centres; if two match, hold them at the back and right and repeat the Sune-style algorithm until all four match.',
        "R U R' U R U2 R' U", simplify(m, sol));

      // 6. position the last corners (orientation may still be wrong)
      const cornersPlaced = (s) => {
        const top = [['F', 'R'], ['F', 'L'], ['B', 'R'], ['B', 'L']];
        for (const [a, b] of top) {
          const labels = this.corner('U', a, b);
          const loc = this.tr.locate(s, labels);
          const home = this.tr.home(labels);
          const sets = (o) => Object.values(o).map((i) => `${m.sticker[i].gx}${m.sticker[i].gy}${m.sticker[i].gz}`)[0];
          if (sets(loc) !== sets(home)) return false;
        }
        return true;
      };
      const keep = (s) => isF2L(s) && crossOnTop(s) && edgesAligned(s);
      sol = algSearch(m, this.state, (s) => keep(s) && cornersPlaced(s),
        ["U R U' L' U R' U' L"], { maxDepth: 3, pre: ['', 'U', 'U2', "U'"], post: ['', 'U', 'U2', "U'"] });
      if (!sol) throw new Error('Corner positioning search failed');
      this.run(sol);
      push('stage6_position_corners', 'Step 6: Position Top Corners', 'PLL Corners',
        'Cycle the yellow corners into their correct positions (they may still be twisted).',
        'Find a corner that already sits in the right place (even if twisted), hold it at the front-right and repeat the corner-cycling algorithm until all four are in place.',
        "U R U' L' U R' U' L", simplify(m, sol));

      // 7. orient last corners
      toks = [];
      const topCornerSlot = (a, b) => m._lookup.get(`${a === 'R' || b === 'R' ? 2 : 0},2,${a === 'F' || b === 'F' ? 2 : 0},U`);
      for (let c = 0; c < 4; c++) {
        for (let k = 0; k < 6 && this.state[topCornerSlot('F', 'R')] !== this.L('U'); k++) {
          const a = "R' D' R D".split(' ');
          this.run(a); toks.push(...a);
        }
        this.run(['U']); toks.push('U');
      }
      for (let i = 0; i < 4 && !m.isSolved(this.state); i++) { this.run(['U']); toks.push('U'); }
      if (!m.isSolved(this.state)) throw new Error('Final orientation failed');
      push('stage7_orient_corners', 'Step 7: Orient Final Corners', 'Solved! 🏆',
        "Twist the last yellow corners in place to finish the cube.",
        "Put an unsolved corner at the front-right of the top layer and repeat R' D' R D until its yellow sticker faces up. Then turn ONLY the top layer to bring the next corner there. The rest looks scrambled in between - that is normal!",
        "R' D' R D (repeat)", simplify(m, toks));

      // final verification against the original input
      const all = this.stages.flatMap((s) => s.moves);
      if (!m.isSolved(m.applySequence(this.start, all))) throw new Error('3x3 guide verification failed');
      return this.stages;
    }
  }

  // ---------------------------------------------------------------------------
  // 2x2: optimal solution and 3-step guide
  // ---------------------------------------------------------------------------
  class Solver2 {
    constructor(faceletMap) {
      this.model = new PuzzleModel([2, 2, 2]);
      this.state = this.model.fromMap(faceletMap);
      this.start = this.state.slice();
      this.scheme = schemeFromCorner(this.model, this.state);
      this.tr = new Tracker(this.model, this.scheme);
      this.moves = sidesMoves(this.model, ['U', 'R', 'F']);
      this.dbl = [this.scheme.D, this.scheme.B, this.scheme.L];
      const L = (f) => this.scheme[f];
      this.cornerPieces = [['U', 'F', 'R'], ['U', 'F', 'L'], ['U', 'B', 'R'], ['U', 'B', 'L'], ['D', 'F', 'R'], ['D', 'F', 'L'], ['D', 'B', 'R']]
        .map((fs) => fs.map(L));
    }

    optimal() {
      const t0 = Date.now();
      const tuple = this.tr.tuple(this.state, this.cornerPieces);
      const goal = this.tr.goalTuple(this.cornerPieces);
      const sol = bidirectional(tuple, goal, this.moves, 7);
      if (!sol) throw new Error('2x2 search failed');
      const out = simplify(this.model, sol);
      if (!this.model.isSolved(this.model.applySequence(this.start, out))) throw new Error('2x2 verification failed');
      return { moves: out, timeMs: Date.now() - t0 };
    }

    guide() {
      const m = this.model, L = (f) => this.scheme[f];
      const stages = [];
      // Step 1: first layer (D) = the three D corners besides the fixed one
      const layer = [['D', 'F', 'R'], ['D', 'F', 'L'], ['D', 'B', 'R']].map((fs) => fs.map(L));
      let sol = bidirectional(this.tr.tuple(this.state, layer), this.tr.goalTuple(layer), this.moves, 7);
      if (!sol) throw new Error('2x2 layer search failed');
      sol = simplify(m, sol); this.state = m.applySequence(this.state, sol);
      stages.push(stageInfo('cube2_stage1', 'Step 1: Complete First Layer (White Face)', 'Layer 1',
        'Solve the 4 white corner pieces so white forms a flat face and the side colours match.',
        'Pick a white corner as reference and place the other white corners next to it, matching their side colours. The sexy move R U R\' U\' inserts a corner without breaking the others.',
        "R U R' U'", sol));
      // Step 2: orient the top layer
      const topOriented = (s) => ['UFR', 'UFL', 'UBR', 'UBL'].every((c) => {
        const slot = m._lookup.get(`${c.includes('R') ? 1 : 0},1,${c.includes('F') ? 1 : 0},U`);
        return s[slot] === L('U');
      });
      const layerOk = (s) => this.tr.tuple(s, layer).join(',') === this.tr.goalTuple(layer).join(',');
      let sol2 = algSearch(m, this.state, (s) => layerOk(s) && topOriented(s),
        ["R U R' U R U2 R'", "R U2 R' U' R U' R'"], { maxDepth: 3, post: [''] });
      if (!sol2) throw new Error('2x2 OLL search failed');
      sol2 = simplify(m, sol2); this.state = m.applySequence(this.state, sol2);
      stages.push(stageInfo('cube2_stage2', 'Step 2: Orient Top Layer (Yellow OLL)', 'Yellow Top',
        'Make the entire top face yellow.',
        'Look at the yellow stickers on top: Sune (one yellow corner), Anti-Sune, or Headlights. Repeat Sune or Anti-Sune until all four corners show yellow on top.',
        "Sune: R U R' U R U2 R'", sol2));
      // Step 3: permute both layers
      let sol3 = bidirectional(this.tr.tuple(this.state, this.cornerPieces), this.tr.goalTuple(this.cornerPieces), this.moves, 7);
      if (!sol3) throw new Error('2x2 PBL search failed');
      sol3 = simplify(m, sol3); this.state = m.applySequence(this.state, sol3);
      stages.push(stageInfo('cube2_stage3', 'Step 3: Permute Both Layers (PBL Solve)', 'Solved! 🏆',
        'Swap the corners to complete the entire 2x2.',
        'Finish by permuting the corners (adjacent swap, e.g. the T-Perm, or a diagonal swap). The sequence below is the shortest one for your position.',
        "T-Perm: R U R' U' R' F R2 U' R' U' R U R' F'", sol3));
      const all = stages.flatMap((s) => s.moves);
      if (!m.isSolved(m.applySequence(this.start, all))) throw new Error('2x2 guide verification failed');
      return stages;
    }
  }

  const api = { BeginnerSolver3, Solver2, Tracker, bidirectional, algSearch, schemeFromCentres, schemeFromCorner };
  if (isNode) module.exports = api;
  else root.BeginnerSolvers = api;
})(typeof window !== 'undefined' ? window : globalThis);
