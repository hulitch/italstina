import { abortError } from './core.js';

export const errorMessages = {
  'not-allowed': 'Mikrofon nebo rozpoznávání nebylo povoleno. Povolte přístup v Safari a klepněte na Pokračovat.',
  'service-not-allowed': 'Hlasová služba není dostupná. Zkontrolujte Siri a diktování; zkuste stránku přímo v Safari.',
  'audio-capture': 'Mikrofon není dostupný. Ukončete jiné nahrávání nebo hovor a zkuste znovu.',
  'network': 'Hlasová služba hlásí chybu sítě. Zkontrolujte připojení a zkuste znovu.',
  'language-not-supported': 'Hlasová služba nepodporuje zvolený jazyk. Vyzkoušejte samostatný test češtiny a italštiny.',
  'recognition-start-timeout': 'Mikrofon se nespustil. Safari může vyžadovat nový dotyk. Klepněte na Pokračovat.',
  'recognition-end-timeout': 'Safari nepotvrdilo vypnutí mikrofonu. Obnovte stránku před dalším poslechem.',
  'speech-timeout': 'Hlas se nedokončil. Ověřte český a italský hlas v diagnostice a zkuste znovu.'
};
function audioError(code) {
  const error = new Error(errorMessages[code] || `Hlasová služba: ${code}. Zkuste znovu nebo otevřete diagnostiku.`);
  error.code = code; return error;
}

const voiceLanguage = voice => voice.lang.replaceAll('_', '-').toLowerCase();
export function selectVoice(voices, lang, selectedURI = '') {
  const native = voices.filter(voice => voiceLanguage(voice) === lang.toLowerCase());
  const sameLanguage = voices.filter(voice => voiceLanguage(voice).split('-')[0] === lang.toLowerCase().split('-')[0]);
  const selected = sameLanguage.find(voice => voice.voiceURI === selectedURI);
  if (selected) return selected;
  // Restore the Czech order from 0.1.0; never substitute a voice of another language.
  if (lang.toLowerCase() === 'cs-cz') return native[0] || sameLanguage[0] || null;
  return native.find(voice => voice.default) || native[0]
    || sameLanguage.find(voice => voice.default) || sameLanguage[0] || null;
}

export function loadVoicePreferences(storage) {
  const preferences = { 'cs-CZ': '', 'it-IT': '' };
  for (const lang of Object.keys(preferences)) {
    try { preferences[lang] = storage?.getItem(`italstina.voice.${lang}`) || ''; } catch { /* Storage is optional. */ }
  }
  return preferences;
}
export function saveVoicePreference(storage, lang, uri) {
  try {
    if (!storage) return false;
    storage.setItem(`italstina.voice.${lang}`, uri); return true;
  } catch { return false; }
}

