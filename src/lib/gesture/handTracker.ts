import type { DetectedHand, Hand } from '../vision/types';
import { LM } from '../vision/types';
import { OneEuroPointFilter } from '../vision/oneEuro';
import { advancePinchState, normalizedPinchDistance, type PinchState } from './pinch';

/** The model often misses a moving hand for a frame or two. Keep it this long. */
const GRACE_MS = 200;

/** Furthest a hand can plausibly move between two frames, in screen widths. */
const MAX_JUMP = 0.2;

type Track = {
  hand: Hand;
  /** Unsmoothed, so matching doesn't lag behind the hand. */
  palm: { x: number; y: number };
  filters: OneEuroPointFilter[];
  pinch: PinchState;
  seenMs: number;
};

function palmOf(h: DetectedHand) {
  const { x, y } = h.landmarks[LM.MIDDLE_BASE];
  return { x, y };
}

/**
 * Follows each hand from frame to frame. The model returns hands in no fixed
 * order, so smoothing and pinches have to belong to a hand, not to its position
 * in the list.
 */
export class HandTracker {
  private tracks: Track[] = [];
  private nextId = 1;

  /** `aspect` is the video's width divided by its height. */
  update(detected: DetectedHand[], tMs: number, aspect: number): Hand[] {
    this.tracks = this.tracks.filter((t) => tMs - t.seenMs <= GRACE_MS);

    const pairs = this.tracks
      .flatMap((track) =>
        detected.map((hand) => {
          const p = palmOf(hand);
          const jump = Math.hypot(p.x - track.palm.x, (p.y - track.palm.y) / aspect);
          return { track, hand, jump };
        })
      )
      .filter((p) => p.jump < MAX_JUMP)
      .sort((a, b) => a.jump - b.jump);
    const matched = new Map<DetectedHand, Track>();
    const taken = new Set<Track>();
    for (const { track, hand } of pairs) {
      if (matched.has(hand) || taken.has(track)) continue;
      matched.set(hand, track);
      taken.add(track);
    }

    for (const hand of detected) {
      const track = matched.get(hand);
      if (track) this.follow(track, hand, tMs, aspect);
      else this.tracks.push(this.start(hand, tMs, aspect));
    }
    return this.tracks.map((t) => t.hand);
  }

  private start(hand: DetectedHand, tMs: number, aspect: number): Track {
    const track: Track = {
      hand: { ...hand, id: this.nextId++, pinch: 'idle' },
      palm: palmOf(hand),
      filters: hand.landmarks.map(() => new OneEuroPointFilter()),
      pinch: { kind: 'idle', heldMs: 0 },
      seenMs: tMs
    };
    this.follow(track, hand, tMs, aspect);
    return track;
  }

  private follow(track: Track, hand: DetectedHand, tMs: number, aspect: number): void {
    // Measured before smoothing, which would delay every pinch and release.
    const distance = normalizedPinchDistance(hand, aspect);
    track.pinch = advancePinchState(track.pinch, distance, tMs - track.seenMs);
    track.palm = palmOf(hand);
    track.seenMs = tMs;
    track.hand = {
      ...hand,
      id: track.hand.id,
      pinch: track.pinch.kind,
      landmarks: hand.landmarks.map((lm, i) => ({ ...track.filters[i].filter(lm, tMs), z: lm.z }))
    };
  }
}
