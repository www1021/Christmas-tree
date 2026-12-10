import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCORE, createChristmasMusic } from '../music.js';

// A stand-in for Web Audio: enough surface to catch wiring mistakes without sound.
function mockAudio() {
  let oscillators = 0;
  const param = value => ({
    value,
    setValueAtTime() { return this; },
    linearRampToValueAtTime() { return this; },
    exponentialRampToValueAtTime() { return this; },
    cancelScheduledValues() { return this; },
  });
  const node = extra => ({ connect(target) { return target; }, disconnect() {}, ...extra });
  class MockContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.state = 'running';
      this.destination = node();
    }
    createGain() { return node({ gain: param(1) }); }
    createOscillator() {
      oscillators += 1;
      return node({ type: 'sine', frequency: param(440), detune: param(0), start() {}, stop() {} });
    }
    createBiquadFilter() { return node({ type: 'lowpass', frequency: param(350), Q: param(1) }); }
    createConvolver() { return node({ buffer: null }); }
    createDynamicsCompressor() { return node({ threshold: param(0), ratio: param(1), knee: param(0) }); }
    createBuffer(channels, length) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { getChannelData: index => data[index] };
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
  }
  return { MockContext, count: () => oscillators };
}

const G_MAJOR = [7, 9, 11, 0, 2, 4, 6];

test('the loop is sixteen bars for both harmony and melody', () => {
  assert.equal(SCORE.harmony.length, 16);
  assert.equal(SCORE.melody.length, 16);
});

test('every melody event sits inside its bar', () => {
  SCORE.melody.forEach((bar, index) => {
    bar.forEach(([offset, , length]) => {
      assert.ok(offset >= 0 && offset < SCORE.beatsPerBar, `bar ${index} offset ${offset}`);
      assert.ok(offset + length <= SCORE.beatsPerBar + 0.001, `bar ${index} overruns the bar`);
    });
  });
});

test('the melody stays in G major and in a comfortable bell register', () => {
  SCORE.melody.flat().forEach(([, midi]) => {
    assert.ok(midi >= 60 && midi <= 90, `midi ${midi} out of range`);
    assert.ok(G_MAJOR.includes(midi % 12), `midi ${midi} is outside G major`);
  });
});

test('bass roots stay in a low, playable octave', () => {
  SCORE.harmony.forEach(({ root }) => assert.ok(root >= 33 && root <= 47, `root ${root}`));
});

test('each bar has four pad voices on or above the bass', () => {
  SCORE.harmony.forEach(({ root, pad }) => {
    assert.equal(pad.length, 4);
    // The lowest pad voice may double the bass at the unison, never below it.
    pad.forEach(note => assert.ok(note >= root, 'pad voices never sit below the bass'));
  });
});

test('the loop turns over from D back to G', () => {
  const last = SCORE.melody[15].at(-1)[1];
  const first = SCORE.melody[0][0][1];
  assert.equal(last % 12, 2, 'ends on D, the dominant');
  assert.equal(first % 12, 2, 'opens on D as well, so the seam is smooth');
});

test('the engine builds a graph, schedules a bar and fades out on stop', async t => {
  const audio = mockAudio();
  globalThis.window = { AudioContext: audio.MockContext };
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    const engine = createChristmasMusic();
    assert.equal(engine.playing, false);
    assert.equal(await engine.toggle(), true, 'the first click starts the track');
    assert.equal(engine.playing, true);
    assert.ok(audio.count() > 20, `expected a full bar of voices, got ${audio.count()}`);

    const stopping = engine.toggle();
    t.mock.timers.tick(1000);
    assert.equal(await stopping, false, 'the second click fades out');
    assert.equal(engine.playing, false);

    // Returning to the tab after switching the music off must stay silent.
    engine.resume();
    assert.equal(engine.playing, false);
  } finally {
    delete globalThis.window;
  }
});
