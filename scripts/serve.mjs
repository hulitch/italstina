import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
export async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { Allow: 'GET, HEAD' }); res.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch { res.writeHead(400); res.end('Neplatná adresa'); return; }
  if (pathname === '/') pathname = '/index.html';
  // Serve app files only; never expose certs, diagnostic exports or workspace files.
  if (!/^\/(?:index\.html|styles\.css|sw\.js|manifest\.webmanifest|src\/(?:app|core|speech|words)\.js|icons\/(?:icon\.svg|icon-192\.png|icon-512\.png|apple-touch-icon\.png))$/.test(pathname)) {
    res.writeHead(404); res.end('Nenalezeno'); return;
  }
  try {
    const body = await readFile(resolve(root, '.' + pathname));
    res.writeHead(200, { 'Content-Type': mime[extname(pathname)] || 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404); res.end('Nenalezeno'); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const get = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
  const host = get('--host', '127.0.0.1'), port = Number(get('--port', '4173'));
  const cert = get('--cert'), key = get('--key');
  if (Boolean(cert) !== Boolean(key)) throw new Error('Zadejte současně --cert a --key.');
  const server = cert ? https.createServer({ cert: await readFile(cert), key: await readFile(key) }, handler) : http.createServer(handler);
  server.on('error', error => { console.error('Server se nepodařilo spustit:', error.message); process.exitCode = 1; });
  server.listen(port, host, () => {
    console.log(`Italština: ${cert ? 'https' : 'http'}://${host === '127.0.0.1' ? 'localhost' : host}:${port}/`);
    console.log('Zastavení serveru: Ctrl+C. Žádné závislosti ani sestavení nejsou potřeba.');
  });
}
