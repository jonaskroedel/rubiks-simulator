// Static wiring check: every `this.app.X` used by a controller must exist on CubeApp,
// and every `this.app.<controller>.Y` must be a method of that controller.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const CONTROLLERS = { playback: 'playback_controller.js', rebuilder: 'rebuilder_controller.js', instant: 'instant_controller.js', guide: 'guide_controller.js' };
const methodsOf = src => new Set([...src.matchAll(/^  (?:async )?(\w+)\(.*\) \{$/gm)].map(m => m[1]));

const appSrc = read('app.js');
const ctrlSrc = Object.fromEntries(Object.entries(CONTROLLERS).map(([k, f]) => [k, read(f)]));
const appMembers = new Set([...methodsOf(appSrc), ...Object.keys(CONTROLLERS)]);
for (const src of [appSrc, ...Object.values(ctrlSrc)])
  for (const m of src.matchAll(/this(?:\.app)?\.(\w+)\s*=[^=]/g)) appMembers.add(m[1]);

test('controllers only use members that exist on CubeApp', () => {
  for (const [name, src] of Object.entries(ctrlSrc))
    for (const m of src.matchAll(/this\.app\.(\w+)/g))
      assert.ok(appMembers.has(m[1]) , `${name}: this.app.${m[1]} is not defined`);
});

test('cross-controller calls target real methods', () => {
  const methods = Object.fromEntries(Object.entries(ctrlSrc).map(([k, s]) => [k, methodsOf(s)]));
  for (const src of [appSrc, ...Object.values(ctrlSrc)])
    for (const m of src.matchAll(/this\.(?:app\.)?(playback|rebuilder|instant|guide)\.(\w+)/g))
      assert.ok(methods[m[1]].has(m[2]) || appMembers.has(m[2]), `${m[1]}.${m[2]} does not exist`);
});

test('no controller reaches for state that only another controller owns via this', () => {
  for (const [name, src] of Object.entries(ctrlSrc))
    for (const m of src.matchAll(/this\.(\w+)\(/g))
      if (m[1] !== 'app') assert.ok(methodsOf(src).has(m[1]), `${name}: this.${m[1]}() is not its own method`);
});
