// Pure touch gesture helpers. Kept independent of DOM so they can be unit tested.
export function clampZoom(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function pinchDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Spreading fingers (larger distance) moves the camera closer.
export function zoomFromPinch(startDistance, startZ, distance, min, max) {
  if (!(startDistance > 0) || !(distance > 0)) return startZ;
  return clampZoom((startZ * startDistance) / distance, min, max);
}

// Returns 1 for next, -1 for previous, 0 for no page turn.
export function swipePage(start, end, threshold = 45) {
  const dx = end.x - start.x, dy = end.y - start.y;
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.2) return 0;
  return dx < 0 ? 1 : -1;
}
