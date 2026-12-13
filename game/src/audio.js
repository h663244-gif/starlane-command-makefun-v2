// Procedural WebAudio sound: laser zaps, blade sweeps, shield hums, hack
// chirps and explosions, all synthesized — no audio files, no network.
// Browsers require a user gesture before audio, so the context is created
// lazily on the first click or keypress; screenshot scenes stay silent.

let ctx = null;
let muted = false;

export function unlockAudio() {
  if (ctx || muted) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    ctx = null;
  }
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

function tone(freqFrom, freqTo, seconds, type = 'sine', gainPeak = 0.12) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqFrom, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t + seconds);
  gain.gain.setValueAtTime(gainPeak, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + seconds + 0.02);
}

function noise(seconds, filterFreq, gainPeak = 0.2) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const buffer = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(filterFreq, t);
  filter.frequency.exponentialRampToValueAtTime(60, t + seconds);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainPeak, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(t);
}

export const sfx = {
  select() { tone(880, 1320, 0.07, 'sine', 0.05); },
  move() { tone(220, 330, 0.12, 'triangle', 0.06); },
  shoot() { tone(1600, 220, 0.16, 'sawtooth', 0.08); noise(0.08, 4000, 0.05); },
  blade() { noise(0.18, 6000, 0.1); tone(2400, 600, 0.18, 'triangle', 0.06); },
  hit() { noise(0.2, 1800, 0.16); tone(160, 60, 0.2, 'square', 0.08); },
  miss() { tone(700, 1400, 0.1, 'sine', 0.04); },
  explosion() { noise(0.7, 900, 0.3); tone(120, 30, 0.7, 'sine', 0.22); },
  hack() { tone(520, 1560, 0.14, 'square', 0.05); setTimeout(() => tone(1040, 2080, 0.12, 'square', 0.05), 90); },
  shield() { tone(440, 660, 0.25, 'sine', 0.08); tone(660, 990, 0.25, 'sine', 0.05); },
  overwatch() { tone(990, 990, 0.06, 'square', 0.05); },
  turn() { tone(523, 523, 0.1, 'triangle', 0.07); setTimeout(() => tone(784, 784, 0.14, 'triangle', 0.07), 110); },
  victory() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f, 0.3, 'triangle', 0.09), i * 140)); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, f * 0.94, 0.35, 'triangle', 0.09), i * 180)); },
};
