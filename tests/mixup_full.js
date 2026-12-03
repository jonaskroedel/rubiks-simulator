// Full Mixup solve test: random scrambles (incl. 45-degree slices), real reduction solver.
const { MixupModel } = require('../mixup_model.js');
const S = require('../mixup_solver.js');
const N = +process.argv[2] || 10, LEN = +process.argv[3] || 15;
let ok = 0, fail = 0, tot = 0;
for (let t = 0; t < N; t++) {
  const m = new MixupModel(); let done = 0, guard = 0;
  while (done < LEN && guard++ < 500) {
    const tk = S.TOKENS[Math.random() * S.TOKENS.length | 0];
    try { m.move(tk); done++; } catch (e) { /* blocked */ }
  }
  const t0 = Date.now();
  try {
    const r = S.fullSolve(m);
    ok++; tot += r.moves.length;
    console.log('ok', r.moves.length, 'moves', r.stages.map((s) => s.id + ':' + s.moves.length).join(' '), (Date.now() - t0) + 'ms');
  } catch (e) { fail++; console.log('FAIL', e.message, (Date.now() - t0) + 'ms'); }
}
console.log({ ok, fail, avg: tot / Math.max(ok, 1) });
