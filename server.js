'use strict';
// Metallogene — production-ready static server (zero dependencies, Node.js 18+)
// Usage: node server.js   (optional env: PORT, HOST)
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json'
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.txt', '.svg', '.map']);
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

function reply(req, res, status, body, type, extra) {
  const headers = Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8' }, SECURITY, extra || {});
  headers['Content-Length'] = Buffer.byteLength(body);
  res.writeHead(status, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

async function serveFile(req, res, file, status) {
  const ext = path.extname(file).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  let data = await fs.promises.readFile(file);
  const extra = { 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=86400' };
  if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    data = zlib.gzipSync(data);
    extra['Content-Encoding'] = 'gzip';
    extra['Vary'] = 'Accept-Encoding';
  }
  reply(req, res, status || 200, data, type, extra);
}

async function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(req, res, 405, 'Method Not Allowed', null, { Allow: 'GET, HEAD' });
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch (e) { return reply(req, res, 400, 'Bad Request'); }
  if (pathname.includes('\0')) return reply(req, res, 400, 'Bad Request');

  if (pathname === '/api/health') {
    return reply(req, res, 200, JSON.stringify({ status: 'ok', project: 'Metallogene', uptime: Math.round(process.uptime()), time: new Date().toISOString() }), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
  }

  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = path.resolve(ROOT, '.' + path.sep + pathname);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return reply(req, res, 403, 'Forbidden');

  try {
    const st = await fs.promises.stat(file);
    if (st.isFile()) return await serveFile(req, res, file);
  } catch (e) { /* not found: fall through */ }

  // Page-style routes (no file extension) return the site; missing assets return 404.
  if (!path.extname(pathname)) {
    try { return await serveFile(req, res, path.join(ROOT, 'index.html')); } catch (e) { /* fall through */ }
  }
  reply(req, res, 404, 'Not Found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('Request error:', err);
    if (!res.headersSent) reply(req, res, 500, 'Internal Server Error');
    else res.end();
  });
});
server.on('clientError', (err, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n'); });
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Set another with PORT=4000 node server.js` : err);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`Metallogene running at http://localhost:${PORT}`));

function stop() { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
