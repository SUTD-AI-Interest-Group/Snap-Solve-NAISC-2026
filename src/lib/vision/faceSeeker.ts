import type { Face } from './faces';
import { SIDE_WIDTH, sideStart } from './sides';
import type { Rect } from './types';

// The model shrinks what it is given to a tiny square before looking for faces.
// It misses a face under about an eighth of that square, which in a whole camera
// picture is a player only a step or two away.

/** Width of the close-up around a face being followed, in face widths. */
const ZOOM = 4;
/** Height of the squares searched for a distant face, as a fraction of the picture. */
const TILE = 0.64;
/** Give up on a face after this many checks without it. Hands often hide one briefly. */
const PATIENCE = 4;
/** While following, check the whole side this often in case the wrong person was picked. */
const LOOK_AROUND_EVERY = 15;
/** Switch only to someone clearly nearer. */
const CLEARLY_NEARER = 1.3;

/** Finds the player on one side of the camera picture, then follows their face. */
export class FaceSeeker {
  private target: Face | null = null;
  private misses = 0;
  private checks = 0;

  constructor(private side: number) {}

  /** The parts of the camera picture to look at next. `aspect` is its width over its height. */
  views(aspect: number): Rect[] {
    const whole: Rect = { x: sideStart(this.side), y: 0, w: SIDE_WIDTH, h: 1 };
    const n = this.checks++;
    const { target } = this;
    if (target) {
      const h = Math.min(1, target.size * ZOOM * aspect);
      const closeUp = square(1 - target.x, target.y, h, aspect);
      return n % LOOK_AROUND_EVERY === LOOK_AROUND_EVERY - 1 ? [closeUp, whole] : [closeUp];
    }
    // The whole side, then its corners. Faces are more often near the top.
    const step = n % 5;
    if (step === 0) return [whole];
    const right = step % 2 === 0;
    return [
      square(right ? whole.x + whole.w : whole.x, step < 3 ? 0 : 1, TILE, aspect, [
        whole.x,
        whole.x + whole.w
      ])
    ];
  }

  /** Choose the player from the faces found in each view. Null if they weren't seen. */
  choose(found: Face[][]): Face | null {
    const { target } = this;
    const largest = (faces: Face[]) => faces.toSorted((a, b) => b.size - a.size)[0] ?? null;
    let face = largest(found.flat());
    if (target) {
      const gap = (f: Face) => Math.hypot(f.x - target.x, f.y - target.y);
      const same = found[0]?.toSorted((a, b) => gap(a) - gap(b))[0] ?? null;
      const size = same?.size ?? target.size;
      if (!face || face.size < size * CLEARLY_NEARER) face = same;
    }
    if (face) {
      this.target = face;
      this.misses = 0;
    } else if (target && ++this.misses >= PATIENCE) {
      this.target = null;
      this.checks = 0;
    }
    return face;
  }
}

/** A square around a point, moved as needed to stay inside the picture or the given sides. */
function square(x: number, y: number, h: number, aspect: number, [min, max] = [0, 1]): Rect {
  const w = Math.min(h / aspect, max - min);
  return {
    x: Math.max(min, Math.min(max - w, x - w / 2)),
    y: Math.max(0, Math.min(1 - h, y - h / 2)),
    w,
    h
  };
}
