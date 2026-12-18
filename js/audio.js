// Sons synthétisés (aucun fichier audio) + voix du croupier via speechSynthesis.
let ctx = null;
let enabled = true;
let voiceOn = true;
let frVoice = null;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noise(dur, { freq = 2000, q = 1, gain = 0.4, type = 'bandpass', decay = 0.05 } = {}) {
  const a = ac(); if (!a || !enabled) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (a.sampleRate * decay));
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = a.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

function tone(freq, start, dur, { type = 'square', gain = 0.12, slide = 0 } = {}) {
  const a = ac(); if (!a || !enabled) return;
  const t = a.currentTime + start;
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

let lastClack = 0;
export const sfx = {
  unlock() { ac(); },
  setEnabled(v) { enabled = v; },
  get enabled() { return enabled; },
  clack(v) {
    const now = performance.now();
    if (now - lastClack < 30) return;
    lastClack = now;
    noise(0.08, { freq: 2600 + Math.random() * 1800, q: 4, gain: 0.25 + v * 0.6, decay: 0.012 });
  },
  rattle(v) { noise(0.05, { freq: 3500 + Math.random() * 2000, q: 6, gain: 0.15 + v * 0.3, decay: 0.008 }); },
  whoosh() { noise(0.35, { freq: 800, q: 0.7, gain: 0.25, type: 'lowpass', decay: 0.15 }); },
  double() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.22, { type: 'square', gain: 0.09 })); },
  win() { [392, 523].forEach((f, i) => tone(f, i * 0.1, 0.2, { type: 'triangle', gain: 0.16 })); },
  fail() { [392, 370, 349, 311].forEach((f, i) => tone(f, i * 0.28, i === 3 ? 0.9 : 0.3, { type: 'sawtooth', gain: 0.07, slide: i === 3 ? -40 : 0 })); },
  flush() { noise(1.4, { freq: 500, q: 0.5, gain: 0.35, type: 'lowpass', decay: 0.6 }); },
  king() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.25, { type: 'square', gain: 0.08 })); },
};

// ---------- Voix ----------
export const voice = {
  setEnabled(v) { voiceOn = v; if (!v) window.speechSynthesis?.cancel(); },
  get enabled() { return voiceOn; },
  /** Parle et renvoie une estimation de la durée (s) pour animer la bouche. */
  say(text) {
    const est = Math.min(6, 0.6 + text.length * 0.065);
    if (!voiceOn || !window.speechSynthesis) return est;
    try {
      const synth = window.speechSynthesis;
      if (!frVoice) {
        const vs = synth.getVoices();
        frVoice = vs.find((v) => /^fr(-|_)FR/i.test(v.lang)) || vs.find((v) => /^fr/i.test(v.lang)) || null;
      }
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'fr-FR';
      if (frVoice) u.voice = frVoice;
      u.pitch = 1.6; u.rate = 1.12; u.volume = 1;
      synth.speak(u);
    } catch { /* pas grave */ }
    return est;
  },
};
if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = () => { frVoice = null; };
