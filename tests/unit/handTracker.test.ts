import { describe, it, expect } from 'vitest';
import { HandTracker } from '../../src/lib/gesture/handTracker';
import { pickSolveHand } from '../../src/lib/gesture/solveHand';
import type { DetectedHand, Hand, PinchKind } from '../../src/lib/vision/types';

const FRAME = 33;

/** An upright hand whose thumb and index tips are `gap` hand-lengths apart. */
function detected(x: number, gap = 1): DetectedHand {
  const lm = Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 }));
  lm[0].y = 0.7;
  lm[8].y = 0.5 - 0.2 * gap;
  return { landmarks: lm, confidence: 1 };
}

describe('HandTracker', () => {
  it('follows hands by position when the model changes their order', () => {
    const t = new HandTracker();
    const [a, b] = t.update([detected(0.2), detected(0.8)], 0, 1);
    const next = t.update([detected(0.8), detected(0.2)], FRAME, 1);
    expect(next.find((h) => h.id === a.id)?.landmarks[0].x).toBeCloseTo(0.2);
    expect(next.find((h) => h.id === b.id)?.landmarks[0].x).toBeCloseTo(0.8);
  });

  it('keeps a pinch through a short dropout, then lets the hand go', () => {
    const t = new HandTracker();
    let tMs = 0;
    for (; tMs < 5 * FRAME; tMs += FRAME) t.update([detected(0.3, 0.1)], tMs, 1);
    const [missing] = t.update([], tMs, 1);
    expect(missing.pinch).toBe('holding');
    const [back] = t.update([detected(0.32, 0.1)], tMs + FRAME, 1);
    expect(back).toMatchObject({ id: missing.id, pinch: 'holding' });
    expect(t.update([], tMs + 400, 1)).toEqual([]);
  });

  it('keeps the pointer within a third of a tile of a fast hand', () => {
    const t = new HandTracker();
    let worst = 0;
    // 40% of the screen in 400 ms, after resting.
    for (let tMs = -990; tMs <= 600; tMs += FRAME) {
      const x = 0.3 + 0.4 * Math.min(1, Math.max(0, tMs / 400));
      const [h] = t.update([detected(x)], tMs, 1);
      worst = Math.max(worst, Math.abs(x - h.landmarks[8].x));
    }
    expect(worst).toBeLessThan(0.127 / 3);
  });

  it('steadies a hand that is held still', () => {
    const t = new HandTracker();
    let worst = 0;
    for (let i = 0; i < 90; i++) {
      const [h] = t.update([detected(0.5 + (i % 2 ? 0.002 : -0.002))], i * FRAME, 1);
      if (i > 30) worst = Math.max(worst, Math.abs(h.landmarks[8].x - 0.5));
    }
    expect(worst).toBeLessThan(0.001);
  });
});

describe('pickSolveHand', () => {
  const hand = (id: number, x: number, pinch: PinchKind = 'idle'): Hand => ({
    ...detected(x),
    id,
    pinch
  });

  it('picks the hand nearest the board', () => {
    expect(pickSolveHand({ left: hand(1, 0.05), right: hand(2, 0.3) }, 0.25, 1)?.id).toBe(2);
  });

  it('stays with a hand that is dragging a piece away from the middle', () => {
    const hands = { left: hand(1, 0.08, 'holding'), right: hand(2, 0.3) };
    expect(pickSolveHand(hands, 0.25, 1)?.id).toBe(1);
  });

  it('uses the only hand, or none', () => {
    expect(pickSolveHand({ left: null, right: hand(2, 0.3) }, 0.25, 1)?.id).toBe(2);
    expect(pickSolveHand({ left: null, right: null }, 0.25, 1)).toBeNull();
  });
});
