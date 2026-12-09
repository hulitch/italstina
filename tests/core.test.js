import test from 'node:test';
import assert from 'node:assert/strict';
import { Lesson, normalize, commandFor, correctAnswer, abortError } from '../src/core.js';
import { words } from '../src/words.js';

test('sada má 20 jedinečných výrazů a jejich překlady jsou přijímány', () => {
  assert.equal(words.length, 20); assert.equal(new Set(words.map(w => w.cs)).size, 20);
  for (const word of words) assert(correctAnswer(word, [word.it]));
});
test('normalizace toleruje diakritiku, velká písmena, interpunkci a apostrof', () => {
  assert.equal(normalize('  SÌ!  '), 'si'); assert.equal(normalize('L’acqua.'), 'l acqua');
  assert(correctAnswer(words[10], ['Caffe!'])); assert(correctAnswer(words[8], ["L'acqua"]));
});
test('pět českých příkazů včetně interpunkce', () => {
  assert.deepEqual(['Nevím.', 'Zopakuj otázku!', 'Pauza', 'Pokračovat', 'Ukončit výuku'].map(commandFor), ['unknown', 'repeat', 'pause', 'resume', 'stop']);
  assert.equal(commandFor('nechci ukončit výuku'), null);
});
test('hodnocení odmítá podřetězce a chybné odpovědi, přijímá explicitní varianty', () => {
  assert(!correctAnswer(words[0], ['ciao bella'])); assert(!correctAnswer(words[8], ['pane']));
  assert(correctAnswer(words[10], ['il caffè'])); assert(correctAnswer(words[0], ['čau', 'ciao']));
});
function fixture(responses, lessonWords = words.slice(0, 2)) {
  const spoken = [], listens = [], states = [], waits = [], timeline = [];
  const audio = {
    async speak(text, lang, signal) { signal.throwIfAborted(); spoken.push({ text, lang }); timeline.push(`say:${lang}:${text}`); },
    async listen(lang, ms, signal) {
      signal.throwIfAborted(); listens.push(lang); timeline.push(`listen:${lang}`);
      const response = responses.shift();
      if (response instanceof Error) throw response;
      if (response === undefined) throw new Error('Test: chybí předem připravená odpověď');
      return response;
    }
  };
  const lesson = new Lesson({ words: lessonWords, audio, wait: async (ms, signal) => { signal.throwIfAborted(); waits.push(ms); }, onChange: s => states.push(s.state) });
  return { lesson, spoken, listens, states, audio, waits, timeline };
}
test('AUTO vysloví pouze 20 českých otázek a poslouchá ihned italsky bez prodlev', async () => {
  const f = fixture(words.map(w => [w.it]), words);
  await f.lesson.start(); assert.equal(f.lesson.state, 'finished'); assert.equal(f.lesson.completed, 20);
  assert.deepEqual(f.timeline, words.flatMap(w => [`say:cs-CZ:${w.cs}`, 'listen:it-IT']));
  assert.deepEqual(f.waits, []);
});
test('chyba vysloví pouze překlad, opakuje stejné slovo a posune až správná odpověď', async () => {
  const f = fixture([['pane'], ['ciao'], ['grazie']]); await f.lesson.start();
  assert.deepEqual(f.timeline, ['say:cs-CZ:ahoj', 'listen:it-IT', 'say:it-IT:ciao', 'say:cs-CZ:ahoj', 'listen:it-IT', 'say:cs-CZ:děkuji', 'listen:it-IT']);
  assert.deepEqual(f.waits, []); assert.equal(f.lesson.completed, 2);
});
test('Nevím sdělí překlad, bez posunu ihned zopakuje otázku', async () => {
  const f = fixture([['Nevím'], ['ciao']], [words[0]]); await f.lesson.start();
  const translation = f.spoken.findIndex(s => s.text === 'ciao' && s.lang === 'it-IT');
  assert.equal(f.spoken[translation + 1].text, 'ahoj'); assert.equal(f.lesson.completed, 1);
  assert.deepEqual(f.spoken.map(s => s.text), ['ahoj', 'ciao', 'ahoj']); assert.deepEqual(f.waits, []);
});
test('Zopakuj otázku neopustí aktuální slovo', async () => {
  const f = fixture([['Zopakuj otázku'], ['ciao']], [words[0]]); await f.lesson.start();
  assert.equal(f.spoken.filter(s => s.text === 'ahoj').length, 2);
});
test('hlasová Pauza a Pokračovat zachovají slovo', async () => {
  const f = fixture([['Pauza'], [], ['Pokračovat'], ['ciao']], [words[0]]); await f.lesson.start();
  assert(f.states.includes('paused')); assert.equal(f.lesson.state, 'finished');
  assert.deepEqual(f.listens, ['it-IT', 'cs-CZ', 'cs-CZ', 'it-IT']);
  assert.deepEqual(f.spoken.map(s => s.text), ['ahoj', 'ahoj']); assert.deepEqual(f.waits, [800]);
});
test('Ukončit výuku v pauze vypne cyklus bez další otázky', async () => {
  const f = fixture([['Pauza'], ['Ukončit výuku']]); await f.lesson.start();
  assert.equal(f.lesson.state, 'stopped'); assert.equal(f.lesson.completed, 0); assert.equal(f.listens.length, 2);
});
test('přesně zachycené české ukončení v italském přepisu ukončí výuku', async () => {
  const f = fixture([['Ukončit výuku']]); await f.lesson.start(); assert.deepEqual(f.listens, ['it-IT']);
  assert.equal(f.lesson.state, 'stopped'); assert.deepEqual(f.spoken.map(s => s.text), ['ahoj']);
});
test('ticho není chybná odpověď; po třech kolech bezpečně přeruší výuku', async () => {
  const f = fixture([[], [], []]); await f.lesson.start();
  assert.equal(f.lesson.state, 'blocked'); assert.equal(f.lesson.index, 0); assert.equal(f.lesson.completed, 0);
  assert.deepEqual(f.spoken.map(s => s.text), ['ahoj', 'ahoj', 'ahoj']);
});
test('zamítnutí oprávnění nespustí nekonečný restart', async () => {
  const f = fixture([new Error('Mikrofon nepovolen')]); await f.lesson.start();
  assert.equal(f.lesson.state, 'blocked'); assert.equal(f.listens.length, 1);
});
test('nerozpoznané Nevím se opraví jako jiná chybná odpověď bez doprovodné řeči', async () => {
  const f = fixture([['něco jiného'], ['ciao']], [words[0]]); await f.lesson.start();
  assert.deepEqual(f.spoken.map(s => s.text), ['ahoj', 'ciao', 'ahoj']); assert.equal(f.lesson.state, 'finished');
});
test('ukončení během syntézy ignoruje opožděné dokončení', async () => {
  const f = fixture([]); let release;
  f.audio.speak = () => new Promise(resolve => { release = resolve; });
  const task = f.lesson.start(); f.lesson.stop(); release(); await task;
  assert.equal(f.lesson.state, 'stopped'); assert.equal(f.listens.length, 0);
});
test('pozadí přeruší poslech, obnovení zachová otázku', async () => {
  const f = fixture([['ciao']], [words[0]]); let entered;
  const listening = new Promise(resolve => { entered = resolve; });
  const original = f.audio.listen;
  f.audio.listen = (_, __, signal) => new Promise((resolve, reject) => {
    entered(); signal.addEventListener('abort', () => reject(abortError()), { once: true });
  });
  const task = f.lesson.start(); await listening; f.lesson.suspend(); await task;
  assert.equal(f.lesson.state, 'blocked'); assert.equal(f.lesson.index, 0);
  f.audio.listen = original; await f.lesson.resume(); assert.equal(f.lesson.state, 'finished');
});
test('rychlé pauza/pokračovat nespojí dva mikrofony', async () => {
  const f = fixture([['ciao']], [words[0]]); let entered;
  const listening = new Promise(resolve => { entered = resolve; }); const original = f.audio.listen;
  let active = 0, max = 0;
  f.audio.listen = (_, __, signal) => new Promise((resolve, reject) => {
    active++; max = Math.max(max, active); entered();
    signal.addEventListener('abort', () => { active--; reject(abortError()); }, { once: true });
  });
  const initial = f.lesson.start(); await listening;
  f.lesson.pause(); f.audio.listen = original; const resumed = f.lesson.resume(); await Promise.all([initial, resumed]);
  assert.equal(max, 1); assert.equal(active, 0); assert.equal(f.lesson.state, 'finished');
});
test('opakované chyby a Nevím nikdy neposunou otázku před správnou odpovědí', async () => {
  const f = fixture([['pane'], ['Nevím'], ['latte'], ['ciao']], [words[0]]); await f.lesson.start();
  assert.deepEqual(f.spoken.map(s => s.text), ['ahoj', 'ciao', 'ahoj', 'ciao', 'ahoj', 'ciao', 'ahoj']);
  assert.equal(f.lesson.completed, 1); assert.equal(f.lesson.state, 'finished');
});
test('vyslovená odpověď Nevím přeruší počítání tichých kol', async () => {
  const f = fixture([[], [], ['Nevím'], [], [], ['ciao']], [words[0]]); await f.lesson.start();
  assert.equal(f.lesson.state, 'finished');
});
test('selhání přípravy zvuku nepustí mikrofon ani další otázku', async () => {
  const f = fixture([]); f.audio.beginSession = () => { throw new Error('Zvuková služba není dostupná'); };
  await f.lesson.start(); assert.equal(f.lesson.state, 'blocked'); assert.deepEqual(f.timeline, []);
});
