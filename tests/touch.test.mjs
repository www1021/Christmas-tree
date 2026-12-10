import test from 'node:test';
import assert from 'node:assert/strict';
import { clampZoom, pinchDistance, zoomFromPinch, swipePage } from '../touch-gestures.js';

test('pinch distance measures the gap between two fingers', () => {
  assert.equal(pinchDistance({x: 0, y: 0}, {x: 3, y: 4}), 5);
});

test('spreading fingers zooms closer, pinching zooms out', () => {
  const close = zoomFromPinch(100, 18, 200, 12, 22);
  const far = zoomFromPinch(200, 18, 100, 12, 22);
  assert.ok(close < 18 && close >= 12);
  assert.ok(far > 18 && far <= 22);
});

test('pinch zoom respects the camera distance bounds', () => {
  assert.equal(zoomFromPinch(100, 18, 10000, 12, 22), 12);
  assert.equal(zoomFromPinch(10000, 18, 100, 12, 22), 22);
});

test('invalid pinch distances keep the current zoom', () => {
  assert.equal(zoomFromPinch(0, 18, 100, 12, 22), 18);
  assert.equal(zoomFromPinch(100, 18, 0, 12, 22), 18);
});

test('clampZoom keeps values within range', () => {
  assert.equal(clampZoom(5, 12, 22), 12);
  assert.equal(clampZoom(30, 12, 22), 22);
  assert.equal(clampZoom(17, 12, 22), 17);
});

test('swipe left turns to next page, right to previous', () => {
  assert.equal(swipePage({x: 200, y: 100}, {x: 100, y: 105}), 1);
  assert.equal(swipePage({x: 100, y: 100}, {x: 200, y: 105}), -1);
});

test('short or mostly vertical drags do not turn pages', () => {
  assert.equal(swipePage({x: 200, y: 100}, {x: 180, y: 100}), 0);
  assert.equal(swipePage({x: 200, y: 100}, {x: 160, y: 160}), 0);
});
