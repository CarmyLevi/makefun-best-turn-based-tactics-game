// Procedural WebAudio sound for Ember Banner: short synthesized cues for
// moving, striking, missing, healing and levelling. No audio files, no
// network; the context starts on the first user gesture.

let ctx = null;
let muted = false;

function ensureCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'square', gain = 0.08, slide = 0) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ac.currentTime + dur);
  amp.gain.setValueAtTime(gain, ac.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + dur);
}

function noise(dur, gain = 0.06, freq = 900) {
  const ac = ensureCtx();
  if (!ac || muted) return;
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.value = gain;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start();
}

export const sfx = {
  select() { tone(660, 0.06, 'triangle', 0.05); },
  move() { tone(220, 0.09, 'sine', 0.05, 120); noise(0.06, 0.03, 500); },
  hit() { noise(0.12, 0.1, 1400); tone(160, 0.1, 'square', 0.06, -60); },
  crit() { tone(880, 0.16, 'sawtooth', 0.09, -400); noise(0.18, 0.12, 2000); },
  miss() { tone(520, 0.12, 'sine', 0.05, -260); },
  heal() { tone(523, 0.12, 'sine', 0.06); setTimeout(() => tone(784, 0.16, 'sine', 0.06), 80); },
  level() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.14, 'triangle', 0.07), i * 90)); },
  death() { tone(200, 0.3, 'sawtooth', 0.07, -140); },
  victory() { [392, 523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.08), i * 120)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.08), i * 140)); },
  phase() { tone(440, 0.1, 'triangle', 0.06); setTimeout(() => tone(554, 0.12, 'triangle', 0.06), 90); },
  skill() { tone(740, 0.09, 'triangle', 0.07, 240); setTimeout(() => tone(1108, 0.12, 'sine', 0.06), 70); },
  seize() { [659, 880, 1318].forEach((f, i) => setTimeout(() => tone(f, 0.15, 'triangle', 0.07), i * 80)); },
  toggleMute() { muted = !muted; return muted; },
  get muted() { return muted; },
};
