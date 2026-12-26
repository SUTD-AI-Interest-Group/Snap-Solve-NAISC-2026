import type { DetectedHand } from './types';
import { LM } from './types';

/**
 * Each side of the camera picture is searched for hands on its own. The sides
 * overlap a little so a hand on the middle line is never cut in half.
 */
const OVERLAP = 0.04;
export const SIDE_WIDTH = 0.5 + OVERLAP;

/** Palms closer than this are one hand seen by both sides. */
const SAME_HAND = 0.05;

/** Where a side's crop begins, as a fraction of the frame. */
export function sideStart(side: number): number {
  return side === 0 ? 0 : 1 - SIDE_WIDTH;
}

/** Turn positions within a side's crop into positions in the whole frame. */
export function uncrop(h: DetectedHand, side: number): DetectedHand {
  return {
    ...h,
    landmarks: h.landmarks.map((p) => ({
      x: sideStart(side) + p.x * SIDE_WIDTH,
      y: p.y,
      z: p.z * SIDE_WIDTH
    }))
  };
}

/** Combine both sides, counting a hand in the overlap once. */
export function mergeSides(left: DetectedHand[], right: DetectedHand[]): DetectedHand[] {
  const palm = (h: DetectedHand) => h.landmarks[LM.MIDDLE_BASE];
  const same = (a: DetectedHand, b: DetectedHand) =>
    Math.hypot(palm(a).x - palm(b).x, palm(a).y - palm(b).y) < SAME_HAND;
  // Keep the view that shows more of the hand.
  const lefts = left.filter((l) => palm(l).x < 0.5 || !right.some((r) => same(l, r)));
  return [...lefts, ...right.filter((r) => !lefts.some((l) => same(l, r)))];
}
