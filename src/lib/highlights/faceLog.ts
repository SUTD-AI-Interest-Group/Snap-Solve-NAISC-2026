import type { Face } from '$lib/vision/faces';
import { LM, type Hand, type PlayerHands, type PlayerId, type Point } from '$lib/vision/types';
import type { FaceSample } from './expressions';

/** Where a face was, in fractions of the mirrored picture. */
export type FacePoint = Pick<Face, 'x' | 'y' | 'size' | 'eyes' | 'top'>;

/** How long a face stays where it was last seen. Hands on a head often hide it. */
const REMEMBER_MS = 1000;

/** How far a palm can be from the head and still be on it, in face widths. */
const HEAD_REACH_SIDE = 1.1;
const HEAD_REACH_UP = 0.9;

type Seen = FacePoint & { tMs: number };

/** Works out what each player is doing, and remembers where their face was. */
export class FaceLog {
  private seen: Record<PlayerId, Seen[]> = { p1: [], p2: [] };

  /**
   * Record one face check. `aspect` is the video's width divided by its height;
   * `watchHead` turns on looking for hands on heads.
   */
  update(
    faces: Face[],
    hands: Record<PlayerId, PlayerHands>,
    tMs: number,
    { aspect, watchHead }: { aspect: number; watchHead: boolean }
  ): Record<PlayerId, FaceSample> {
    const sample = (player: PlayerId): FaceSample => {
      // The nearest face in the player's half, matching how hands are assigned.
      const face = faces
        .filter((f) => f.x < 0.5 === (player === 'p1'))
        .sort((a, b) => b.size - a.size)[0];
      if (face) {
        const { x, y, size, eyes, top } = face;
        this.seen[player].push({ tMs, x, y, size, eyes, top });
      }
      const last = this.seen[player].at(-1);
      const both = [hands[player].left, hands[player].right];
      const handsOnHead =
        watchHead && !!last && tMs - last.tMs <= REMEMBER_MS && onHead(last, both, aspect);
      if (!face && !handsOnHead) return null;
      return {
        scores: face?.scores ?? null,
        armsUp: !!face && both.every((h) => !!h && h.landmarks[LM.WRIST].y < face.y),
        handsOnHead
      };
    };
    return { p1: sample('p1'), p2: sample('p2') };
  }

  /** Where a player's face was at a moment, or null if it wasn't seen around then. */
  at(player: PlayerId, tMs: number): FacePoint | null {
    const seen = this.seen[player];
    const next = seen.findIndex((s) => s.tMs >= tMs);
    const after = next < 0 ? undefined : seen[next];
    const before = next < 0 ? seen.at(-1) : seen[next - 1];
    const near = (s: Seen | undefined) => !!s && Math.abs(s.tMs - tMs) <= REMEMBER_MS;
    if (near(before) && near(after))
      return blend(before!, after!, (tMs - before!.tMs) / (after!.tMs - before!.tMs));
    return near(before) ? before! : near(after) ? after! : null;
  }
}

function onHead(face: FacePoint, hands: (Hand | null)[], aspect: number): boolean {
  const [a, b] = hands;
  if (!a || !b || a.pinch !== 'idle' || b.pinch !== 'idle') return false;
  const palms = [a, b].map((h) => h.landmarks[LM.MIDDLE_BASE]);
  const near = palms.every(
    (p) =>
      Math.abs(p.x - face.x) < face.size * HEAD_REACH_SIDE &&
      p.y < face.y &&
      p.y > face.top.y - face.size * aspect * HEAD_REACH_UP
  );
  return near && spans(palms, face.x);
}

/** One hand on each side of the head. */
const spans = (palms: Point[], x: number) =>
  Math.min(...palms.map((p) => p.x)) < x && Math.max(...palms.map((p) => p.x)) > x;

function blend(a: FacePoint, b: FacePoint, t: number): FacePoint {
  const mix = (m: number, n: number) => m + (n - m) * t;
  const point = (m: Point, n: Point): Point => ({ x: mix(m.x, n.x), y: mix(m.y, n.y) });
  return {
    ...point(a, b),
    size: mix(a.size, b.size),
    eyes: [point(a.eyes[0], b.eyes[0]), point(a.eyes[1], b.eyes[1])],
    top: point(a.top, b.top)
  };
}
