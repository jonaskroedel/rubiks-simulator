/**
 * Macro (commutator) library + greedy stage runner for arbitrary cube/cuboid models.
 *
 * Library: all conjugated commutators  S [A,B] S'  with |S| <= 2 whose support is small
 * (i.e. 3-cycle-like macros). They are indexed by (sourceSlot -> targetSlot) pairs so a
 * stage can ask: "which short macro moves the sticker in slot s into slot t without
 * disturbing the stickers I already solved?"
 */
(function (root) {
  const inverseToken = (t) => (t.endsWith("'") ? t.slice(0, -1) : t.endsWith('2') ? t : t + "'");

  class MacroLibrary {
    constructor(model, opts = {}) {
      this.model = model;
      this.n = model.n;
      this.maxSupport = opts.maxSupport || 20;
      this.setupDepth = opts.setupDepth || 2;
      this.build();
    }

    static get(model, opts = {}) {
      MacroLibrary._cache = MacroLibrary._cache || new Map();
      const key = `${model.dims.x}x${model.dims.y}x${model.dims.z}:${opts.maxSupport || 20}:${opts.setupDepth || 2}`;
      if (!MacroLibrary._cache.has(key)) MacroLibrary._cache.set(key, new MacroLibrary(model, opts));
      return MacroLibrary._cache.get(key);
    }

    build() {
      const n = this.n;
      const inv = (a) => { const r = new Int16Array(n); for (let i = 0; i < n; i++) r[a[i]] = i; return r; };
      const comp = (a, b) => { const r = new Int16Array(n); for (let i = 0; i < n; i++) r[i] = b[a[i]]; return r; };
      const mv = this.model.allMoves().map((x) => {
        const p = Int16Array.from(x.perm);
        return { perm: p, inv: inv(p), tok: x.token, itok: inverseToken(x.token), axis: x.axis, layer: x.layer };
      });
      this.moves = mv;

      // base commutators [A,B]
      const comms = [];
      for (const a of mv) for (const b of mv) {
        if (a.axis === b.axis) continue;
        const p = comp(comp(comp(a.perm, b.perm), a.inv), b.inv);
        const sup = [];
        for (let i = 0; i < n; i++) if (p[i] !== i) sup.push(i);
        if (sup.length && sup.length <= this.maxSupport) comms.push({ p, sup, toks: [a.tok, b.tok, a.itok, b.itok] });
      }
      this.comms = comms;

      // setups (identity, 1 move, 2 moves)
      const idp = new Int16Array(n).map((_, i) => i);
      const setups = [{ perm: idp, inv: idp, toks: [] }];
      for (const a of mv) setups.push({ perm: a.perm, inv: a.inv, toks: [a.tok] });
      for (const a of mv) for (const b of mv) {
        if (a.axis === b.axis && a.layer === b.layer) continue;
        setups.push({ perm: comp(a.perm, b.perm), inv: comp(b.inv, a.inv), toks: [a.tok, b.tok] });
      }
      if (this.setupDepth >= 3) {
        const d2 = setups.filter((x) => x.toks.length === 2);
        for (const s2 of d2) for (const c of mv) {
          const last = this.moves.find((q) => q.tok === s2.toks[1]);
          if (last.axis === c.axis && last.layer === c.layer) continue;
          setups.push({ perm: comp(s2.perm, c.perm), inv: comp(c.inv, s2.inv), toks: [...s2.toks, c.tok] });
        }
      }
      this.setups = setups;

      // conjugated commutators, deduplicated by effect
      const seen = new Map();
      const entries = [];
      for (let si = 0; si < setups.length; si++) {
        const s = setups[si];
        for (let ci = 0; ci < comms.length; ci++) {
          const c = comms[ci];
          const pairs = new Array(c.sup.length * 2);
          for (let k = 0; k < c.sup.length; k++) {
            const i = s.inv[c.sup[k]];
            pairs[2 * k] = i;
            pairs[2 * k + 1] = s.inv[c.p[s.perm[i]]];
          }
          const len = 2 * s.toks.length + 4;
          const key = pairs.join(',');
          const idx = seen.get(key);
          if (idx === undefined) {
            seen.set(key, entries.length);
            entries.push({ pairs: Int16Array.from(pairs), len, si, ci });
          } else if (entries[idx].len > len) {
            entries[idx].len = len; entries[idx].si = si; entries[idx].ci = ci;
          }
        }
      }
      this.entries = entries;

      // CSR index  (i*n + j) -> entry ids
      const counts = new Int32Array(n * n + 1);
      for (const e of entries) for (let k = 0; k < e.pairs.length; k += 2) counts[e.pairs[k] * n + e.pairs[k + 1] + 1]++;
      for (let i = 0; i < n * n; i++) counts[i + 1] += counts[i];
      const fill = counts.slice();
      const ids = new Int32Array(counts[n * n]);
      entries.forEach((e, id) => {
        for (let k = 0; k < e.pairs.length; k += 2) ids[fill[e.pairs[k] * n + e.pairs[k + 1]]++] = id;
      });
      this.indexStart = counts;
      this.indexIds = ids;
    }

    /** Build conjugated variants (|S|<=2) of whole algorithms, for use as stuck-state fallbacks. */
    makeExtras(algs) {
      const n = this.n;
      const out = [];
      const ident = Array.from({ length: n }, (_, i) => i);
      for (const alg of algs) {
        const toks = alg.trim().split(/\s+/);
        const r = this.model.applySequence(ident, toks); // r[j] = source slot now at j
        for (const s of this.setups) {
          const pairs = [];
          // slot i -> S -> alg -> S^-1
          const seen = new Set();
          for (let i0 = 0; i0 < n; i0++) {
            const a = s.perm[i0];
            let b = -1;
            for (let j = 0; j < n; j++) if (r[j] === a) { b = j; break; }
            const f = s.inv[b];
            if (f !== i0) { pairs.push(i0, f); }
          }
          if (!pairs.length) continue;
          const tok = [...s.toks, ...toks];
          for (let k = s.toks.length - 1; k >= 0; k--) tok.push(inverseToken(s.toks[k]));
          out.push({ pairs: Int16Array.from(pairs), len: tok.length, tok });
        }
      }
      return out;
    }

    /**
     * Stuck-state search: conjugate small commutators by setups of depth 3.
     * evaluate({pairs}) -> d | null.  Returns {entry, d} with the best d > 0 or null.
     */
    deepSearch(evaluate) {
      const n = this.n;
      const comp = (a, b) => { const r = new Int16Array(n); for (let i = 0; i < n; i++) r[i] = b[a[i]]; return r; };
      const small = this.comms.filter((c) => c.sup.length <= 12);
      let best = null, bd = 0, bl = 1e9;
      const depth2 = this.setups.filter((x) => x.toks.length === 2);
      for (const s2 of depth2) {
        for (const mvv of this.moves) {
          const perm = comp(s2.perm, mvv.perm);
          const inv = comp(mvv.inv, s2.inv);
          for (let ci = 0; ci < small.length; ci++) {
            const c = small[ci];
            const pairs = new Int16Array(c.sup.length * 2);
            for (let k = 0; k < c.sup.length; k++) {
              const i = inv[c.sup[k]];
              pairs[2 * k] = i;
              pairs[2 * k + 1] = inv[c.p[perm[i]]];
            }
            const d = evaluate({ pairs });
            if (d === null) continue;
            const len = 2 * (s2.toks.length + 1) + 4;
            if (d > bd || (d === bd && d > 0 && len < bl)) {
              bd = d; bl = len;
              const tok = [...s2.toks, mvv.tok, ...c.toks, inverseToken(mvv.tok)];
              for (let q = s2.toks.length - 1; q >= 0; q--) tok.push(inverseToken(s2.toks[q]));
              best = { pairs, len, tok };
            }
          }
        }
      }
      return best ? { entry: best, d: bd } : null;
    }

    bucket(i, j) {
      const k = i * this.n + j;
      return [this.indexStart[k], this.indexStart[k + 1]];
    }

    tokens(entry) {
      if (entry.tok) return entry.tok;
      const s = this.setups[entry.si];
      const c = this.comms[entry.ci];
      const out = [...s.toks, ...c.toks];
      for (let k = s.toks.length - 1; k >= 0; k--) out.push(inverseToken(s.toks[k]));
      return out;
    }

    apply(state, entry) {
      const out = state.slice();
      const P = entry.pairs;
      for (let k = 0; k < P.length; k += 2) out[P[k + 1]] = state[P[k]];
      return out;
    }

    /**
     * Greedy stage runner.
     * spec.target : array of required label per slot (null = slot not in stage)   [absolute mode]
     * spec.partner: Int16Array slot -> partner slot (-1 none); a slot is solved when its colour
     *               equals its partner's colour                                     [pairing mode]
     * spec.prot   : Uint8Array of slots whose colour must never change
     * opts: maxSteps, extras (whole-algorithm fallbacks), deep (depth-3 setup search)
     */
    runStage(state, spec, opts = {}) {
      const n = this.n;
      const { target, partner, prot } = spec;
      const maxSteps = opts.maxSteps || 120;
      let st = state.slice();
      const tokens = [];
      const slots = [];
      for (let i = 0; i < n; i++) if (partner ? partner[i] >= 0 : target[i] != null) slots.push(i);
      const total = slots.length;
      const rnd = opts.random || Math.random;
      const tmp = new Array(n), stamp = new Int32Array(n), seen = new Int32Array(n);
      let sid = 0;

      const solvedSlot = partner
        ? (j) => st[j] === st[partner[j]]
        : (j) => st[j] === target[j];
      const score = () => { let c = 0; for (const j of slots) if (solvedSlot(j)) c++; return c; };
      const want = partner ? (t) => st[partner[t]] : (t) => target[t];

      const evaluate = (e) => {
        const P = e.pairs;
        for (let k = 0; k < P.length; k += 2) {
          const i = P[k], j = P[k + 1];
          if (prot[j] && st[i] !== st[j]) return null;
        }
        if (!partner) {
          let d = 0;
          for (let k = 0; k < P.length; k += 2) {
            const i = P[k], j = P[k + 1];
            if (target[j] != null && target[j] === st[i]) d++;
            if (target[i] != null && target[i] === st[i]) d--;
          }
          return d;
        }
        // pairing mode: compare matched pairs before/after over all affected slots
        sid++;
        for (let k = 0; k < P.length; k += 2) { tmp[P[k + 1]] = st[P[k]]; stamp[P[k + 1]] = sid; }
        const col = (x) => (stamp[x] === sid ? tmp[x] : st[x]);
        let before = 0, after = 0;
        const visit = (x) => {
          if (partner[x] < 0 || seen[x] === sid) return;
          seen[x] = sid;
          if (st[x] === st[partner[x]]) before++;
          if (col(x) === col(partner[x])) after++;
        };
        for (let k = 0; k < P.length; k += 2) { visit(P[k + 1]); visit(P[k]); if (partner[P[k]] >= 0) visit(partner[P[k]]); if (partner[P[k + 1]] >= 0) visit(partner[P[k + 1]]); }
        return after - before;
      };

      let stall = 0, cur = score();
      let steps = 0;
      while (cur < total && steps < maxSteps) {
        const unsolved = slots.filter((j) => !solvedSlot(j));
        let best = null, bd = 0, bl = 1e9;
        const fallback = [];
        for (const t of unsolved) {
          const w = want(t);
          for (let s = 0; s < n; s++) {
            if (s === t || st[s] !== w) continue;
            if (partner ? (partner[s] >= 0 && solvedSlot(s)) : solvedSlot(s)) continue; // never rip out solved stickers
            const [a, b] = this.bucket(s, t);
            for (let q = a; q < b; q++) {
              const e = this.entries[this.indexIds[q]];
              const d = evaluate(e);
              if (d === null) continue;
              if (d > bd || (d === bd && d > 0 && e.len < bl)) { bd = d; best = e; bl = e.len; }
              else if (d <= 0 && d >= -1 && fallback.length < 400) fallback.push([e, d]);
            }
          }
        }
        if (!best && opts.extras) {
          let xb = null, xd = 0, xl = 1e9;
          for (const e of opts.extras) {
            const d = evaluate(e);
            if (d === null) continue;
            if (d > xd || (d === xd && d > 0 && e.len < xl)) { xd = d; xb = e; xl = e.len; }
          }
          if (xb) { best = xb; bd = xd; }
        }
        if (!best && opts.deep) {
          const r = this.deepSearch(evaluate);
          if (r) { best = r.entry; bd = r.d; }
        }
        if (!best) {
          if (!fallback.length || ++stall > 40) break;
          const pick = fallback[Math.floor(rnd() * fallback.length)];
          best = pick[0]; bd = pick[1];
        }
        st = this.apply(st, best);
        tokens.push(...this.tokens(best));
        cur += bd;
        steps++;
      }
      cur = score();
      return { state: st, tokens, ok: cur >= total, score: cur, total, steps };
    }
  }

  const api = { MacroLibrary, inverseToken };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.MacroLibrary = MacroLibrary; }
})(typeof window !== 'undefined' ? window : globalThis);
