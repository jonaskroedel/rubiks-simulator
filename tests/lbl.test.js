const { VirtualCube, LBLSolver, OptimalSolver } = require('../solver.js');
const faces = ['U','D','F','B','L','R'];
let fail = 0, N = 300, tot=0;
for (let t = 0; t < N; t++) {
  const seq = []; for (let i = 0; i < 25; i++) seq.push(faces[Math.random()*6|0] + ["", "'", "2"][Math.random()*3|0]);
  const v = new VirtualCube(); v.exec(seq.join(' '));
  const stages = new LBLSolver(v).solve();
  const w = v.clone(); let n=0; for (const s of stages) { w.exec(s.moves.join(' ')); n+=s.moves.length; }
  tot+=n;
  if (!w.isSolved()) { fail++; if (fail<4) console.log('LBL FAIL', seq.join(' ')); }
}
console.log('LBL failures', fail, '/', N, 'avg moves', tot/N);
global.performance = global.performance || require('perf_hooks').performance;
const v = new VirtualCube(); v.exec("R U F' D2 L B' U2 R' F");
const r = OptimalSolver.solve('cube3', v.faces, 3, 'full', []);
console.log(r.error || (r.moveCount + ' ' + r.formatted));
