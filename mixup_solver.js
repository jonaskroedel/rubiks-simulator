/**
 * Mixup cube solver (work in progress).
 *
 * The Mixup is a product of 26 independent particles: a piece moves depending only on its
 * own (position, rotation). Those states form a finite graph (about 1500 nodes) which is
 * tabulated once; puzzle states are then arrays of node ids and a move is a table lookup.
 * Every result is re-verified with the full MixupModel (the port of cube.js dynamics).
 */
(function (root) {
  const isNode = typeof require !== 'undefined' && typeof module !== 'undefined' && module.exports;
  const { MixupModel, RC } = isNode ? require('./mixup_model.js') : { MixupModel: root.MixupModel, RC: 1.0606601717798212 };

  const TOKENS = ['U', 'D', 'F', 'B', 'L', 'R', 'M', 'E', 'S']
    .flatMap((t) => ['', "'", '2'].map((m) => t + m))
    .concat(['M45', "M45'", 'E45', "E45'", 'S45', "S45'"]);
  const inverseToken = (t) => (t.endsWith('2') ? t : t.endsWith("'") ? t.slice(0, -1) : t + "'");
  const INV_INDEX = TOKENS.map((t) => TOKENS.indexOf(inverseToken(t)));
  const GRID = [-RC, 0, RC];

  let GRAPH = null;
  function buildGraph() {
    if (GRAPH) return GRAPH;
    const key = (pos, rot) => pos.map((c) => c.toFixed(3)).join(',') + '|' + rot.map((e) => e.toFixed(3)).join(',');
    const nodes = [];
    const index = new Map();
    const add = (pos, rot) => {
      const k = key(pos, rot);
      if (!index.has(k)) { index.set(k, nodes.length); nodes.push({ pos: pos.slice(), rot: rot.slice() }); }
      return index.get(k);
    };
    const start = new MixupModel().pieces.map((p) => add(p.pos, p.rot));
    const mvs = TOKENS.map((t) => MixupModel.parse(t));
    const trans = [];
    for (let i = 0; i < nodes.length; i++) {
      const row = new Int32Array(TOKENS.length);
      for (let m = 0; m < mvs.length; m++) {
        const r = MixupModel.stepPiece(nodes[i].pos, nodes[i].rot, mvs[m]);
        row[m] = r ? add(r.pos, r.rot) : i;
      }
      trans.push(row);
    }
    const n = nodes.length;
    const T = new Int32Array(n * TOKENS.length);
    trans.forEach((row, i) => T.set(row, i * TOKENS.length));
    // per node facts
    const gridSlot = new Int16Array(n).fill(-1);   // 0..26 grid index (x*9+y*3+z) when on the grid
    const aligned = new Uint8Array(n);             // rotation is a signed permutation matrix
    nodes.forEach((nd, i) => {
      const g = nd.pos.map((c) => GRID.findIndex((v) => Math.abs(c - v) < 1e-3));
      if (g.every((v) => v >= 0)) gridSlot[i] = g[0] * 9 + g[1] * 3 + g[2];
      aligned[i] = nd.rot.every((e) => Math.abs(e) < 1e-6 || Math.abs(Math.abs(e) - 1) < 1e-6) ? 1 : 0;
    });
    GRAPH = { nodes, T, n, start, gridSlot, aligned, moves: TOKENS.length };
    return GRAPH;
  }

  const slotType = (slot) => {
    const x = Math.floor(slot / 9), y = Math.floor(slot / 3) % 3, z = slot % 3;
    return (x !== 1) + (y !== 1) + (z !== 1);
  };
  const pieceType = (id) => slotType(buildGraph().gridSlot[buildGraph().start[id]]);

  /** state: Int32Array(26) of node ids */
  function stateFromModel(model) {
    const G = buildGraph();
    const key = (p) => p.pos.map((c) => c.toFixed(3)).join(',') + '|' + p.rot.map((e) => e.toFixed(3)).join(',');
    const index = new Map(G.nodes.map((nd, i) => [key(nd), i]));
    const st = new Int32Array(26);
    for (const p of model.pieces) {
      const id = index.get(key(p));
      if (id === undefined) throw new Error('Piece state outside the known Mixup state graph.');
      st[p.id] = id;
    }
    return st;
  }

  const applyMove = (st, m) => {
    const G = buildGraph();
    const out = new Int32Array(st.length);
    for (let i = 0; i < st.length; i++) out[i] = G.T[st[i] * G.moves + m];
    return out;
  };

  /** number of pieces that are NOT on a grid slot with an aligned rotation and the right piece type */
  function reductionViolations(st) {
    const G = buildGraph();
    let v = 0;
    for (let id = 0; id < 26; id++) {
      const nd = st[id];
      const slot = G.gridSlot[nd];
      if (slot < 0 || !G.aligned[nd] || slotType(slot) !== pieceType(id)) v++;
    }
    return v;
  }

  /** Beam search towards a cubic state with every piece in a slot of its own type. */
  function reduceToCubic(st, opts = {}) {
    const width = opts.width || 300, maxDepth = opts.maxDepth || 14;
    let layer = [{ st, path: [], v: reductionViolations(st) }];
    if (layer[0].v === 0) return { st, path: [] };
    const seen = new Set([st.join(',')]);
    for (let d = 0; d < maxDepth; d++) {
      const next = [];
      for (const node of layer) {
        const last = node.path.length ? node.path[node.path.length - 1] : -1;
        for (let m = 0; m < TOKENS.length; m++) {
          if (last >= 0 && INV_INDEX[last] === m) continue;
          const s2 = applyMove(node.st, m);
          const k = s2.join(',');
          if (seen.has(k)) continue;
          seen.add(k);
          const v = reductionViolations(s2);
          const path = node.path.concat(m);
          if (v === 0) return { st: s2, path };
          next.push({ st: s2, path, v });
        }
      }
      next.sort((a, b) => a.v - b.v || a.path.length - b.path.length);
      layer = next.slice(0, width);
      if (!layer.length) break;
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Reduction pipeline: untilt -> legalise edge twists -> order centres -> 3x3 (Kociemba)
  // ---------------------------------------------------------------------------
  const FACE_LETTERS = ['R', 'L', 'U', 'D', 'F', 'B'];
  const LN = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const slotCoord = (slot) => [Math.floor(slot / 9) - 1, (Math.floor(slot / 3) % 3) - 1, (slot % 3) - 1];
  const slotOf = (x, y, z) => (x + 1) * 9 + (y + 1) * 3 + (z + 1);
  const mvec = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  const tok = (name) => TOKENS.indexOf(name);
  const toks = (str) => str.trim().split(/\s+/).map(tok);
  const invWord = (w) => w.map((m) => INV_INDEX[m]).reverse();
  let KEYS = null;
  const pieceKeys = (id) => (KEYS || (KEYS = new MixupModel().pieces.map((p) => p.keys)))[id];

  /** which cube face each sticker of a piece on a grid node looks at (null = not outward/aligned) */
  function stickerFaces(id, node) {
    const G = buildGraph(); const keys = pieceKeys(id);
    const slot = G.gridSlot[node]; if (slot < 0) return null;
    const sc = slotCoord(slot); const rot = G.nodes[node].rot; const stickers = [];
    for (let f = 0; f < 6; f++) {
      if (!keys[f]) continue;
      const nv = mvec(rot, LN[f]);
      const ax = nv.findIndex((v) => Math.abs(Math.abs(v) - 1) < 1e-6);
      const ok = ax >= 0 && sc[ax] !== 0 && Math.sign(nv[ax]) === sc[ax];
      stickers.push({ color: keys[f], face: ok ? FACE_LETTERS[ax * 2 + (nv[ax] > 0 ? 0 : 1)] : null });
    }
    return { slot, stickers };
  }
  const isLegal = (id, node) => { const r = stickerFaces(id, node); return !!r && r.stickers.every((s) => s.face); };

  const FACE_MOVES = ['U', 'D', 'F', 'B', 'L', 'R'].flatMap((f) => ['', "'", '2'].map((m) => tok(f + m)));
  const ALL90 = FACE_MOVES.concat(['M', "M'", 'M2', 'E', "E'", 'E2', 'S', "S'", 'S2'].map(tok));
  const EDGE_TWIST = toks("M45' U M E M' U' M E' M45'");
  const CORNER_SWAP = toks("E45' M' E45' M E45' M' E45' M E45 E45 E45 U' M' U M' U M' U' M' U' M' U2 M' U' M' R U R' F' R U R' U' R' F R2 U' R' U'");
  const UF_SLOT = slotOf(0, 1, 1);

  const slotAfter = (slot, m) => {
    const G = buildGraph();
    const start = G.start.find((n) => G.gridSlot[n] === slot);
    return G.gridSlot[G.T[start * G.moves + m]];
  };
  const setupCache = new Map();
  function setupFor(from, to) {
    const key = from + '>' + to; if (setupCache.has(key)) return setupCache.get(key);
    let res = from === to ? [] : null; let layer = [{ slot: from, w: [] }]; const seen = new Set([from]);
    for (let d = 0; d < 4 && res === null; d++) {
      const next = [];
      for (const { slot, w } of layer) {
        for (const m of FACE_MOVES) {
          const s2 = slotAfter(slot, m); if (seen.has(s2)) continue; seen.add(s2);
          const w2 = w.concat(m); if (s2 === to) { res = w2; break; } next.push({ slot: s2, w: w2 });
        }
        if (res !== null) break;
      }
      layer = next;
    }
    setupCache.set(key, res); return res;
  }
  const runWord = (st, w) => { let s = st; for (const m of w) s = applyMove(s, m); return s; };
  function conj(st, macro, slot) {
    const setup = setupFor(slot, UF_SLOT); if (!setup) return null;
    const w = setup.concat(macro, invWord(setup));
    return { st: runWord(st, w), w };
  }

  // 1) every piece onto a grid slot of its own kind (rotation arbitrary), IDA*
  let DIST = null;
  function distTables() {
    if (DIST) return DIST;
    const G = buildGraph(); const M = G.moves, n = G.n;
    const revs = Array.from({ length: n }, () => []);
    for (let i = 0; i < n; i++) for (let m = 0; m < M; m++) { const j = G.T[i * M + m]; if (j !== i) revs[j].push(i); }
    DIST = [null];
    for (const t of [1, 2, 3]) {
      const d = new Int16Array(n).fill(-1); const q = [];
      for (let i = 0; i < n; i++) if (G.gridSlot[i] >= 0 && slotType(G.gridSlot[i]) === t) { d[i] = 0; q.push(i); }
      for (let qi = 0; qi < q.length; qi++) { const i = q[qi]; for (const p of revs[i]) if (d[p] < 0) { d[p] = d[i] + 1; q.push(p); } }
      DIST.push(d);
    }
    return DIST;
  }
  const axisOfTok = (t) => ('LRM'.includes(t[0]) ? 0 : 'UDE'.includes(t[0]) ? 1 : 2);
  // centre arrangements reachable with plain 90 degree moves (the "rotation group" of the centres)
  let CENTRE_OK = null;
  const centreIds = () => [...Array(26).keys()].filter((i) => pieceType(i) === 1);
  function centreGroup() {
    if (CENTRE_OK) return CENTRE_OK;
    const G = buildGraph(); const ids = centreIds();
    let layer = [ids.map((i) => G.start[i])]; const seen = new Set([layer[0].join(',')]);
    while (layer.length) {
      const next = [];
      for (const t of layer) for (const m of ALL90) {
        const t2 = t.map((nd) => G.T[nd * G.moves + m]); const k = t2.join(',');
        if (!seen.has(k)) { seen.add(k); next.push(t2); }
      }
      layer = next;
    }
    CENTRE_OK = seen; return seen;
  }
  const centresOk = (st) => { const G = buildGraph(); return centreGroup().has(centreIds().map((i) => st[i]).join(',')); };

  function untilt(st, opts = {}) {
    const D = distTables(); const M = TOKENS.length; const budget = opts.budget || 2e7, maxD = opts.maxDepth || 14;
    const extra = opts.goal || null;
    const types = Array.from({ length: 26 }, (_, i) => pieceType(i));
    const h = (s) => { let m = 0; for (let i = 0; i < 26; i++) { const d = D[types[i]][s[i]]; if (d < 0) return 99; if (d > m) m = d; } return m; };
    const allowed = (last, m) => {
      if (last < 0) return true;
      if (INV_INDEX[last] === m) return false;
      if (axisOfTok(TOKENS[last]) === axisOfTok(TOKENS[m])) return TOKENS[m][0] > TOKENS[last][0];
      return true;
    };
    let nodes = 0; const path = [];
    const rec = (s, g, bound, last) => {
      if (++nodes > budget) return 'b';
      const hh = h(s); if (g + hh > bound) return false; if (hh === 0 && (!extra || extra(s))) return true;
      if (g >= bound) return false;
      for (let m = 0; m < M; m++) {
        if (!allowed(last, m)) continue;
        path.push(m); const r = rec(applyMove(s, m), g + 1, bound, m); if (r) return r; path.pop();
      }
      return false;
    };
    for (let b = extra ? 0 : h(st); b <= maxD; b++) { const r = rec(st, 0, b, -1); if (r === true) return path.slice(); if (r === 'b') return null; }
    return null;
  }

  /** fallback for tangled positions: wide beam search on the summed per-piece distance */
  function untiltBeam(st, opts = {}) {
    const D = distTables(); const M = TOKENS.length; const width = opts.width || 20000, maxD = opts.beamDepth || 24;
    const extra = opts.goal || null;
    const types = Array.from({ length: 26 }, (_, i) => pieceType(i));
    const score = (s) => { let t = 0, mx = 0; for (let i = 0; i < 26; i++) { const d = D[types[i]][s[i]]; if (d < 0) return 1e9; t += d; if (d > mx) mx = d; } return t * 4 + mx * 3; };
    const done = (s) => { for (let i = 0; i < 26; i++) if (D[types[i]][s[i]] !== 0) return false; return !extra || extra(s); };
    if (done(st)) return [];
    let layer = [{ s: st, w: [], sc: score(st) }]; const seen = new Set([st.join(',')]);
    for (let d = 0; d < maxD; d++) {
      const next = [];
      for (const n of layer) {
        const last = n.w.length ? n.w[n.w.length - 1] : -1;
        for (let m = 0; m < M; m++) {
          if (last >= 0 && INV_INDEX[last] === m) continue;
          const s2 = applyMove(n.s, m); const k = s2.join(',');
          if (seen.has(k)) continue; seen.add(k);
          const w2 = n.w.concat(m);
          if (done(s2)) return w2;
          next.push({ s: s2, w: w2, sc: score(s2) });
        }
      }
      next.sort((a, b) => a.sc - b.sc);
      layer = next.slice(0, width); if (!layer.length) break;
    }
    return null;
  }

  // 2) edges: stickers outward via the 90 degree edge twist, conjugated to the slot
  function legaliseEdges(st) {
    const G = buildGraph(); const word = [];
    for (let pass = 0; pass < 3; pass++) {
      let clean = true;
      for (let id = 0; id < 26; id++) {
        if (pieceType(id) !== 2) continue;
        for (let k = 0; k < 4 && !isLegal(id, st[id]); k++) {
          clean = false;
          const r = conj(st, EDGE_TWIST, G.gridSlot[st[id]]); if (!r) return null;
          st = r.st; word.push(...r.w);
        }
        if (!isLegal(id, st[id])) return null;
      }
      if (clean) return { st, word };
    }
    return null;
  }

  // 3) centres to their own slot with the sticker outward (BFS over 90 degree moves)
  // Centre/edge role swaps found by search: a centre goes to an edge slot through a 45 degree turn and
  // an edge takes its place. Position-only dynamics: they keep every piece typed from ANY typed state.
  const SWAP_MACROS = (() => {
    const out = [];
    const spec = { M: ['U2', 'D2', 'F2', 'B2'], E: ['R2', 'L2', 'F2', 'B2'], S: ['U2', 'D2', 'L2', 'R2'] };
    for (const s of Object.keys(spec)) for (const f of spec[s]) for (const dir of ['', "'"]) {
      out.push(toks(`${s}45${dir} ${f} ${s}45${dir}`));
    }
    return out;
  })();

  function orderCentres(st) {
    const G = buildGraph(); const ids = centreIds();
    const home = ids.map((i) => G.gridSlot[G.start[i]]);
    const goal = (t) => t.every((node, k) => G.gridSlot[node] === home[k] && isLegal(ids[k], node));
    // a centre's future depends only on (position, sticker direction): collapse the rotation about the normal
    const faceOf = ids.map((i) => pieceKeys(i).findIndex((k) => k));
    const nodeKey = (k, node) => {
      const nd = G.nodes[node]; const n = mvec(nd.rot, LN[faceOf[k]]);
      return node >= 0 ? nd.pos.map((c) => c.toFixed(2)).join(',') + '|' + n.map((c) => c.toFixed(2)).join(',') : '';
    };
    const keyOf = (t) => t.map((nd, k) => nodeKey(k, nd)).join(';');
    const MOVES = ALL90.map((m) => [m]).concat(SWAP_MACROS);
    let layer = [{ t: ids.map((i) => st[i]), w: [] }];
    if (goal(layer[0].t)) return { st, word: [] };
    const seen = new Set([keyOf(layer[0].t)]);
    const step = (t, w) => t.map((nd) => { for (const m of w) nd = G.T[nd * G.moves + m]; return nd; });
    for (let d = 0; d < 8; d++) {
      const next = [];
      for (const { t, w } of layer) {
        for (const mv of MOVES) {
          const t2 = step(t, mv); const k = keyOf(t2);
          if (seen.has(k)) continue; seen.add(k);
          const w2 = w.concat(mv);
          if (goal(t2)) return { st: runWord(st, w2), word: w2 };
          next.push({ t: t2, w: w2 });
        }
      }
      layer = next; if (seen.size > 6e6) return null;
    }
    return null;
  }

  /** standard 3x3 facelet map of a typed, legal state */
  function faceletsOf(st) {
    const map = { U: Array(9).fill(null), D: Array(9).fill(null), F: Array(9).fill(null), B: Array(9).fill(null), L: Array(9).fill(null), R: Array(9).fill(null) };
    for (let id = 0; id < 26; id++) {
      const r = stickerFaces(id, st[id]); if (!r) throw new Error('piece off the grid');
      const [gx, gy, gz] = slotCoord(r.slot).map((c) => c + 1);
      for (const s of r.stickers) {
        if (!s.face) throw new Error('piece not legal');
        const f = s.face; let idx;
        if (f === 'U') idx = gz * 3 + gx; else if (f === 'D') idx = (2 - gz) * 3 + gx;
        else if (f === 'F') idx = (2 - gy) * 3 + gx; else if (f === 'B') idx = (2 - gy) * 3 + (2 - gx);
        else if (f === 'R') idx = (2 - gy) * 3 + (2 - gz); else idx = (2 - gy) * 3 + gz;
        map[f][idx] = s.color;
      }
    }
    return map;
  }

  /** untilt + legalise + centres; returns the staged words */
  function normalise(st, opts) {
    const out = [];
    let w0 = untilt(st, Object.assign({ budget: 6e6, maxDepth: 16 }, opts));
    // hard positions: retry behind a short random prefix (different pieces get tilted first)
    let seed = 12345;
    const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let attempt = 0; attempt < 40 && w0 === null; attempt++) {
      const pre = Array.from({ length: 1 + (attempt % 3) }, () => rnd(TOKENS.length));
      const s2 = runWord(st, pre);
      const w = untilt(s2, Object.assign({ budget: 4e6, maxDepth: 14 }, opts));
      if (w !== null) w0 = pre.concat(w);
    }
    if (w0 === null) throw new Error('Mixup: could not bring the pieces back onto the 3x3 grid.');
    st = runWord(st, w0);
    out.push({ id: 'mixup_shape', title: 'Restore the cube shape (every piece in a slot of its own kind)', word: w0 });
    // centres first (role swaps may twist edges), then edges; re-check once the edges are done
    for (let pass = 0; pass < 3; pass++) {
      const c = orderCentres(st); if (!c) throw new Error('Mixup: could not order the centre pieces.');
      st = c.st; out.push({ id: 'mixup_centres', title: 'Put the centres into the standard 3×3 frame (centre/edge role swap)', word: c.word });
      const e = legaliseEdges(st); if (!e) throw new Error('Mixup: an edge piece could not be turned into a legal orientation.');
      st = e.st; out.push({ id: 'mixup_edges', title: 'Straighten twisted edge pieces (90° edge rotation)', word: e.word });
      if (!c.word.length || !e.word.length) break;
    }
    return { st, out };
  }

  function fullSolve(model, opts = {}) {
    const t0 = Date.now();
    const K = isNode ? require('./kociemba.js') : root.KociembaSolver;
    let { st, out } = normalise(stateFromModel(model), opts);
    const stages = out.slice(); const parity = [];
    let finalWord = null;
    for (let attempt = 0; attempt < 4 && finalWord === null; attempt++) {
      try {
        const cube = K.cubeFromFaces(faceletsOf(st));
        const sol = K.formatAlgorithm(K.solve(cube, { effort: 'fast' })).trim();
        finalWord = sol ? sol.split(/\s+/).map(tok) : [];
      } catch (err) {
        const name = (err && (err.name || (err.constructor && err.constructor.name))) || '';
        let fixWord = null;
        if (/EdgeFlip/.test(name)) {
          const id = [...Array(26).keys()].find((i) => pieceType(i) === 2);
          const slot = buildGraph().gridSlot[st[id]];
          const r1 = conj(st, EDGE_TWIST, slot);
          if (r1) fixWord = r1.w;
        } else if (/Parity/.test(name)) fixWord = CORNER_SWAP;
        if (!fixWord) throw err;
        st = runWord(st, fixWord); parity.push(...fixWord);
        const n2 = normalise(st, opts); st = n2.st;
        for (const s of n2.out) parity.push(...s.word);
      }
    }
    if (finalWord === null) throw new Error('Mixup: the reduced 3x3 could not be solved.');
    if (parity.length) stages.push({ id: 'mixup_parity', title: 'Fix parity (edge flip / corner swap)', word: parity });
    stages.push({ id: 'mixup_3x3', title: 'Solve like a normal 3×3', word: finalWord });
    const result = stages.filter((s) => s.word.length).map((s) => ({ id: s.id, title: s.title, moves: s.word.map((m) => TOKENS[m]) }));
    const moves = result.flatMap((s) => s.moves);
    const check = model.clone(); moves.forEach((m) => check.move(m));
    if (!check.isSolved()) throw new Error('Mixup solution failed verification.');
    return { stages: result, moves, timeMs: Date.now() - t0 };
  }

  const api = { centresOk, distTables, fullSolve, untilt, normalise, legaliseEdges, orderCentres, stickerFaces, runWord, TOKENS, buildGraph, stateFromModel, applyMove, reductionViolations, reduceToCubic, pieceType };
  if (isNode) module.exports = api;
  else root.MixupSolver = api;
})(typeof window !== 'undefined' ? window : globalThis);
