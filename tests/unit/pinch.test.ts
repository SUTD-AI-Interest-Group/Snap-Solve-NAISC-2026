import { describe, it, expect } from 'vitest';
import {
  normalizedPinchDistance,
  advancePinchState,
  type PinchState
} from '../../src/lib/gesture/pinch';
import type { DetectedHand } from '../../src/lib/vision/types';

function hand(
  thumbTip: [number, number],
  indexTip: [number, number],
  wrist: [number, number] = [0.5, 0.9],
  indexBase: [number, number] = [0.5, 0.5]
): DetectedHand {
  const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  lm[0] = { x: wrist[0], y: wrist[1], z: 0 };
  lm[4] = { x: thumbTip[0], y: thumbTip[1], z: 0 };
  lm[5] = { x: indexBase[0], y: indexBase[1], z: 0 };
  lm[8] = { x: indexTip[0], y: indexTip[1], z: 0 };
  lm[17] = { ...lm[5] };
  return { landmarks: lm, confidence: 1 };
}

describe('normalizedPinchDistance', () => {
  it('returns small value when thumb and index touch', () => {
    expect(normalizedPinchDistance(hand([0.5, 0.5], [0.5, 0.5]), 1)).toBeCloseTo(0);
  });

  it('returns larger value when thumb and index are far apart', () => {
    expect(normalizedPinchDistance(hand([0.5, 0.3], [0.5, 0.7]), 1)).toBeGreaterThan(0.5);
  });

  it('is the same whichever way the hand is turned on a wide camera', () => {
    const aspect = 16 / 9;
    // Same hand in real proportions, upright and lying on its side.
    const upright = hand([0.5, 0.4], [0.5 + 0.1 / aspect, 0.4], [0.5, 0.9], [0.5, 0.6]);
    const sideways = hand([0.4, 0.5], [0.4, 0.6], [0.5, 0.5], [0.5 + 0.3 / aspect, 0.5]);

    expect(normalizedPinchDistance(upright, aspect)).toBeCloseTo(1 / 3);
    expect(normalizedPinchDistance(sideways, aspect)).toBeCloseTo(1 / 3);
  });

  it('uses palm width when the hand points at the camera', () => {
    const h = hand([0.5, 0.5], [0.5, 0.55], [0.5, 0.55], [0.5, 0.5]);
    h.landmarks[17] = { x: 0.65, y: 0.5, z: 0 };
    expect(normalizedPinchDistance(h, 1)).toBeLessThan(0.3);
  });
});

describe('advancePinchState', () => {
  const idle: PinchState = { kind: 'idle', heldMs: 0 };
  const holding: PinchState = { kind: 'holding', heldMs: 200, openMs: null };
  const run = (from: PinchState, distances: number[], dtMs = 33) =>
    distances.reduce((s, d) => advancePinchState(s, d, dtMs), from).kind;

  it('starts pinching when the fingers close', () => {
    expect(run(idle, [0.49])).toBe('pinching');
    expect(run(idle, [0.51])).toBe('idle');
  });

  it('holds on the third closed frame at 30 fps', () => {
    expect(run(idle, [0.2, 0.2])).toBe('pinching');
    expect(run(idle, [0.2, 0.2, 0.2])).toBe('holding');
  });

  it('ignores a single closed frame, even on a slow device', () => {
    expect(run(idle, [0.2, 0.9], 100)).toBe('idle');
  });

  it('keeps holding while the fingers are only slightly apart', () => {
    expect(run(holding, [0.6, 0.6, 0.6, 0.6])).toBe('holding');
  });

  it('releases once the fingers stay open', () => {
    expect(run(holding, [0.9, 0.9])).toBe('holding');
    expect(run(holding, [0.9, 0.9, 0.9])).toBe('idle');
  });

  it('keeps holding through a single bad frame, even on a slow device', () => {
    expect(run(holding, [0.9, 0.2, 0.9, 0.2], 100)).toBe('holding');
  });
});
