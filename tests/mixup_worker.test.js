// Runs mixup_worker.js inside a bare vm context (no require/module/window), the way a browser Worker sees it.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const { MixupModel } = require('../mixup_model.js');
const S = require('../mixup_solver.js');

const root = path.join(__dirname, '..');
const sent = [];
const ctx = { console, Math, Date, Array, Object, Int16Array, Int32Array, Uint8Array, Set, Map, Error, TypeError, RangeError, Number, String, JSON, Float64Array, Uint16Array, Uint32Array, Uint8ClampedArray, Symbol, Promise, BigInt };
ctx.self = ctx; ctx.globalThis = ctx;
ctx.postMessage = (m) => sent.push(m);
ctx.importScripts = (...files) => files.forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'mixup_worker.js'), 'utf8'), ctx, { filename: 'mixup_worker.js' });

const m = new MixupModel(); let n = 0;
while (n < 20) { try { m.move(S.TOKENS[Math.random() * S.TOKENS.length | 0]); n++; } catch (e) { /* blocked */ } }
const pieces = m.pieces.map((p) => ({ pos: p.pos, quat: (() => { // matrix -> quaternion via trace/branch (axis-aligned or 45 degree)
  const r = p.rot, t = r[0] + r[4] + r[8]; let x, y, z, w;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; w = s / 4; x = (r[7] - r[5]) / s; y = (r[2] - r[6]) / s; z = (r[3] - r[1]) / s; }
  else if (r[0] > r[4] && r[0] > r[8]) { const s = Math.sqrt(1 + r[0] - r[4] - r[8]) * 2; w = (r[7] - r[5]) / s; x = s / 4; y = (r[1] + r[3]) / s; z = (r[2] + r[6]) / s; }
  else if (r[4] > r[8]) { const s = Math.sqrt(1 + r[4] - r[0] - r[8]) * 2; w = (r[2] - r[6]) / s; x = (r[1] + r[3]) / s; y = s / 4; z = (r[5] + r[7]) / s; }
  else { const s = Math.sqrt(1 + r[8] - r[0] - r[4]) * 2; w = (r[3] - r[1]) / s; x = (r[2] + r[6]) / s; y = (r[5] + r[7]) / s; z = s / 4; }
  return [x, y, z, w]; })() }));
ctx.onmessage({ data: { pieces } });
assert.strictEqual(sent.length, 1);
assert.ok(sent[0].ok, sent[0].error);
const c = m.clone(); sent[0].result.moves.forEach((t) => c.move(t));
assert.ok(c.isSolved());
console.log('mixup_worker.test.js OK (' + sent[0].result.moves.length + ' moves)');
