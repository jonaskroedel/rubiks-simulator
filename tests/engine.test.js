const { PuzzleModel } = require('../puzzle_engine.js');
const { VirtualCube } = require('../solver.js');
const m = new PuzzleModel([3,3,3]);
const faces = ['U','D','F','B','L','R'];
let bad = 0;
for (let t = 0; t < 300; t++) {
  const seq = [];
  for (let i = 0; i < 15; i++) seq.push(faces[Math.random()*6|0] + ["", "'", "2"][Math.random()*3|0]);
  const v = new VirtualCube(); v.exec(seq.join(' '));
  const s = m.applySequence(m.solvedState(), seq);
  const exp = m.fromMap(v.faces);
  if (JSON.stringify(s) !== JSON.stringify(exp)) { bad++; if (bad < 3) console.log('MISMATCH', seq.join(' ')); }
}
console.log('3x3 engine vs VirtualCube mismatches:', bad);
require('assert').strictEqual(bad, 0, '3x3 engine disagrees with VirtualCube');
// each move has order 4 / inverse works on 4x4 and cuboid
for (const d of [[2,2,2],[4,4,4],[3,4,3],[3,5,3],[2,3,2]]) {
  const mm = new PuzzleModel(d); let ok = true;
  for (const mv of mm.allMoves()) {
    let s = mm.solvedState();
    for (let k = 0; k < (mv.amount===2?2:4); k++) s = mm.applyPerm(s, mv.perm);
    if (!mm.isSolved(s) || s.some((v,i)=>v!==mm.solvedState()[i])) ok = false;
    // token round-trip
    const t = mm.tokenFor(mv.axis, mv.layer, mv.amount);
    const a = mm.applyToken(mm.solvedState(), t), b = mm.applyPerm(mm.solvedState(), mv.perm);
    if (JSON.stringify(a)!==JSON.stringify(b)) { ok=false; console.log('token mismatch', d, t); }
  }
  console.log(d.join('x'), 'moves ok:', ok, 'stickers', mm.n);
  require('assert').ok(ok, d.join('x') + ' move check failed');
}
