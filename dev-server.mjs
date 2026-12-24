// Runs the tool on this computer: node dev-server.mjs, then open http://localhost:8787
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { makeHandler, safeUrl } from './worker.js';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
export function start(port = 8787, { render, testHosts = [], env } = {}) {
  const allow = (u) => { try { const x = new URL(u); if (testHosts.includes(x.host)) return x; } catch { return null; } return safeUrl(u); };
  const handle = makeHandler({ render, allow });
  const root = new URL('./public/', import.meta.url).pathname;
  const s = http.createServer(async (req, res) => {
    const url = `http://${req.headers.host}${req.url}`;
    if (req.url.startsWith('/api/')) {
      const body = req.method === 'POST' ? await new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)).on('end', () => r(b)); }) : undefined;
      const r = await handle(new Request(url, { method: req.method, headers: req.headers, body }), env);
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))));
    }
    const p = normalize(new URL(url).pathname), file = join(root, p === '/' ? 'index.html' : p);
    const headers = Object.fromEntries((await readFile(join(root, '_headers'), 'utf8')).split('\n').slice(1).filter((l) => l.includes(':')).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
    try { const b = await readFile(file); res.writeHead(200, { ...headers, 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404).end('Not found'); }
  });
  return new Promise((r) => s.listen(port, () => r(s)));
}
if (process.argv[1] === new URL(import.meta.url).pathname) start().then(() => console.log('Open http://localhost:8787'));
