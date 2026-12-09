import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const currentCache = source.match(/const CACHE = '([^']+)'/)[1];
function fixture() {
  const scope = 'https://example.github.io/italstina/';
  const listeners = {}, cached = new Map(), deleted = [];
  let added = [], offline = false, claimed = false;
  const cache = { addAll: async assets => { added = assets; }, match: async request => cached.get(typeof request === 'string' ? request : request.url) };
  const caches = {
    open: async () => cache,
    keys: async () => [`italstina-auto-v0:${scope}`, `${currentCache}:${scope}`, 'italstina-auto-v0:https://example.github.io/other/', 'unrelated'],
    delete: async key => { deleted.push(key); }
  };
  const self = { registration: { scope }, location: { origin: 'https://example.github.io' },
    clients: { claim: async () => { claimed = true; } }, addEventListener: (type, handler) => { listeners[type] = handler; } };
  vm.runInNewContext(source, { self, caches, URL, fetch: async () => { if (offline) throw new Error('Offline'); return 'network'; } });
  return { listeners, scope, cached, deleted, get added() { return added; }, get claimed() { return claimed; }, offline: () => { offline = true; } };
}
test('PWA předem uloží všechny runtime soubory včetně ikon', async () => {
  const f = fixture(); let work; f.listeners.install({ waitUntil: p => { work = p; } }); await work;
  for (const asset of ['./', './src/core.js', './src/speech.js', './src/app.js', './icons/icon-512.png']) assert(f.added.includes(asset));
});
test('aktualizace odstraní pouze staré cache vlastního rozsahu', async () => {
  const f = fixture(); let work; f.listeners.activate({ waitUntil: p => { work = p; } }); await work;
  assert.deepEqual(f.deleted, [`italstina-auto-v0:${f.scope}`]); assert(f.claimed);
});
test('offline načte shell; soubory verze bere atomicky z cache', async () => {
  const f = fixture(); f.offline(); f.cached.set('./index.html', 'offline-shell'); f.cached.set(f.scope + 'src/app.js', 'cached-module');
  let response;
  f.listeners.fetch({ request: { url: f.scope + 'src/app.js', method: 'GET', mode: 'cors' }, respondWith: p => { response = p; } });
  assert.equal(await response, 'cached-module');
  f.listeners.fetch({ request: { url: f.scope + 'unknown', method: 'GET', mode: 'navigate' }, respondWith: p => { response = p; } });
  assert.equal(await response, 'offline-shell');
});
test('worker nezasahuje do jiného projektu, cizího originu ani POST', () => {
  const f = fixture(); let intercepted = false;
  for (const request of [{ url: 'https://example.github.io/other/', method: 'GET' }, { url: 'https://other.example/', method: 'GET' }, { url: f.scope, method: 'POST' }]) {
    f.listeners.fetch({ request, respondWith: () => { intercepted = true; } });
  }
  assert.equal(intercepted, false);
});
