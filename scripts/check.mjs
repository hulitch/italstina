import { readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const files = ['src/app.js', 'src/core.js', 'src/speech.js', 'src/words.js', 'sw.js', 'scripts/serve.mjs'];
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(file, root))], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}
const html = await readFile(new URL('index.html', root), 'utf8');
for (const match of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) await access(new URL(match[1], root));
const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', root), 'utf8'));
assert.equal(manifest.start_url, './'); assert.equal(manifest.scope, './');
for (const icon of manifest.icons) {
  const bytes = await readFile(new URL(icon.src, root));
  const [width, height] = icon.sizes.split('x').map(Number);
  assert.equal(bytes.readUInt32BE(16), width); assert.equal(bytes.readUInt32BE(20), height);
}
const worker = await readFile(new URL('sw.js', root), 'utf8');
const assets = [...worker.matchAll(/'\.\/([^']*)'/g)].map(m => m[1]);
for (const asset of assets) await access(new URL(asset, root));
assert(!/https?:\/\//.test(html), 'No external runtime dependency expected.');
console.log('OK: syntaxe JavaScriptu, odkazy, manifest, PNG ikony a offline soubory.');
