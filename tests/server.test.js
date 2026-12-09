import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handler } from '../scripts/serve.mjs';
test('server poskytuje aplikaci s MIME typy a neodhaluje ostatní soubory', async t => {
  const server = http.createServer(handler); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const path of ['/', '/src/app.js', '/src/core.js', '/styles.css', '/manifest.webmanifest', '/sw.js', '/icons/icon-192.png']) {
    const response = await fetch(base + path); assert.equal(response.status, 200, path); await response.arrayBuffer();
  }
  const js = await fetch(base + '/src/app.js'); assert.match(js.headers.get('content-type'), /javascript/); await js.text();
  for (const path of ['/certs/rootCA-key.pem', '/package.json', '/%2e%2e/README.md', '/%2f..%2fREADME.md']) {
    const response = await fetch(base + path); assert.equal(response.status, 404); await response.text();
  }
  const invalid = await fetch(base + '/%ZZ'); assert.equal(invalid.status, 400); await invalid.text();
  const post = await fetch(base, { method: 'POST' }); assert.equal(post.status, 405); await post.text();
});
