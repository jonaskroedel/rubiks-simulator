const { PuzzleModel } = require('../puzzle_engine.js');
const BS = require('../beginner_solver.js');
const N=+process.argv[2]||20;
const faces=['U','D','F','B','L','R'];
function scr(len,fs){const o=[];let last='';while(o.length<len){const f=fs[Math.random()*fs.length|0];if(f===last)continue;last=f;o.push(f+["","'","2"][Math.random()*3|0]);}return o;}
{ const m=new PuzzleModel([3,3,3]); let ok=0,tot=0,mx=0,fail=0,tms=0;
  for(let t=0;t<N;t++){ const s=scr(25,faces); const map=m.toMap(m.applySequence(m.solvedState(),s));
    const t0=Date.now();
    try{ const st=new BS.BeginnerSolver3(map).solve(); const all=st.flatMap(x=>x.moves);
      const good=m.isSolved(m.applySequence(m.fromMap(map),all)); if(good){ok++;tot+=all.length;mx=Math.max(mx,all.length);} else console.log('BAD',s.join(' '));
    }catch(e){fail++; if(fail<4)console.log('ERR',e.message,s.join(' '));}
    tms=Math.max(tms,Date.now()-t0);
  }
  console.log('3x3 guide solved',ok,'/',N,'avg',(tot/Math.max(ok,1))|0,'max',mx,'max ms',tms);
}
{ const m=new PuzzleModel([2,2,2]); let ok=0,ok2=0,tot=0,t2=0,fail=0;
  for(let t=0;t<N;t++){ const s=scr(20,['U','D','F','B','L','R']); const map=m.toMap(m.applySequence(m.solvedState(),s));
    try{ const o=new BS.Solver2(map).optimal(); if(m.isSolved(m.applySequence(m.fromMap(map),o.moves))){ok++;tot+=o.moves.length;}
      const g=new BS.Solver2(map).guide(); if(m.isSolved(m.applySequence(m.fromMap(map),g.flatMap(x=>x.moves))))ok2++; t2+=g.flatMap(x=>x.moves).length;
    }catch(e){fail++; if(fail<4)console.log('ERR2',e.message,s.join(' '));}
  }
  console.log('2x2 optimal',ok,'/',N,'avg',(tot/Math.max(ok,1)).toFixed(1),'guide',ok2,'avg',(t2/Math.max(ok2,1)).toFixed(1));
}
