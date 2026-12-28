import { describe, it, expect, vi } from 'vitest';
import { toFaces } from '../../src/lib/vision/faces';
import { SIDE_WIDTH, sideStart } from '../../src/lib/vision/sides';

vi.mock('../../src/lib/vision/tracking', () => ({ findFaces: vi.fn() }));
import { nextFaceCheck } from '../../src/lib/highlights/session';

/** A face in the middle of a crop, a fifth of its width across. */
const result = {
  faceLandmarks: [
    Array.from({ length: 478 }, (_, i) => ({
      x: i === 33 ? 0.45 : i === 263 ? 0.55 : i % 2 ? 0.4 : 0.6,
      y: i === 10 ? 0.3 : 0.5,
      z: 0,
      visibility: 1
    }))
  ],
  faceBlendshapes: [
    {
      categories: [{ categoryName: 'jawOpen', score: 0.7, index: 0, displayName: '' }],
      headIndex: 0,
      headName: ''
    }
  ]
};

const side = (n: number) => ({ x: sideStart(n), y: 0, w: SIDE_WIDTH, h: 1 });

describe('toFaces', () => {
  it('places a face from each crop in the mirrored picture', () => {
    const [left] = toFaces(result, side(0));
    const [right] = toFaces(result, side(1));
    // The left of the camera picture is the right of the screen.
    expect(left.x).toBeCloseTo(1 - SIDE_WIDTH / 2);
    expect(right.x).toBeCloseTo(SIDE_WIDTH / 2);
    expect(left.size).toBeCloseTo(0.2 * SIDE_WIDTH);
    expect(left.top.y).toBeCloseTo(0.3);
    expect(left.eyes[0].x).toBeLessThan(left.eyes[1].x);
    expect(left.scores).toEqual({ jawOpen: 0.7 });
  });
});

describe('toFaces in a close-up', () => {
  it('scales positions down to the part that was looked at', () => {
    const [face] = toFaces(result, { x: 0.2, y: 0.4, w: 0.2, h: 0.3 });
    expect(face.x).toBeCloseTo(0.7);
    expect(face.top.y).toBeCloseTo(0.49);
    expect(face.size).toBeCloseTo(0.04);
  });
});

describe('nextFaceCheck', () => {
  it('looks 5 times a second, or less when each check is slow', () => {
    expect(nextFaceCheck(1000, 5)).toBe(1200);
    expect(nextFaceCheck(1000, 40)).toBe(1400);
  });
});
