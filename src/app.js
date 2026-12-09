import { words } from './words.js';
import { Lesson, delay, commandFor } from './core.js';
import { BrowserAudio, selectVoice, loadVoicePreferences, saveVoicePreference } from './speech.js';

const $ = id => document.getElementById(id);
const entries = [];
function log(event, detail = {}) {
  entries.push({ time: new Date().toISOString(), event, ...detail });
  if (entries.length > 500) entries.shift();
  $('log').textContent = entries.slice(-70).map(e => `${e.time.slice(11, 23)} ${e.event} ${JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => !['time', 'event'].includes(k))))}`).join('\n');
  $('log').scrollTop = $('log').scrollHeight;
}
let mic = { listening: false, lang: '' };
let toneContext = null;
function unlockTone() {
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    toneContext ||= new Context();
    void toneContext.resume().catch(error => log('tone.error', { name: error.name }));
  } catch (error) { log('tone.error', { name: error.name }); }
}
function readyTone(lang) {
  if (toneContext?.state !== 'running') { log('tone.unavailable'); return; }
  try {
    const oscillator = toneContext.createOscillator(), gain = toneContext.createGain();
    const now = toneContext.currentTime;
    oscillator.frequency.value = lang === 'cs-CZ' ? 440 : 740;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(0.06, now + 0.01);
    gain.gain.linearRampToValueAtTime(0, now + 0.09);
    oscillator.connect(gain); gain.connect(toneContext.destination);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    oscillator.start(now); oscillator.stop(now + 0.1);
  } catch (error) { log('tone.error', { name: error.name }); }
}
const audio = new BrowserAudio(window, log, activity => { mic = activity; renderMic(); if (mic.listening) readyTone(mic.lang); });
let voiceStorage = null;
try { voiceStorage = window.localStorage; } catch { /* Private or restricted browser storage. */ }
audio.voiceURIs = loadVoicePreferences(voiceStorage);
let testController = null;
let wake = null, wakeWanted = false, wakePending = false, wakeRevision = 0;
const runningStates = ['preparing', 'speaking', 'answer', 'paused'];
const supported = Boolean(window.isSecureContext && audio.Recognition && window.speechSynthesis && window.SpeechSynthesisUtterance);
function renderMic() {
  $('orb').classList.toggle('listening', mic.listening);
  $('mic-note').textContent = mic.listening ? `Mikrofon zapnutý · ${mic.lang === 'cs-CZ' ? 'čeština' : 'italština'}` : 'Mikrofon je vypnutý';
}
async function setWake(wanted) {
  if (wakeWanted !== wanted) { wakeWanted = wanted; wakeRevision++; }
  if (!wanted) {
    if (wake) { const held = wake; wake = null; try { await held.release(); } catch { /* Already released. */ } }
    $('wake-status').textContent = 'Displej: výuka neběží'; return;
  }
  if (!navigator.wakeLock) { $('wake-status').textContent = 'Displej: udržování není podporováno'; return; }
  if (wake || wakePending || document.hidden) return;
  const revision = wakeRevision;
  wakePending = true;
  try {
    const sentinel = await navigator.wakeLock.request('screen');
    if (!wakeWanted || document.hidden || revision !== wakeRevision) { await sentinel.release(); return; }
    wake = sentinel; log('wake.acquired'); $('wake-status').textContent = 'Displej zůstává aktivní';
    sentinel.addEventListener('release', () => {
      if (wake === sentinel) { wake = null; $('wake-status').textContent = 'Displej: systém uvolnil zámek'; }
      log('wake.released');
    });
  } catch (error) { log('wake.error', { name: error.name }); $('wake-status').textContent = 'Displej: systém nepovolil zámek'; }
  finally { wakePending = false; }
}
function render(s) {
  const running = runningStates.includes(s.state);
  const terminal = ['idle', 'stopped', 'finished'].includes(s.state);
  $('progress').value = s.completed;
  $('position').textContent = terminal && s.state !== 'finished' ? '20 výrazů' : `${Math.min(s.index + 1, s.total)} / ${s.total}`;
  const labels = {
    idle: ['CHVILKA PRO VAŠI ITALŠTINU', 'Připraveno, až budete vy.', 'Klepněte na Spustit výuku a povolte mikrofon.'],
    preparing: ['PŘIPRAVUJI VÝUKU', s.word?.cs, 'Připravuji hlasové služby…'],
    speaking: ['POSLOUCHEJTE', s.word?.cs || 'Výborně.', 'Přehrávám. Začněte mluvit až po zapnutí mikrofonu.'],
    answer: ['ODPOVĚZTE ITALSKY · 8 SEKUND', s.word?.cs, 'Po zapnutí mikrofonu řekněte italský překlad.'],
    paused: ['PAUZA · POSLOUCHÁM ČESKY', 'Nikam nespěcháme.', 'Řekněte „Pokračovat“ nebo „Ukončit výuku“.'],
    blocked: ['VÝUKA JE PŘERUŠENA', 'Potřebujeme malou pauzu.', 'Po vyřešení problému klepněte na Pokračovat.'],
    stopped: ['VÝUKA UKONČENA', 'Zase brzy. A presto!', 'Můžete začít znovu od prvního slovíčka.'],
    finished: ['20 Z 20 · HOTOVO', 'Bravissimo!', 'Procvičili jste celou sadu. Dáte si ji ještě jednou?']
  };
  const [phase, title, status] = labels[s.state];
  $('phase').textContent = phase; $('lesson-title').textContent = title; $('status').textContent = status;
  $('heard').textContent = s.heard ? `Slyším: „${s.heard}“` : 'Váš přepis se objeví tady.';
  $('feedback').textContent = s.state === 'blocked' ? '' : s.feedback;
  $('issue').hidden = s.state !== 'blocked' && supported;
  $('issue').textContent = !supported ? 'Pro hlasovou výuku potřebujete HTTPS (na počítači localhost) a prohlížeč s rozpoznáváním řeči i hlasovou syntézou. Otevřete diagnostiku.' : s.feedback;
  $('start').hidden = !terminal; $('start').disabled = !supported || Boolean(testController);
  $('start').firstChild.textContent = s.state === 'finished' ? 'Procvičit znovu ' : 'Spustit výuku ';
  $('resume').hidden = !(s.paused || s.state === 'blocked'); $('resume').disabled = !supported || Boolean(testController);
  $('pause').hidden = !running || s.paused;
  $('stop').hidden = terminal;
  $('voice-cs').disabled = $('voice-it').disabled = Boolean(audio.session) || Boolean(testController);
  void setWake(running);
}
const lesson = new Lesson({ words, audio, onChange: render, log });
$('start').addEventListener('click', () => { unlockTone(); if (!testController) void lesson.start(); });
$('pause').addEventListener('click', () => void lesson.pause());
$('resume').addEventListener('click', () => { unlockTone(); if (!testController) void lesson.resume(); });
$('stop').addEventListener('click', () => lesson.stop());

