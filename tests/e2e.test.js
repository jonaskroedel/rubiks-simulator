// End-to-end: OptimalSolver + GuideBuilder for every puzzle type, verified by simulation.
const { PuzzleModel } = require('../puzzle_engine.js');
const S = require('../solver.js');
global.performance = global.performance || require('perf_hooks').performance;
const cases = [['cube2',[2,2,2]],['cube3',[3,3,3]],['mirror',[3,3,3]],['fisher',[3,3,3]],['cube4',[4,4,4]],['cube3x3x4',[3,4,3]],['cube2x3x2',[2,3,2]]];
let bad = 0;
for (const [type, dims] of cases) {
  const m = new PuzzleModel(dims); const mv = m.allMoves();
  const scr = []; for (let i = 0; i < 25; i++) scr.push(mv[Math.random()*mv.length|0].token);
  const map = m.toMap(m.applySequence(m.solvedState(), scr));
  const r = S.OptimalSolver.solve(type, map, Math.max(...dims), 'fast', []);
  const g = S.GuideBuilder.build(type, map, [], 0);
  const okR = !r.error && m.isSolved(m.applySequence(m.fromMap(map), r.moves));
  const okG = !g.error && m.isSolved(m.applySequence(m.fromMap(map), g.stages.flatMap(s => s.moves)));
  if (!okR || !okG) bad++;
  console.log(type.padEnd(10), 'instant', okR ? r.moveCount + ' moves' : 'FAIL ' + r.error, '| guide', okG ? g.stages.length + ' stages' : 'FAIL ' + g.error);
}
// history inverse path (also valid for painted-free cuboids)
{
  const m = new PuzzleModel([3,4,3]); const scr = ['U','R2','F2','D\'','L2']; 
  const map = m.toMap(m.applySequence(m.solvedState(), scr));
  const hist = [{raw:'start'}, ...scr.map(raw => ({raw}))];
  const r = S.OptimalSolver.solve('cube3x3x4', map, 4, 'fast', hist, { pointer: hist.length - 1 });
  console.log('history', r.error || r.method, r.moveCount);
  if (r.error) bad++;
}
if (bad) { console.log('FAILED', bad); process.exit(1); } else console.log('all e2e ok');
