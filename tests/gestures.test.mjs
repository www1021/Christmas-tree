import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyHand, createGestureTracker, createHandActions, PAGE_SWIPE_FIRE, READING_SETTLE_MS } from '../hand-gestures.js';

// Landmarks are normalized image coordinates (y grows downward), aspect 1 keeps the
// aspect correction neutral so the numbers below can be read as plain distances.
const point = (x, y) => ({ x, y, z: 0 });

function makeHand(spec) {
  const landmarks = Array.from({ length: 21 }, () => point(0.5, 0.5));
  landmarks[0] = point(...spec.wrist);
  landmarks[4] = point(...spec.thumb);
  const fingers = [['index', 5], ['middle', 9], ['ring', 13], ['pinky', 17]];
  for (const [name, base] of fingers) {
    const [b, j, m, t] = spec[name];
    landmarks[base] = point(...b);
    landmarks[base + 1] = point(...j);
    landmarks[base + 2] = point(...m);
    landmarks[base + 3] = point(...t);
  }
  return landmarks;
}

const wrist = [0.5, 0.9];
const index = [[0.42, 0.62], [0.42, 0.52], [0.42, 0.45], [0.42, 0.38]];
const middle = [[0.5, 0.6], [0.5, 0.5], [0.5, 0.44], [0.5, 0.38]];
const ring = [[0.54, 0.61], [0.54, 0.51], [0.54, 0.45], [0.54, 0.39]];
const pinky = [[0.58, 0.62], [0.58, 0.52], [0.58, 0.46], [0.58, 0.4]];

const openHand = () => makeHand({ wrist, index, middle, ring, pinky, thumb: [0.3, 0.62] });
const farHand = () => makeHand({
  wrist: [0.5, 0.56],
  index: [[0.48, 0.523], [0.48, 0.518], [0.48, 0.515], [0.48, 0.512]],
  middle: [[0.5, 0.52], [0.5, 0.517], [0.5, 0.515], [0.5, 0.513]],
  ring: [[0.51, 0.521], [0.51, 0.518], [0.51, 0.516], [0.51, 0.514]],
  pinky: [[0.52, 0.523], [0.52, 0.52], [0.52, 0.518], [0.52, 0.516]],
  thumb: [0.49, 0.52],
});

test('an open hand reads as open', () => {
  const result = classifyHand(openHand(), undefined, 1);
  assert.equal(result.gesture, 'open');
});

test('a hand held too far from the camera is reported as far', () => {
  assert.equal(classifyHand(farHand(), undefined, 1).gesture, 'far');
});

test('curled fingers with a tucked thumb read as a fist', () => {
  const fist = makeHand({
    wrist,
    index: [[0.42, 0.62], [0.42, 0.55], [0.42, 0.6], [0.42, 0.66]],
    middle: [[0.5, 0.6], [0.5, 0.53], [0.5, 0.58], [0.5, 0.64]],
    ring: [[0.54, 0.61], [0.54, 0.54], [0.54, 0.59], [0.54, 0.65]],
    pinky: [[0.58, 0.62], [0.58, 0.55], [0.58, 0.6], [0.58, 0.66]],
    thumb: [0.45, 0.64],
  });
  assert.equal(classifyHand(fist, undefined, 1).gesture, 'fist');
});

test('thumb and index touching read as a pinch, inside a hysteresis band', () => {
  const touching = makeHand({ wrist, index, middle, ring, pinky, thumb: [0.42, 0.38] });
  assert.equal(classifyHand(touching, undefined, 1).gesture, 'pinch');

  // Gap of roughly 0.4 palm widths: above the 0.31 entry threshold, below the 0.48 exit one.
  const loose = makeHand({ wrist, index, middle, ring, pinky, thumb: [0.42, 0.26] });
  assert.equal(classifyHand(loose, undefined, 1, 'hover').gesture, 'open');
  assert.equal(classifyHand(loose, undefined, 1, 'pinch').gesture, 'pinch');
});

test('malformed landmarks are rejected instead of throwing', () => {
  assert.equal(classifyHand([], undefined, 1), null);
  assert.equal(classifyHand([{ x: NaN, y: 0 }], undefined, 1), null);
});

test('the tracker waits for the pinch confirmation delay before switching', () => {
  const tracker = createGestureTracker();
  const hand = makeHand({ wrist, index, middle, ring, pinky, thumb: [0.42, 0.38] });
  assert.equal(tracker.update(hand, undefined, 0, 1).gesture, 'none');
  assert.equal(tracker.update(hand, undefined, 100, 1).gesture, 'none');
  const settled = tracker.update(hand, undefined, 110, 1);
  assert.equal(settled.gesture, 'pinch');
  assert.equal(settled.changed, true);
});

test('the tracker holds the last gesture while the hand briefly leaves the frame', () => {
  const tracker = createGestureTracker();
  const hand = openHand();
  // Frame steps stay under the 180ms reacquisition window, as they do at ~18Hz.
  assert.equal(tracker.update(hand, undefined, 0, 1).gesture, 'none');
  assert.equal(tracker.update(hand, undefined, 60, 1).gesture, 'none');
  assert.equal(tracker.update(hand, undefined, 120, 1).gesture, 'none');
  assert.equal(tracker.update(hand, undefined, 180, 1).gesture, 'none');
  assert.equal(tracker.update(hand, undefined, 210, 1).gesture, 'open');
  const missing = tracker.update(undefined, undefined, 260, 1);
  assert.equal(missing.present, false);
  assert.equal(missing.held, true);
  assert.equal(missing.gesture, 'open');
  assert.equal(tracker.update(undefined, undefined, 500, 1).gesture, 'none');
});

