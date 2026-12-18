// Table sounds, all synthesised: card snaps, flips, clash thuds, win and
// loss phrases, and a quiet felt-room pad under everything.

let ctx = null;
let master = null;
let padNodes = null;
export let soundOn = true;

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
  return ctx;
}

function tone(freq, { type = 'sine', at = 0, dur = 0.18, gain = 0.16, slide = 0 } = {}) {
  if (!soundOn || !ensureContext()) return;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(0, t0);
  amp.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst({ at = 0, dur = 0.09, gain = 0.12, freq = 1800 } = {}) {
  if (!soundOn || !ensureContext()) return;
  const t0 = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const amp = ctx.createGain();
  amp.gain.value = gain;
  source.connect(filter).connect(amp).connect(master);
  source.start(t0);
}

export const sfx = {
  deal() { noiseBurst({ dur: 0.07, freq: 2400, gain: 0.07 }); },
  pick() { tone(660, { type: 'triangle', dur: 0.08, gain: 0.08 }); },
  place() { noiseBurst({ dur: 0.06, freq: 900, gain: 0.16 }); tone(190, { type: 'triangle', dur: 0.1, gain: 0.12 }); },
  takeBack() { noiseBurst({ dur: 0.06, freq: 1500, gain: 0.08 }); },
  flip() { noiseBurst({ dur: 0.12, freq: 2800, gain: 0.1 }); },
  clashWin() { tone(523, { type: 'triangle', dur: 0.16, gain: 0.14 }); tone(784, { type: 'triangle', at: 0.07, dur: 0.2, gain: 0.14 }); },
  clashLose() { tone(220, { type: 'sawtooth', dur: 0.22, gain: 0.07, slide: -70 }); },
  hurt() { tone(110, { type: 'sine', dur: 0.3, gain: 0.22, slide: -40 }); noiseBurst({ dur: 0.14, freq: 420, gain: 0.12 }); },
  combo() { [659, 880, 1108].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.06, dur: 0.18, gain: 0.11 })); },
  redraw() { noiseBurst({ dur: 0.16, freq: 2000, gain: 0.09 }); },
  denied() { tone(160, { type: 'square', dur: 0.12, gain: 0.05 }); },
  victory() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.13, dur: 0.42, gain: 0.15 })); },
  defeat() { [392, 330, 262, 196].forEach((f, i) => tone(f, { type: 'triangle', at: i * 0.18, dur: 0.45, gain: 0.14 })); },
};

// A two-note breathing pad, started on the first user gesture.
export function startPad() {
  if (!soundOn || padNodes || !ensureContext()) return;
  const amp = ctx.createGain();
  amp.gain.value = 0.028;
  amp.connect(master);
  const oscs = [130.81, 196.0, 261.63].map((freq, i) => {
    const osc = ctx.createOscillator();
    osc.type = i === 2 ? 'triangle' : 'sine';
    osc.frequency.value = freq;
    const lfo = ctx.createOscillator();
    const lfoAmp = ctx.createGain();
    lfo.frequency.value = 0.07 + i * 0.03;
    lfoAmp.gain.value = 0.012;
    lfo.connect(lfoAmp).connect(amp.gain);
    osc.connect(amp);
    osc.start();
    lfo.start();
    return osc;
  });
  padNodes = { amp, oscs };
}

export function setSound(on) {
  soundOn = on;
  if (master) master.gain.value = on ? 0.5 : 0;
  if (on) startPad();
}
