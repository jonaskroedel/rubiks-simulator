const { PuzzleModel } = require('../puzzle_engine.js');
const B = require('../big_solvers.js');
const dims=(process.argv[2]||'3,4,3').split(',').map(Number); const N=+process.argv[3]||5;
const m=new PuzzleModel(dims); const mv=m.allMoves(); let ok=0,tot=0;
for(let t=0;t<N;t++){
  const scr=[];for(let i=0;i<30;i++)scr.push(mv[Math.random()*mv.length|0].token);
  const map=m.toMap(m.applySequence(m.solvedState(),scr)); const t0=Date.now();
  try{const r=B.solveCuboid(map);const good=m.isSolved(m.applySequence(m.fromMap(map),r.moves));if(good){ok++;tot+=r.moves.length;}console.log(good?'OK ':'BAD',r.moves.length,r.stages.map(s=>s.id).join(','),Date.now()-t0,'ms');}
  catch(e){console.log('ERR',e.message.slice(0,60),Date.now()-t0,'ms');}
}
console.log(dims.join('x'),'solved',ok,'/',N,'avg',(tot/Math.max(ok,1))|0);