const pinchAt = x => ({ present: true, gesture: 'pinch', x, changed: false });
const sweepAt = (x, gesture = 'open') => ({ present: true, gesture, x, changed: false });

test('sliding an open hand sideways turns one page per detent', () => {
  const actions = createHandActions();
  const settled = READING_SETTLE_MS + 20;
  assert.equal(actions.update(sweepAt(0.5), 'reading', 0), null);
  assert.equal(actions.update(sweepAt(0.5), 'reading', settled), null);
  assert.equal(actions.update(sweepAt(0.5 + PAGE_SWIPE_FIRE + 0.02), 'reading', settled + 60), 'next');
  assert.equal(actions.update(sweepAt(0.5 + PAGE_SWIPE_FIRE + 0.02), 'reading', settled + 120), null, 'holding still does not repeat');
  assert.equal(actions.update(sweepAt(0.5 + 2 * PAGE_SWIPE_FIRE + 0.04), 'reading', settled + 180), 'next', 'a longer slide keeps turning');
  assert.equal(actions.update(sweepAt(0.5 + PAGE_SWIPE_FIRE + 0.02), 'reading', settled + 240), 'previous', 'sliding back turns back');
});

test('no pinch is needed: the hand shape does not matter while reading', () => {
  const actions = createHandActions();
  const settled = READING_SETTLE_MS + 20;
  for (const gesture of ['open', 'hover', 'pinch']) {
    actions.reset();
    assert.equal(actions.update(sweepAt(0.4, gesture), 'reading', 0), null);
    assert.equal(actions.update(sweepAt(0.4 + PAGE_SWIPE_FIRE + 0.02, gesture), 'reading', settled + 60), 'next', `${gesture} should page`);
  }
});

test('a small slide does not turn the page', () => {
  const actions = createHandActions();
  const settled = READING_SETTLE_MS + 20;
  actions.update(sweepAt(0.5), 'reading', 0);
  actions.update(sweepAt(0.5 + PAGE_SWIPE_FIRE / 2), 'reading', settled);
  assert.equal(actions.dragProgress() > 0.4 && actions.dragProgress() < 1, true, 'progress reports the partial slide');
});

test('the hand settling after the photo opens never turns a page', () => {
  const actions = createHandActions();
  actions.update(sweepAt(0.4), 'reading', 0);
  // A large drift during the settle window is absorbed, not counted as a swipe.
  assert.equal(actions.update(sweepAt(0.62), 'reading', 120), null);
  assert.equal(actions.update(sweepAt(0.7), 'reading', READING_SETTLE_MS + 30), null);
  assert.equal(actions.update(sweepAt(0.7 + PAGE_SWIPE_FIRE + 0.02), 'reading', READING_SETTLE_MS + 100), 'next');
});

test('the anchor survives a brief dropout of the hand', () => {
  const actions = createHandActions();
  const settled = READING_SETTLE_MS + 20;
  actions.update(sweepAt(0.5), 'reading', 0);
  actions.update(sweepAt(0.5), 'reading', settled);
  assert.equal(actions.update({ present: false, gesture: 'open', x: 0.55, changed: false }, 'reading', settled + 60), null);
  assert.equal(actions.update(sweepAt(0.5 + PAGE_SWIPE_FIRE + 0.02), 'reading', settled + 120), 'next', 'travel measured from the original anchor');
});

test('a swipe after the grace window starts a fresh anchor', () => {
  const actions = createHandActions();
  const settled = READING_SETTLE_MS + 20;
  actions.update(sweepAt(0.5), 'reading', 0);
  actions.update(sweepAt(0.5), 'reading', settled);
  // Hand vanishes long enough to release the anchor.
  assert.equal(actions.update({ present: false, gesture: 'none', x: 0.5, changed: false }, 'reading', settled + 400), null);
  assert.equal(actions.update(sweepAt(0.55), 'reading', settled + 460), null, 're-anchored here, no travel yet');
  assert.equal(actions.update(sweepAt(0.55 + PAGE_SWIPE_FIRE + 0.02), 'reading', settled + 520), 'next');
});

test('a held fist closes the reader and a swipe never does', () => {
  const actions = createHandActions();
  const fist = { present: true, gesture: 'fist', x: 0.5, changed: true };
  assert.equal(actions.update(sweepAt(0.5), 'reading', 0), null);
  assert.equal(actions.update(fist, 'reading', 100), null);
  assert.equal(actions.update(fist, 'reading', 740), null);
  assert.equal(actions.update(fist, 'reading', 750), 'close');
});

test('open and fist switch modes only on a real transition', () => {
  const actions = createHandActions();
  const open = { present: true, gesture: 'open', x: 0.5, changed: true };
  const fist = { present: true, gesture: 'fist', x: 0.5, changed: true };
  assert.equal(actions.update(open, 'idle', 0), 'spread');
  assert.equal(actions.update({ ...open, changed: false }, 'idle', 30), null);
  assert.equal(actions.update(fist, 'idle', 60), 'gather');
});

test('one pinch selects once and does not repeat while held', () => {
  const actions = createHandActions();
  assert.equal(actions.update(pinchAt(0.5), 'idle', 0), 'select');
  assert.equal(actions.update(pinchAt(0.5), 'idle', 40), null);
  actions.update({ present: true, gesture: 'hover', x: 0.5, changed: true }, 'idle', 80);
  assert.equal(actions.update(pinchAt(0.5), 'idle', 120), 'select');
});

test('gestures are ignored while a transition is running', () => {
  const actions = createHandActions();
  const open = { present: true, gesture: 'open', x: 0.5, changed: true };
  assert.equal(actions.update(open, 'approach', 0), null);
  assert.equal(actions.update({ present: true, gesture: 'fist', x: 0.5, changed: true }, 'changing', 30), null);
});
