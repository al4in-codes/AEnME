// Metallogene — static file server (no dependencies, Node.js 18+)
// Run: node server.js   (PORT env var optional, default 3000)
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = process.env.PORT || 3000;
const ROOT = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8'
};
const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin'
};

function send(res, code, body, type = 'text/plain; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...HEADERS, ...extra });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method Not Allowed');
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch { return send(res, 400, 'Bad Request'); }

  if (pathname === '/api/health') {
    return send(res, 200, JSON.stringify({ status: 'ok', project: 'Metallogene', time: new Date().toISOString() }), 'application/json');
  }

  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.normalize(path.join(ROOT, pathname));
  if (!file.startsWith(ROOT)) return send(res, 403, 'Forbidden'); // block path traversal

  fs.readFile(file, (err, data) => {
    if (err) {
      // Single-page fallback: unknown routes return the site
      return fs.readFile(path.join(ROOT, 'index.html'), (e2, html) =>
        e2 ? send(res, 404, 'Not Found') : send(res, 200, html, MIME['.html']));
    }
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=86400';
    const compressible = ['.html', '.css', '.js', '.json', '.svg', '.txt'].includes(ext);
    if (compressible && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      return zlib.gzip(data, (e, gz) => send(res, 200, e ? data : gz, type,
        { 'Cache-Control': cache, ...(e ? {} : { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }) }));
    }
    send(res, 200, data, type, { 'Cache-Control': cache });
  });
});

server.listen(PORT, () => console.log(`Metallogene running at http://localhost:${PORT}`));
