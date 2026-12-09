export function normalize(text) {
  return String(text).normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
    .replace(/[’']/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
const commands = new Map([
  ['nevim', 'unknown'], ['zopakuj otazku', 'repeat'], ['pauza', 'pause'],
  ['pokracovat', 'resume'], ['ukoncit vyuku', 'stop']
]);
export function commandFor(text) { return commands.get(normalize(text)) || null; }
export function correctAnswer(word, alternatives) {
  const allowed = [word.it, ...(word.accepts || [])].map(normalize);
  return alternatives.some(text => allowed.includes(normalize(text)));
}
export function abortError() { return new DOMException('Operace zrušena', 'AbortError'); }
export function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const abort = () => { clearTimeout(timer); reject(abortError()); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

// Ports keep the lesson independent from browser audio and make race conditions testable.
export class Lesson {
  constructor({ words, audio, onChange = () => {}, log = () => {}, wait = delay }) {
    Object.assign(this, { words, audio, onChange, log, wait });
    this.index = 0;
    this.state = 'idle';
    this.paused = false;
    this.feedback = '';
    this.heard = '';
    this.task = null;
    this.controller = null;
    this.generation = 0;
    this.completed = 0;
  }
  snapshot() {
    return { state: this.state, index: this.index, total: this.words.length, word: this.words[this.index],
      paused: this.paused, feedback: this.feedback, heard: this.heard, completed: this.completed };
  }
  set(state, feedback = this.feedback) {
    this.state = state; this.feedback = feedback;
    this.onChange(this.snapshot()); this.log('lesson.state', { state, index: this.index });
  }
  cancel() { this.generation++; this.controller?.abort(); }
  start() {
    this.audio.endSession?.();
    this.index = 0; this.completed = 0; this.heard = ''; this.feedback = ''; this.paused = false;
    return this.launch();
  }
  pause() { this.paused = true; return this.launch(); }
  resume() { this.paused = false; return this.launch(); }
  suspend(message = 'Výuka byla přerušena. Klepněte na Pokračovat.') {
    this.cancel(); this.paused = false; this.set('blocked', message);
  }
  stop() { this.cancel(); this.audio.endSession?.(); this.paused = false; this.set('stopped', 'Výuka ukončena. Mikrofon je vypnutý.'); }
  launch() {
    const previous = this.task;
    this.cancel();
    const generation = this.generation;
    const controller = new AbortController(); this.controller = controller;
    this.set('preparing', '');
    this.task = (async () => {
      if (previous) await previous;
      if (generation !== this.generation) return;
      try { this.audio.beginSession?.(); await this.run(controller.signal); }
      catch (error) {
        if (generation !== this.generation || error.name === 'AbortError') return;
        this.log('lesson.error', { code: error.code || error.name, message: error.message });
        this.set('blocked', error.message || 'Hlasová služba se zastavila. Klepněte na Pokračovat.');
      }
    })();
    return this.task;
  }
  async say(text, lang, signal) {
    signal.throwIfAborted(); this.set('speaking');
    await this.audio.speak(text, lang, signal);
    signal.throwIfAborted();
  }
  async listen(lang, seconds, signal) {
    signal.throwIfAborted();
    this.set(this.paused ? 'paused' : 'answer');
    const result = await this.audio.listen(lang, seconds * 1000, signal);
    signal.throwIfAborted();
    this.heard = result[0] || '';
    this.onChange(this.snapshot());
    // The adapter resolves after onend. No additional delay in the question/answer loop.
    return result;
  }
  async handle(command, signal) {
    if (command === 'stop') { this.stop(); return true; }
    if (command === 'pause') { this.paused = true; return true; }
    if (command === 'resume') { this.paused = false; return true; }
    if (command === 'repeat') return true;
    if (command === 'unknown') {
      this.feedback = `Správně: ${this.words[this.index].it}`;
      await this.say(this.words[this.index].it, 'it-IT', signal);
      return true; // No advance: repeat the same question immediately.
    }
    return false;
  }
  async run(signal) {
    let silentRounds = 0;
    while (this.index < this.words.length) {
      signal.throwIfAborted();
      if (this.paused) {
        const heard = await this.listen('cs-CZ', 8, signal);
        const command = commandFor(heard[0] || '');
        if (command === 'stop') { this.stop(); return; }
        if (command === 'resume') { this.paused = false; silentRounds = 0; }
        // Pause intentionally retains a Czech listener in the foreground.
        if (this.paused) await this.wait(800, signal);
        continue;
      }
      const word = this.words[this.index];
      await this.say(word.cs, 'cs-CZ', signal);
      const answer = await this.listen('it-IT', 8, signal);
      if (answer.length) silentRounds = 0;
      // Exact primary transcript only: no fuzzy Czech guesses in Italian recognition.
      // Outside pause, command availability depends on the system's Italian recognizer.
      if (await this.handle(commandFor(answer[0] || ''), signal)) continue;
      if (!answer.length) {
        silentRounds++;
        if (silentRounds >= 3) throw new Error('Třikrát nebyla zachycena odpověď. Zkontrolujte mikrofon a klepněte na Pokračovat.');
        continue;
      }
      if (correctAnswer(word, answer)) {
        this.feedback = '';
      } else {
        this.feedback = `Správně: ${word.it}`;
        await this.say(word.it, 'it-IT', signal);
        continue; // Correct the answer, then repeat this same Czech question.
      }
      signal.throwIfAborted();
      this.completed++; this.index++;
    }
    this.audio.endSession?.();
    this.set('finished', 'Hotovo! Dnešní sada je za vámi.');
  }
}