function capabilities() {
  return {
    'Zabezpečení': window.isSecureContext ? 'HTTPS / localhost ✓' : 'Nezabezpečeno',
    'Rozpoznávání řeči': audio.Recognition ? (window.SpeechRecognition ? 'SpeechRecognition' : 'webkitSpeechRecognition') : 'Nepodporováno',
    'Hlasová syntéza': window.speechSynthesis ? 'Dostupná' : 'Nepodporována',
    'Udržování displeje': navigator.wakeLock ? 'API dostupné; nutný test' : 'Nepodporováno',
    'Zobrazení': navigator.standalone || matchMedia('(display-mode: standalone)').matches ? 'Aplikace z plochy' : 'Prohlížeč',
    'Připojení': navigator.onLine ? 'Online (služba neověřena)' : 'Offline'
  };
}
function renderCapabilities() {
  $('capabilities').replaceChildren();
  for (const [label, value] of Object.entries(capabilities())) {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = value; row.append(dt, dd); $('capabilities').append(row);
  }
  $('connection').textContent = navigator.onLine ? 'Online' : 'Offline · hlas nemusí fungovat';
}
function renderVoices() {
  const all = audio.voices();
  for (const [id, lang] of [['voice-cs', 'cs-CZ'], ['voice-it', 'it-IT']]) {
    const select = $(id), previous = audio.voiceURIs[lang];
    select.replaceChildren(new Option('Automatický výběr', ''));
    for (const voice of all.filter(v => v.lang.toLowerCase().slice(0, 2) === lang.slice(0, 2))) select.add(new Option(`${voice.name} (${voice.lang})${voice.localService ? ' · místní' : ''}`, voice.voiceURI));
    if (previous && ![...select.options].some(o => o.value === previous)) select.add(new Option('Uložený hlas není dostupný – použije se výchozí', previous));
    select.value = previous;
    audio.voiceURIs[lang] = select.value;
  }
  renderVoiceSelection();
  log('voices.loaded', { total: all.length, cs: all.filter(v => v.lang.startsWith('cs')).length, it: all.filter(v => v.lang.startsWith('it')).length });
}
function renderVoiceSelection() {
  const selected = ['cs-CZ', 'it-IT'].map(lang => {
    const voice = audio.session ? audio.session.voices[lang] : selectVoice(audio.voices(), lang, audio.voiceURIs[lang]);
    return `${lang === 'cs-CZ' ? 'Čeština' : 'Italština'}: ${voice?.name || 'systémový výchozí hlas podle jazyka'}`;
  });
  $('voice-warning').textContent = `${selected.join(' · ')}. Čeština používá stejný automatický výběr jako verze 0.1.0. Ruční volba má přednost. Chybějící hlas ani nerozpoznané pohlaví spuštění neblokují; použije se výchozí hlas daného jazyka. Vybraný hlas a tempo se během výuky nemění.`;
}
for (const [id, lang] of [['voice-cs', 'cs-CZ'], ['voice-it', 'it-IT']]) $(id).addEventListener('change', event => {
  audio.voiceURIs[lang] = event.target.value;
  const saved = saveVoicePreference(voiceStorage, lang, event.target.value);
  $('voice-save-status').textContent = saved ? 'Výběr hlasu je uložený pro příští otevření v tomto prohlížeči.' : 'Prohlížeč nepovolil uložení. Výběr platí pro tuto otevřenou stránku.';
  renderVoiceSelection();
});
window.speechSynthesis?.addEventListener('voiceschanged', renderVoices);

