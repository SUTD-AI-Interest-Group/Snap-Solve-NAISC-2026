import { describe, it, expect } from 'vitest';
import type { Face } from '../../src/lib/vision/faces';
import { FaceSeeker } from '../../src/lib/vision/faceSeeker';
import { SIDE_WIDTH, sideStart } from '../../src/lib/vision/sides';

const ASPECT = 16 / 9;
/** Side 1 of the camera picture is the left of the screen, where player 1 stands. */
const SIDE = 1;
const face = (x: number, size: number, y = 0.4): Face => ({
  x,
  y,
  size,
  eyes: [
    { x, y },
    { x, y }
  ],
  top: { x, y },
  scores: {}
});

function following(f: Face) {
  const seeker = new FaceSeeker(SIDE);
  seeker.views(ASPECT);
  seeker.choose([[f]]);
  return seeker;
}

describe('FaceSeeker', () => {
  it('searches its whole side, then squares that cover all of it', () => {
    const seeker = new FaceSeeker(SIDE);
    const views = Array.from({ length: 5 }, () => {
      const v = seeker.views(ASPECT);
      seeker.choose(v.map(() => []));
      return v[0];
    });
    const [start, end] = [sideStart(SIDE), sideStart(SIDE) + SIDE_WIDTH];
    expect(views[0]).toEqual({ x: start, y: 0, w: SIDE_WIDTH, h: 1 });
    const tiles = views.slice(1);
    for (const t of tiles) {
      expect((t.w * ASPECT) / t.h).toBeCloseTo(1);
      expect(t.x).toBeGreaterThanOrEqual(start);
      expect(t.x + t.w).toBeLessThanOrEqual(end + 1e-9);
    }
    for (let x = start; x <= end; x += 0.02)
      for (let y = 0; y <= 1; y += 0.05)
        expect(
          tiles.some((t) => x >= t.x && x <= t.x + t.w + 1e-9 && y >= t.y && y <= t.y + t.h + 1e-9)
        ).toBe(true);
  });

  it('zooms in on the face it found, inside the picture', () => {
    const [view] = following(face(0.25, 0.05)).views(ASPECT);
    expect(view.w).toBeCloseTo(0.2);
    expect(view.x + view.w / 2).toBeCloseTo(0.75);
    const [corner] = following(face(0.01, 0.05, 0.02)).views(ASPECT);
    expect(corner.x + corner.w).toBeLessThanOrEqual(1);
    expect(corner.y).toBe(0);
    const [close] = following(face(0.25, 0.4)).views(ASPECT);
    expect(close.h).toBe(1);
  });

  it('stays with the player when someone similar appears, but moves to someone much nearer', () => {
    const seeker = following(face(0.25, 0.06));
    expect(seeker.choose([[face(0.35, 0.07), face(0.26, 0.06)]])?.x).toBe(0.26);
    expect(seeker.choose([[face(0.26, 0.06)], [face(0.4, 0.12)]])?.x).toBe(0.4);
  });

  it('looks around now and then while following', () => {
    const seeker = following(face(0.25, 0.06));
    const counts = Array.from({ length: 30 }, () => seeker.views(ASPECT).length);
    expect(counts.filter((n) => n === 2)).toHaveLength(2);
  });

  it('waits for a hidden face, then searches again', () => {
    const seeker = following(face(0.25, 0.06));
    for (let i = 0; i < 3; i++) expect(seeker.choose([[]])).toBeNull();
    expect(seeker.views(ASPECT)[0].w).toBeLessThan(SIDE_WIDTH);
    seeker.choose([[]]);
    expect(seeker.views(ASPECT)[0].w).toBe(SIDE_WIDTH);
  });
});