export class BrowserAudio {
  constructor(env = globalThis, log = () => {}, onActivity = () => {}) {
    this.env = env; this.log = log; this.onActivity = onActivity;
    this.Recognition = env.SpeechRecognition || env.webkitSpeechRecognition;
    this.active = false; this.poisoned = false;
    this.voiceURIs = { 'cs-CZ': '', 'it-IT': '' };
    this.rate = 0.9;
    this.pitch = 1;
    this.volume = 1;
    this.session = null;
  }
  voices() { return this.env.speechSynthesis?.getVoices() || []; }
  beginSession(languages = ['cs-CZ', 'it-IT']) {
    if (this.session) return;
    const voices = this.voices(), selected = {};
    for (const lang of languages) {
      selected[lang] = selectVoice(voices, lang, this.voiceURIs[lang]);
    }
    this.session = { voices: selected, rate: this.rate, pitch: this.pitch, volume: this.volume };
    this.log('voices.locked', { voices: Object.fromEntries(Object.entries(selected).map(([lang, voice]) => [lang, voice ? { name: voice.name, voiceURI: voice.voiceURI, lang: voice.lang } : { name: 'systémový výchozí', lang }])), rate: this.rate, pitch: this.pitch, volume: this.volume });
  }
  endSession() { this.session = null; }
  speak(text, lang, signal) {
    if (signal?.aborted) return Promise.reject(abortError());
    if (!this.env.speechSynthesis || !this.env.SpeechSynthesisUtterance) return Promise.reject(audioError('syntéza není dostupná'));
    if (this.active) return Promise.reject(audioError('mikrofon stále běží'));
    return new Promise((resolve, reject) => {
      const utterance = new this.env.SpeechSynthesisUtterance(text);
      if (!this.session) this.beginSession([lang]);
      const settings = this.session;
      const voice = settings.voices[lang];
      // An empty/late voice list must not block speech. Let the browser use lang.
      utterance.lang = lang; utterance.voice = voice || null;
      utterance.rate = settings.rate; utterance.pitch = settings.pitch; utterance.volume = settings.volume;
      let done = false;
      const finish = (error) => {
        if (done) return; done = true;
        clearTimeout(timer); signal?.removeEventListener('abort', abort);
        utterance.onend = utterance.onerror = utterance.onstart = null;
        this.utterance = null;
        this.log('tts.end', { lang, error: error?.code || error?.name || null });
        error ? reject(error) : resolve();
      };
      const abort = () => { finish(abortError()); this.env.speechSynthesis.cancel(); };
      const timer = setTimeout(() => { finish(audioError('speech-timeout')); this.env.speechSynthesis.cancel(); }, 20000);
      utterance.onstart = () => this.log('tts.start', { lang, voice: utterance.voice?.name || 'systémový' });
      utterance.onend = () => finish();
      utterance.onerror = event => finish(audioError(event.error));
      signal?.addEventListener('abort', abort, { once: true });
      this.utterance = utterance; // Safari needs a live reference throughout the utterance.
      this.log('tts.request', { lang, text });
      try { this.env.speechSynthesis.speak(utterance); } catch (error) { finish(error); }
    });
  }
  listen(lang, duration, signal) {
    if (signal?.aborted) return Promise.reject(abortError());
    if (!this.Recognition) return Promise.reject(audioError('rozpoznávání není dostupné'));
    if (this.poisoned) return Promise.reject(audioError('recognition-end-timeout'));
    if (this.active) return Promise.reject(audioError('souběžný mikrofon'));
    if (!this.env.isSecureContext) return Promise.reject(audioError('je vyžadováno HTTPS nebo localhost'));
    return new Promise((resolve, reject) => {
      const recognition = new this.Recognition();
      recognition.lang = lang; recognition.continuous = false;
      recognition.interimResults = false; recognition.maxAlternatives = 3;
      let result = [], failure = null, done = false, closing = false;
      let windowTimer, endTimer;
      this.active = true;
      const finish = () => {
        if (done) return; done = true;
        clearTimeout(startTimer); clearTimeout(windowTimer); clearTimeout(endTimer);
        signal?.removeEventListener('abort', abort);
        for (const name of ['onstart', 'onend', 'onerror', 'onresult', 'onaudiostart', 'onaudioend', 'onspeechstart', 'onspeechend', 'onnomatch']) recognition[name] = null;
        this.active = false; this.onActivity({ listening: false, lang });
        failure ? reject(failure) : resolve(result);
      };
      const close = (aborting = false) => {
        if (closing || done) return; closing = true;
        clearTimeout(windowTimer); clearTimeout(startTimer);
        endTimer = setTimeout(() => {
          this.poisoned = true;
          this.log('stt.missing-end', { lang });
          try { recognition.abort(); } catch { /* Already stopped. */ }
          failure = audioError('recognition-end-timeout'); finish();
        }, 2500);
        try { aborting ? recognition.abort() : recognition.stop(); }
        catch (error) { this.log('stt.stop-error', { name: error.name }); }
      };
      const abort = () => { failure = abortError(); close(true); };
      const startTimer = setTimeout(() => {
        failure = audioError('recognition-start-timeout'); close(true);
      }, 10000);
      recognition.onstart = () => {
        clearTimeout(startTimer);
        if (closing) return;
        this.log('stt.start', { lang }); this.onActivity({ listening: true, lang });
        windowTimer = setTimeout(() => close(), duration);
      };
      recognition.onspeechstart = () => {
        this.log('stt.speechstart', { lang });
        // Allow a phrase that began near the end of the listening window to finish.
        if (!closing) { clearTimeout(windowTimer); windowTimer = setTimeout(() => close(), 8000); }
      };
      recognition.onspeechend = () => this.log('stt.speechend', { lang });
      recognition.onaudiostart = () => this.log('stt.audiostart', { lang });
      recognition.onaudioend = () => this.log('stt.audioend', { lang });
      recognition.onnomatch = () => { this.log('stt.nomatch', { lang }); close(); };
      recognition.onresult = event => {
        if (signal?.aborted || done) return;
        const row = event.results[event.resultIndex ?? 0];
        if (!row?.isFinal) return;
        result = Array.from(row, item => item.transcript.trim()).filter(Boolean);
        this.log('stt.result', { lang, alternatives: result }); close();
      };
      recognition.onerror = event => {
        this.log('stt.error', { lang, error: event.error });
        if (event.error !== 'no-speech' && !(event.error === 'aborted' && closing)) failure = audioError(event.error);
        close(true);
      };
      recognition.onend = () => { this.log('stt.end', { lang }); finish(); };
      signal?.addEventListener('abort', abort, { once: true });
      this.log('stt.request', { lang, duration });
      try { recognition.start(); } catch (error) { failure = audioError(error.name); finish(); }
    });
  }
}
