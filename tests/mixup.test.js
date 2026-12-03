// Mixup solver: random scrambles (45-degree slices included) -> real reduction solve, verified in the Mixup model,
// plus the app-level entry points (OptimalSolver / GuideBuilder fed with live piece states).
const assert = require('assert');
const { MixupModel } = require('../mixup_model.js');
const S = require('../mixup_solver.js');
const { OptimalSolver, GuideBuilder } = require('../solver.js');

function quatFromMatrix(m) {
  const t = m[0] + m[4] + m[8]; let x, y, z, w;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (m[7] - m[5]) / s; y = (m[2] - m[6]) / s; z = (m[3] - m[1]) / s; }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; w = (m[7] - m[5]) / s; x = s / 4; y = (m[1] + m[3]) / s; z = (m[2] + m[6]) / s; }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; w = (m[2] - m[6]) / s; x = (m[1] + m[3]) / s; y = s / 4; z = (m[5] + m[7]) / s; }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; w = (m[3] - m[1]) / s; x = (m[2] + m[6]) / s; y = (m[5] + m[7]) / s; z = s / 4; }
  return [x, y, z, w];
}
const piecesOf = (model) => model.pieces.map((p) => ({ pos: p.pos.map((c) => c + 1e-5), quat: quatFromMatrix(p.rot) }));
const scramble = (len) => {
  const m = new MixupModel(); let n = 0;
  while (n < len) { try { m.move(S.TOKENS[Math.random() * S.TOKENS.length | 0]); n++; } catch (e) { /* blocked */ } }
  return m;
};
const dummyMap = { U: [], D: [], F: [], B: [], L: [], R: [] };

let count = 0;
for (let i = 0; i < 12; i++) {
  const m = scramble(10 + (i % 4) * 10);
  const r = S.fullSolve(m);
  const c = m.clone(); r.moves.forEach((t) => c.move(t));
  assert.ok(c.isSolved(), 'fullSolve must solve the model');
  count++;
}
// app-level path from quaternion/position pieces
for (let i = 0; i < 4; i++) {
  const m = scramble(25);
  const res = OptimalSolver.solve('mixup', dummyMap, 3, 'full', [], { pieces: piecesOf(m) });
  assert.ok(!res.error, res.error);
  const c = m.clone(); res.moves.forEach((t) => c.move(t));
  assert.ok(c.isSolved(), 'OptimalSolver result must solve');
  const g = GuideBuilder.build('mixup', dummyMap, [], 0, { pieces: piecesOf(m) });
  assert.ok(!g.error, g.error);
  const c2 = m.clone(); g.stages.forEach((s) => s.moves.forEach((t) => c2.move(t)));
  assert.ok(c2.isSolved(), 'GuideBuilder stages must solve');
}
// solved cube
assert.deepStrictEqual(OptimalSolver.solve('mixup', dummyMap, 3, 'full', [], { pieces: piecesOf(new MixupModel()) }).moves, []);
// the user's algorithms act as described on a solved cube (edge twist keeps the cube cubic-typed)
const twist = new MixupModel().applySequence("M45' U M E M' U' M E' M45'");
assert.ok(twist.pieces.every((p) => p.pos.every((v) => Number.isFinite(v))));
console.log('mixup.test.js OK (' + count + ' model solves + app path)');