function testStatus(message) { $('test-status').textContent = message; log('test.status', { message }); }
async function runTest(type) {
  if (testController) return;
  lesson.stop();
  const controller = new AbortController(); testController = controller;
  const signal = controller.signal;
  document.querySelectorAll('[data-test]').forEach(button => { button.disabled = true; });
  $('cancel-test').disabled = false; render(lesson.snapshot());
  try {
    if (lesson.task) await lesson.task;
    signal.throwIfAborted();
    if (type.startsWith('tts')) {
      const cs = type === 'tts-cs';
      audio.beginSession([cs ? 'cs-CZ' : 'it-IT']);
      testStatus(`Přehrávám ${cs ? 'češtinu' : 'italštinu'}…`);
      await audio.speak(cs ? 'Dobrý den. Vítejte ve výuce italštiny.' : 'Buongiorno. Ciao, grazie, acqua, caffè.', cs ? 'cs-CZ' : 'it-IT', signal);
      testStatus('Přehrávání dokončeno podle prohlížeče. Zkontrolujte, že byl hlas slyšet a měl správný jazyk.');
    } else if (type === 'sequence') {
      audio.beginSession(['cs-CZ']);
      const results = [];
      for (const [lang, text] of [['cs-CZ', 'Řekněte: Zopakuj otázku.'], ['it-IT', 'Řekněte italsky: ciao.'], ['cs-CZ', 'Řekněte: Pokračovat.']]) {
        testStatus(`${results.length + 1}/3 · ${text} Počkejte na zapnutí mikrofonu.`);
        await audio.speak(text, 'cs-CZ', signal); await delay(350, signal);
        const result = await audio.listen(lang, 8000, signal);
        results.push({ lang, transcript: result[0] || '', expected: results.length === 0 ? 'Zopakuj otázku' : results.length === 1 ? 'ciao' : 'Pokračovat' });
        await delay(600, signal);
      }
      log('test.sequence.complete', { results });
      testStatus(`Tři poslechy dokončeny bez dalšího dotyku: ${results.map(r => `${r.lang}: „${r.transcript || '(ticho)'}“`).join(' / ')}. Porovnejte přepisy se zadáním; dokončený poslech sám nepotvrzuje správné rozpoznání.`);
    } else {
      const cs = type === 'stt-cs';
      testStatus(cs ? 'Po zapnutí mikrofonu řekněte „Nevím“ nebo jiný český příkaz.' : 'Po zapnutí mikrofonu řekněte „ciao“ nebo „grazie“.');
      const result = await audio.listen(cs ? 'cs-CZ' : 'it-IT', 8000, signal);
      testStatus(result.length ? `Přepis: „${result[0]}“${cs ? ` · příkaz: ${commandFor(result[0]) ? 'rozpoznán' : 'nerozpoznán'}` : ''}` : 'Poslech skončil bez přepisu. Zkuste znovu a sledujte události start / error / end.');
    }
  } catch (error) {
    testStatus(error.name === 'AbortError' ? 'Test zastaven.' : error.message);
    log('test.error', { code: error.code || error.name });
  } finally {
    audio.endSession();
    testController = null;
    document.querySelectorAll('[data-test]').forEach(button => { button.disabled = false; });
    $('cancel-test').disabled = true; render(lesson.snapshot());
  }
}
document.querySelectorAll('[data-test]').forEach(button => button.addEventListener('click', () => { unlockTone(); void runTest(button.dataset.test); }));
$('cancel-test').addEventListener('click', () => testController?.abort());
$('clear-log').addEventListener('click', () => { entries.length = 0; $('log').textContent = 'Záznam vymazán.'; });
$('export').addEventListener('click', () => {
  const report = { version: '0.2.1', exportedAt: new Date().toISOString(), userAgent: navigator.userAgent,
    capabilities: capabilities(), visibility: document.visibilityState, microphone: mic, lesson: lesson.snapshot(),
    voices: audio.voices().map(v => ({ name: v.name, lang: v.lang, localService: v.localService })), events: entries };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `diagnostika-italstina-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
});
for (const word of words) {
  const row = document.createElement('div'), cs = document.createElement('dt'), it = document.createElement('dd');
  cs.textContent = word.cs; it.textContent = word.it; it.lang = 'it'; row.append(cs, it); $('word-list').append(row);
}
function background() {
  log('page.background'); testController?.abort();
  if (runningStates.includes(lesson.state)) lesson.suspend('Aplikace byla na pozadí nebo se telefon zamkl. Pro obnovení klepněte na Pokračovat.');
  void setWake(false);
}
document.addEventListener('visibilitychange', () => {
  log('page.visibility', { state: document.visibilityState });
  if (document.hidden) background();
  else renderCapabilities();
});
window.addEventListener('pagehide', background);
window.addEventListener('pageshow', renderCapabilities);
window.addEventListener('online', renderCapabilities); window.addEventListener('offline', renderCapabilities);
renderCapabilities(); renderVoices();
$('voice-save-status').textContent = voiceStorage ? 'Ruční výběr se ukládá pro příští otevření v tomto prohlížeči.' : 'Úložiště není dostupné. Výběr hlasu platí jen pro tuto stránku.';
render(lesson.snapshot()); log('app.ready', { version: '0.2.1' });

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js').then(async registration => {
    await navigator.serviceWorker.ready;
    $('sw-status').textContent = 'Offline rozhraní je připraveno. Rozpoznávání řeči může nadále vyžadovat internet.';
    log('sw.ready', { scope: registration.scope });
    const waiting = () => { if (registration.waiting) $('sw-status').textContent = 'Je připravena aktualizace. Ukončete výuku, zavřete všechny karty aplikace i aplikaci z plochy a znovu ji otevřete.'; };
    waiting(); registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', waiting));
  }).catch(error => { log('sw.error', { message: error.message }); $('sw-status').textContent = 'Offline mezipaměť se nepodařilo připravit. Zkuste stránku znovu načíst online.'; });
} else $('sw-status').textContent = 'Offline režim vyžaduje podporu Service Worker a HTTPS nebo localhost.';
