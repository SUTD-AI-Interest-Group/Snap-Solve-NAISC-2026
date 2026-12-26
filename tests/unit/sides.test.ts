import { describe, it, expect } from 'vitest';
import { SIDE_WIDTH, mergeSides, sideStart, uncrop } from '../../src/lib/vision/sides';
import type { DetectedHand } from '../../src/lib/vision/types';

function hand(x: number): DetectedHand {
  return { landmarks: Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 })), confidence: 1 };
}
const xs = (hands: DetectedHand[]) => hands.map((h) => h.landmarks[0].x);

describe('sides', () => {
  it('maps both crops back onto the whole frame', () => {
    expect(xs([uncrop(hand(0), 0), uncrop(hand(1), 1)])).toEqual([0, 1]);
    expect(uncrop(hand(0.5), 1).landmarks[0].x).toBeCloseTo(sideStart(1) + SIDE_WIDTH / 2);
  });

  it('counts a hand seen by both sides once, from the side it is on', () => {
    expect(xs(mergeSides([hand(0.2), hand(0.49)], [hand(0.495)]))).toEqual([0.2, 0.49]);
    expect(xs(mergeSides([hand(0.51)], [hand(0.515), hand(0.8)]))).toEqual([0.515, 0.8]);
  });

  it('keeps a middle hand that only one side saw', () => {
    expect(xs(mergeSides([hand(0.52)], []))).toEqual([0.52]);
    expect(xs(mergeSides([], [hand(0.48)]))).toEqual([0.48]);
  });
});
