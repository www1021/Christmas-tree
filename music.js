// A slow winter waltz, synthesized in the browser: no audio files, no licensed
// recordings. Four layers — warm pad, soft bass, bell arpeggio, bell melody —
// scheduled ahead of time so the loop stays in time even when the tab is busy.
const TEMPO = 66;
const BEAT = 60 / TEMPO;
const BAR = BEAT * 3;
const LOOP_BARS = 16;

const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

// I – vi7 – IVmaj7 – Vsus4, twice, with a B section that leans on Bm7 and Am7.
const HARMONY = [
  { root: 43, pad: [55, 59, 62, 67] }, // G
  { root: 40, pad: [52, 55, 59, 62] }, // Em7
  { root: 36, pad: [48, 52, 55, 59] }, // Cmaj7
  { root: 38, pad: [50, 55, 57, 62] }, // Dsus4
  { root: 43, pad: [55, 59, 62, 67] }, // G
  { root: 35, pad: [47, 50, 54, 57] }, // Bm7
  { root: 36, pad: [48, 52, 55, 59] }, // Cmaj7
  { root: 45, pad: [45, 48, 52, 55] }, // Am7
  { root: 43, pad: [55, 59, 62, 67] },
  { root: 40, pad: [52, 55, 59, 62] },
  { root: 36, pad: [48, 52, 55, 59] },
  { root: 38, pad: [50, 55, 57, 62] },
  { root: 43, pad: [55, 59, 62, 67] },
  { root: 35, pad: [47, 50, 54, 57] },
  { root: 36, pad: [48, 52, 55, 59] },
  { root: 45, pad: [45, 48, 52, 55] },
];

// [beatInBar, midi, lengthInBeats]. The second half restates the tune an octave
// up and walks back down to D, so the loop turns over into G again.
const MELODY = [
  [[0, 74, 1.5], [1.5, 71, 1.5]],
  [[0, 76, 1], [1, 74, 1], [2, 71, 1]],
  [[0, 72, 1.5], [1.5, 76, 1.5]],
  [[0, 78, 1], [1, 74, 2]],
  [[0, 79, 1.5], [1.5, 78, 1.5]],
  [[0, 74, 1], [1, 71, 1], [2, 78, 1]],
  [[0, 76, 1], [1, 72, 1], [2, 76, 1]],
  [[0, 74, 1], [1, 72, 1], [2, 69, 1]],
  [[0, 86, 1.5], [1.5, 83, 1.5]],
  [[0, 88, 1], [1, 86, 1], [2, 83, 1]],
  [[0, 84, 1.5], [1.5, 88, 1.5]],
  [[0, 86, 1], [1, 83, 2]],
  [[0, 83, 1], [1, 79, 1], [2, 74, 1]],
  [[0, 78, 1], [1, 74, 2]],
  [[0, 76, 1], [1, 79, 1], [2, 83, 1]],
  [[0, 81, 1], [1, 78, 1], [2, 74, 1]],
];

// Six eighths per bar: four chord tones plus two passing taps.
const ARPEGGIO = [2, 3, 1, 3, 2, 1];

// Exposed so the score can be checked without an audio context.
export const SCORE = { tempo: TEMPO, beatsPerBar: 3, harmony: HARMONY, melody: MELODY };

function impulse(context, seconds = 2.6, decay = 2.4) {
  const rate = context.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = context.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return buffer;
}

export function createChristmasMusic() {
  // `enabled` is what the listener asked for; `on` is whether notes are being scheduled.
  // They differ while the tab is hidden, so coming back must not start music on its own.
  let context = null, bus = null, master = null, timer = 0, bar = 0, nextBar = 0, on = false, enabled = false;

  function build() {
    context = new (window.AudioContext || window.webkitAudioContext)();
    master = context.createGain();
    master.gain.value = 0;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 4;
    master.connect(limiter).connect(context.destination);

    bus = context.createGain();
    bus.gain.value = 1;
    bus.connect(master);
    // A generated room: long, soft tail so the bells sit back in the scene.
    const reverb = context.createConvolver();
    reverb.buffer = impulse(context);
    const wet = context.createGain();
    wet.gain.value = 0.42;
    bus.connect(reverb).connect(wet).connect(master);
  }

  function pad(notes, at, duration) {
    notes.forEach((midi, index) => {
      const oscillator = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      oscillator.type = index === 0 ? 'triangle' : 'sine';
      oscillator.frequency.value = hz(midi);
      oscillator.detune.value = index % 2 ? 5 : -5;
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.4;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.05, at + 0.9);
      gain.gain.linearRampToValueAtTime(0.04, at + duration * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration + 1.2);
      oscillator.connect(filter).connect(gain).connect(bus);
      oscillator.start(at);
      oscillator.stop(at + duration + 1.5);
    });
  }

  function bass(midi, at, duration) {
    const oscillator = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = hz(midi);
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.11, at + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(filter).connect(gain).connect(bus);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.1);
  }

  // A struck bell: a few inharmonic partials, each decaying faster than the last.
  function bell(midi, at, length, voice = 1) {
    const base = hz(midi);
    const lift = Math.max(0.45, 1 - (midi - 70) / 48); // keep the high register gentle
    const decay = 1.1 + length * 0.55;
    [[1, 1], [2, 0.34], [3.01, 0.13], [4.18, 0.06]].forEach(([ratio, level]) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = base * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.11 * level * lift * voice, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + decay / Math.sqrt(ratio));
      oscillator.connect(gain).connect(bus);
      oscillator.start(at);
      oscillator.stop(at + decay + 0.2);
    });
  }

  function schedule(from) {
    const index = bar % LOOP_BARS;
    const chord = HARMONY[index];
    pad(chord.pad, from, BAR);
    bass(chord.root, from, BAR * 0.92);
    ARPEGGIO.forEach((tone, step) => {
      // Held well below the melody so the tune stays on top of the shimmer.
      bell(chord.pad[tone] + 12, from + step * BEAT / 2, BEAT, 0.3);
    });
    MELODY[index].forEach(([offset, midi, length]) => {
      bell(midi, from + offset * BEAT, length * BEAT);
    });
  }

  function pump() {
    if (!on) return;
    while (nextBar < context.currentTime + 0.4) {
      schedule(nextBar);
      nextBar += BAR;
      bar += 1;
    }
  }

  async function start() {
    if (!context) build();
    await context.resume();
    // Some browsers keep the context suspended until the gesture has fully unwound.
    if (context.state !== 'running') {
      await new Promise(resolve => setTimeout(resolve, 90));
      await context.resume();
    }
    enabled = true;
    on = true;
    bar = 0;
    nextBar = context.currentTime + 0.15;
    pump();
    timer = setInterval(pump, 60);
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setValueAtTime(master.gain.value, context.currentTime);
    master.gain.linearRampToValueAtTime(0.95, context.currentTime + 1.8);
  }

  async function stop() {
    enabled = false;
    if (!context) return;
    on = false;
    clearInterval(timer);
    timer = 0;
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + 0.7);
    await new Promise(resolve => setTimeout(resolve, 780));
    if (!on) await context.suspend();
  }

  return {
    get playing() { return enabled; },
    async toggle() {
      if (enabled) { await stop(); return false; }
      await start();
      return true;
    },
    // Background tabs must not keep scheduling notes.
    pause() { if (!on) return; on = false; clearInterval(timer); timer = 0; context?.suspend(); },
    resume() {
      if (!context || !enabled || on) return;
      on = true;
      nextBar = context.currentTime + 0.15;
      context.resume();
      pump();
      timer = setInterval(pump, 60);
    },
  };
}
