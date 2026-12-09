import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserAudio, selectVoice, loadVoicePreferences, saveVoicePreference } from '../src/speech.js';
const femaleVoices = [{ voiceURI: 'cs', name: 'Zuzana', lang: 'cs-CZ' }, { voiceURI: 'it', name: 'Alice', lang: 'it-IT' }];
function fixture() {
  const instances = [], events = [];
  class Recognition {
    constructor() { instances.push(this); }
    start() { this.onstart?.(); }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
    end() { this.onend?.(); }
    result(text) { const row = [{ transcript: text }]; row.isFinal = true; this.onresult?.({ resultIndex: 0, results: [row] }); }
  }
  const env = { isSecureContext: true, webkitSpeechRecognition: Recognition };
  const audio = new BrowserAudio(env, (event, detail) => events.push({ event, ...detail }));
  return { audio, env, instances, events };
}
test('nastaví jazyk, jednorázový poslech a počká na end před návratem', async () => {
  const f = fixture(); const promise = f.audio.listen('it-IT', 8000); const rec = f.instances[0];
  assert.equal(rec.lang, 'it-IT'); assert.equal(rec.continuous, false);
  rec.result('ciao'); assert.equal(rec.stopped, true); assert.equal(f.audio.active, true);
  rec.end(); assert.deepEqual(await promise, ['ciao']); assert.equal(f.audio.active, false);
});
test('odmítne souběžný poslech a následně dovolí jiný jazyk', async () => {
  const f = fixture(); const first = f.audio.listen('cs-CZ', 3500);
  await assert.rejects(f.audio.listen('it-IT', 8000), /souběžný/);
  f.instances[0].end(); await first;
  const second = f.audio.listen('it-IT', 8000); assert.equal(f.instances[1].lang, 'it-IT');
  f.instances[1].end(); await second;
});
test('no-speech je ticho, not-allowed je oprávnění', async () => {
  const f = fixture(); const first = f.audio.listen('cs-CZ', 3500);
  f.instances[0].onerror({ error: 'no-speech' }); f.instances[0].end(); assert.deepEqual(await first, []);
  const second = f.audio.listen('it-IT', 8000);
  f.instances[1].onerror({ error: 'not-allowed' }); f.instances[1].end();
  await assert.rejects(second, error => error.code === 'not-allowed');
});
test('zrušení abortuje službu a ignoruje pozdější přepis', async () => {
  const f = fixture(), controller = new AbortController(); const promise = f.audio.listen('it-IT', 8000, controller.signal);
  controller.abort(); const rec = f.instances[0]; assert(rec.aborted); rec.result('ciao'); rec.end();
  await assert.rejects(promise, { name: 'AbortError' });
});
test('čas českého okna měří až od skutečného startu', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); f.env.webkitSpeechRecognition.prototype.start = function () {};
  const promise = f.audio.listen('cs-CZ', 3500); const rec = f.instances[0];
  t.mock.timers.tick(5000); assert(!rec.stopped); rec.onstart();
  t.mock.timers.tick(3499); assert(!rec.stopped); t.mock.timers.tick(1); assert(rec.stopped);
  rec.end(); await promise;
});
test('chybějící start nevyvolá nekonečné čekání', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const f = fixture();
  f.env.webkitSpeechRecognition.prototype.start = function () {};
  const promise = f.audio.listen('cs-CZ', 3500); const assertion = assert.rejects(promise, error => error.code === 'recognition-start-timeout');
  t.mock.timers.tick(10000); assert(f.instances[0].aborted); f.instances[0].end(); await assertion;
});
test('chybějící end zablokuje další mikrofon až do obnovení stránky', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const f = fixture();
  const promise = f.audio.listen('cs-CZ', 3500); const assertion = assert.rejects(promise, error => error.code === 'recognition-end-timeout');
  t.mock.timers.tick(3500); t.mock.timers.tick(2500); await assertion;
  await assert.rejects(f.audio.listen('it-IT', 8000), error => error.code === 'recognition-end-timeout');
  assert.equal(f.instances.length, 1);
});
test('synchronní chyba startu uvolní adapter', async () => {
  const f = fixture(); f.env.webkitSpeechRecognition.prototype.start = function () { throw new DOMException('Denied', 'NotAllowedError'); };
  await assert.rejects(f.audio.listen('cs-CZ', 3500), /NotAllowedError/); assert.equal(f.audio.active, false);
});
test('HTTP mimo localhost je odmítnuto před použitím mikrofonu', async () => {
  const f = fixture(); f.env.isSecureContext = false;
  await assert.rejects(f.audio.listen('cs-CZ', 3500), /HTTPS/); assert.equal(f.instances.length, 0);
});
test('syntéza vybírá CS/IT hlasy a zrušení dokončí promise', async () => {
  const f = fixture(); let current, cancelled = false;
  f.env.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  f.env.speechSynthesis = { getVoices: () => femaleVoices, speak: u => { current = u; }, cancel: () => { cancelled = true; } };
  f.audio.beginSession();
  const first = f.audio.speak('ahoj', 'cs-CZ'); assert.equal(current.voice.voiceURI, 'cs'); current.onend(); await first;
  const controller = new AbortController(); const second = f.audio.speak('ciao', 'it-IT', controller.signal);
  assert.equal(current.voice.voiceURI, 'it'); controller.abort(); await assert.rejects(second, { name: 'AbortError' }); assert(cancelled);
});
test('zablokovaná syntéza skončí watchdog chybou', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const f = fixture();
  f.env.SpeechSynthesisUtterance = class {};
  f.env.speechSynthesis = { getVoices: () => femaleVoices, speak() {}, cancel() {} };
  const promise = f.audio.speak('ahoj', 'cs-CZ'); const assertion = assert.rejects(promise, error => error.code === 'speech-timeout');
  t.mock.timers.tick(20000); await assertion;
});
test('automatika zachová první český hlas a výchozí italský hlas; ruční výběr má přednost', () => {
  const voices = [{ name: 'Microsoft Jakub', lang: 'cs-CZ', voiceURI: 'male-cs', default: true },
    { name: 'Luca', lang: 'it-IT', voiceURI: 'male-it' }, ...femaleVoices,
    { name: 'Federica', lang: 'it-IT', voiceURI: 'federica', default: true }];
  assert.equal(selectVoice(voices, 'cs-CZ').voiceURI, 'male-cs');
  assert.equal(selectVoice(voices, 'it-IT').voiceURI, 'federica');
  assert.equal(selectVoice(voices, 'it-IT', 'it').voiceURI, 'it');
});
test('výběr neblokuje pohlaví a nikdy nepřiřadí hlas jiného jazyka', () => {
  assert.equal(selectVoice([{ name: 'Jakub', lang: 'cs-CZ', voiceURI: 'male' }], 'cs-CZ').voiceURI, 'male');
  assert.equal(selectVoice(femaleVoices, 'it-IT', 'cs').voiceURI, 'it');
  assert.equal(selectVoice([{ name: 'Alice', lang: 'en-US' }], 'it-IT'), null);
});
test('ručně vybraný hlas neznámého názvu se používá jen ve svém rodném jazyce', () => {
  const voice = { name: 'Hlas ověřený poslechem', voiceURI: 'custom', lang: 'it-IT' };
  assert.equal(selectVoice([voice], 'it-IT'), voice);
  assert.equal(selectVoice([voice], 'it-IT', 'custom'), voice);
});
test('hlas a parametry zůstanou stejné přes změnu seznamu i nastavení během výuky', async () => {
  const f = fixture(); let current, available = femaleVoices;
  f.env.SpeechSynthesisUtterance = class {};
  f.env.speechSynthesis = { getVoices: () => available, speak: u => { current = u; }, cancel() {} };
  f.audio.beginSession();
  const first = f.audio.speak('ahoj', 'cs-CZ'); const original = current.voice; current.onend(); await first;
  available = [{ name: 'Vlasta', lang: 'cs-CZ', voiceURI: 'new' }, femaleVoices[1]];
  f.audio.voiceURIs['cs-CZ'] = 'new'; f.audio.rate = 1.4; f.audio.pitch = 1.5; f.audio.volume = .4;
  f.audio.beginSession(); // Resume must keep the original session.
  const second = f.audio.speak('děkuji', 'cs-CZ'); assert.equal(current.voice, original);
  assert.equal(current.rate, .9); assert.equal(current.pitch, 1); assert.equal(current.volume, 1);
  current.onend(); await second;
  f.audio.endSession(); f.audio.beginSession();
  const third = f.audio.speak('ahoj', 'cs-CZ'); assert.equal(current.voice.voiceURI, 'new'); current.onend(); await third;
});
test('chybějící italština zachová systémový výběr se správným jazykem', async () => {
  const f = fixture(); f.env.speechSynthesis = { getVoices: () => [femaleVoices[0]] };
  let current;
  f.env.SpeechSynthesisUtterance = class {};
  f.env.speechSynthesis.speak = utterance => { current = utterance; };
  f.audio.beginSession(); assert.equal(f.audio.session.voices['it-IT'], null);
  const task = f.audio.speak('ciao', 'it-IT');
  assert.equal(current.voice, null); assert.equal(current.lang, 'it-IT'); current.onend(); await task;
});
test('hlas jiné oblasti stejného jazyka je přijat, cizí jazyk nikoli', () => {
  const voice = { name: 'Italian voice', lang: 'it_CH', voiceURI: 'it-ch' };
  assert.equal(selectVoice([voice], 'it-IT'), voice);
  assert.equal(selectVoice([voice], 'cs-CZ'), null);
});
test('předvolby hlasů přežijí načtení a odmítnuté úložiště nevyvolá pád', () => {
  const values = new Map(), storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert(saveVoicePreference(storage, 'it-IT', 'alice'));
  assert.equal(loadVoicePreferences(storage)['it-IT'], 'alice');
  const denied = { getItem() { throw new Error('Denied'); }, setItem() { throw new Error('Denied'); } };
  assert.deepEqual(loadVoicePreferences(denied), { 'cs-CZ': '', 'it-IT': '' });
  assert.equal(saveVoicePreference(denied, 'cs-CZ', 'zuzana'), false);
});
