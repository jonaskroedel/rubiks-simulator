/**
 * Zero-dependency static server for the simulator. Serves only the files the page needs.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const BASE_DIR = __dirname;
const PUBLIC_DIRS = ['vendor'];
const PUBLIC_EXT = new Set(['.html', '.js', '.css', '.svg', '.png', '.jpg', '.ico']);
const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function resolvePublicFile(url) {
  let reqPath;
  try { reqPath = decodeURIComponent(url.split('?')[0]); } catch { return null; }
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
  const filePath = path.join(BASE_DIR, path.normalize(reqPath));
  const rel = path.relative(BASE_DIR, filePath);
  const [top] = rel.split(path.sep);
  const inRoot = !rel.includes(path.sep); // top-level app files only
  if (rel.startsWith('..') || (!inRoot && !PUBLIC_DIRS.includes(top))) return null;
  if (!PUBLIC_EXT.has(path.extname(filePath).toLowerCase())) return null;
  if (path.basename(filePath) === 'server.js') return null;
  return filePath;
}

const server = http.createServer((req, res) => {
  const filePath = resolvePublicFile(req.url);
  fs.stat(filePath || '', (err, stats) => {
    if (!filePath || err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=UTF-8' });
      res.end('404 Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()],
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(res);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`CubeSim 3D running at http://localhost:${PORT}`));
}
module.exports = { server, resolvePublicFile };
