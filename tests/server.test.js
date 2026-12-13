const test = require('node:test');
const assert = require('node:assert');
const { resolvePublicFile } = require('../server.js');

test('serves app files', () => {
  assert.ok(resolvePublicFile('/'));
  assert.ok(resolvePublicFile('/theme.css'));
  assert.ok(resolvePublicFile('/vendor/three.min.js'));
});
test('blocks traversal, server code, tests and config', () => {
  for (const u of ['/../etc/passwd', '/%2e%2e/etc/passwd', '/server.js', '/package.json', '/tests/engine.test.js', '/.gitignore', '/%E0%A4%A'])
    assert.equal(resolvePublicFile(u), null, u);
});
