// Offline: from the solved cube, find a move word that ends typed (every piece in a slot of its own kind)
// but with a centre arrangement that plain 90-degree moves cannot reach (centre/edge role swap).
const { MixupModel } = require('../mixup_model.js');
const S = require('../mixup_solver.js');
const maxDepth = +process.argv[2] || 10, budget = +process.argv[3] || 5e7;
const st = S.stateFromModel(new MixupModel());
const t0 = Date.now();
const w = S.untilt(st, { goal: (s) => !S.centresOk(s), maxDepth, budget });
console.log(w ? 'FOUND ' + w.map((m) => S.TOKENS[m]).join(' ') : 'none', (Date.now() - t0) + 'ms');
