const { PuzzleModel } = require('../puzzle_engine.js');
const B = require('../big_solvers.js');
const m = new PuzzleModel([4,4,4]);
const faces=['U','D','F','B','L','R'];
const N=+process.argv[2]||8; let ok=0, tot=0, maxT=0;
for(let t=0;t<N;t++){
  const scr=[];for(let i=0;i<45;i++)scr.push(faces[Math.random()*6|0]+(Math.random()<.5?'w':'')+["","'","2"][Math.random()*3|0]);
  const map=m.toMap(m.applySequence(m.solvedState(),scr));
  const t0=Date.now();
  try{
    const r=B.solve4x4(map);
    // independent verification
    const fin=m.applySequence(m.fromMap(map), r.moves);
    const good=m.isSolved(fin);
    if(good)ok++; tot+=r.moves.length; maxT=Math.max(maxT,Date.now()-t0);
    console.log(good?'OK ':'BAD', r.moves.length,'moves', r.stages.map(s=>s.id.replace('cube4_','')+':'+s.moves.length).join(' '),Date.now()-t0,'ms');
  }catch(e){console.log('ERR',e.message);}
}
console.log('solved',ok,'/',N,'avg moves',(tot/Math.max(ok,1))|0,'max ms',maxT);
