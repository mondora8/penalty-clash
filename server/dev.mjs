// Local / self-hosted server: static files + the same WebSocket hub.  PORT=3000 node server/dev.mjs
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { WebSocketServer } from 'ws'; import { attach, stats } from './hub.js';
const root = path.resolve('public'), types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer(async (q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u === '/api/ws') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify(stats())); }
  const f = path.join(root, u === '/' || !path.extname(u) ? 'index.html' : u); if (!f.startsWith(root)) { r.statusCode = 403; return r.end(); }
  try { const b = await readFile(f); r.setHeader('content-type', types[path.extname(f)] ?? 'application/octet-stream'); r.end(b); } catch { r.statusCode = 404; r.end('not found'); }
});
const wss = new WebSocketServer({ server: srv, path: '/api/ws', maxPayload: 4096 }); wss.on('connection', attach);
srv.listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
