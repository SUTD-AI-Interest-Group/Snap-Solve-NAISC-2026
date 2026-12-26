import type { DetectedHand } from '../vision/types';
import { LM } from '../vision/types';

export type PinchState =
  | { kind: 'idle'; heldMs: number }
  | { kind: 'pinching'; heldMs: number }
  /** `openMs` is how long the fingers have looked open, or null if they don't. */
  | { kind: 'holding'; heldMs: number; openMs: number | null };

const ENGAGE = 0.5;
const RELEASE = 0.65;
/** A pinch or release must last this long, so one bad frame changes nothing. */
const DEBOUNCE_MS = 50;

/** Length of a flat palm (wrist to index base) divided by its width. */
const PALM_LENGTH_TO_WIDTH = 1.4;

/**
 * Gap between thumb and index tips, relative to the size of the hand. `aspect`
 * is the video's width divided by its height: landmarks are normalized to each,
 * so without it a pinch would depend on which way the hand is turned.
 */
export function normalizedPinchDistance(hand: DetectedHand, aspect: number): number {
  const lm = hand.landmarks;
  const distance = (a: number, b: number) =>
    Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  // A hand pointing at the camera has a foreshortened length but keeps its width.
  const size = Math.max(
    distance(LM.WRIST, LM.INDEX_BASE),
    distance(LM.INDEX_BASE, LM.PINKY_BASE) * PALM_LENGTH_TO_WIDTH
  );
  return distance(LM.THUMB_TIP, LM.INDEX_TIP) / (size || 1e-6);
}

export function advancePinchState(prev: PinchState, distance: number, dtMs: number): PinchState {
  switch (prev.kind) {
    case 'idle':
      return distance < ENGAGE ? { kind: 'pinching', heldMs: 0 } : { kind: 'idle', heldMs: 0 };
    case 'pinching': {
      if (distance >= ENGAGE) return { kind: 'idle', heldMs: 0 };
      const heldMs = prev.heldMs + dtMs;
      return heldMs >= DEBOUNCE_MS
        ? { kind: 'holding', heldMs, openMs: null }
        : { kind: 'pinching', heldMs };
    }
    case 'holding': {
      if (distance <= RELEASE) return { kind: 'holding', heldMs: prev.heldMs + dtMs, openMs: null };
      const openMs = prev.openMs === null ? 0 : prev.openMs + dtMs;
      return openMs >= DEBOUNCE_MS
        ? { kind: 'idle', heldMs: 0 }
        : { kind: 'holding', heldMs: prev.heldMs + dtMs, openMs };
    }
  }
}
