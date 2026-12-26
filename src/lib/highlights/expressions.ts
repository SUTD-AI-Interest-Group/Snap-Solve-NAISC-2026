import type { Expression, HighlightEvent } from '$lib/game/state';
import type { PlayerId } from '$lib/vision/types';

/** One player's face at one moment. Null means their face wasn't visible. */
export type FaceSample = {
  scores: Record<string, number>;
  /** Both hands are above the middle of the face. */
  armsUp: boolean;
} | null;

type Channels = { smile: number; mouth: number; brows: number };

/** Faces differ at rest, so learn each player's before judging changes from it. */
const CALIBRATION_MS = 2000;
/** An expression must last this long, which filters out talking and blinks. */
const HOLD_MS = 400;
/** One laugh shouldn't fill the reel. */
const COOLDOWN_MS = 8000;
// The resting face is a floor: follow drops quickly and rises slowly, so someone
// who smiled through calibration still ends up with a neutral baseline.
const BASELINE_DOWN = 0.3;
const BASELINE_UP = 0.01;

function readChannels(s: Record<string, number>): Channels {
  const v = (name: string) => s[name] ?? 0;
  const pair = (name: string) => (v(`${name}Left`) + v(`${name}Right`)) / 2;
  return {
    smile: pair('mouthSmile'),
    mouth: v('jawOpen'),
    brows: Math.max(v('browInnerUp'), pair('browOuterUp'), pair('eyeWide'))
  };
}

/**
 * Name the expression, given how far each channel is above the resting face.
 * Strength ranks moments against each other: celebration, then surprise, then
 * smiles, with bigger reactions first within a kind.
 */
export function classify(
  d: Channels,
  armsUp: boolean
): { expression: Expression; strength: number } | null {
  const cheering = d.smile > 0.3 && d.mouth > 0.25;
  if (cheering || (armsUp && (d.smile > 0.3 || d.mouth > 0.3)))
    return { expression: 'celebration', strength: 2 + d.smile + d.mouth };
  if (d.mouth > 0.4 || (d.mouth > 0.15 && d.brows > 0.35))
    return { expression: 'surprise', strength: 1 + d.mouth + d.brows };
  if (d.smile > 0.35) return { expression: 'smile', strength: d.smile };
  return null;
}

type PlayerTrack = {
  baseline: Channels | null;
  firstSeenMs: number;
  held: { expression: Expression; sinceMs: number; strength: number } | null;
  lastFiredMs: Partial<Record<Expression, number>>;
};

export class ExpressionDetector {
  private tracks: Record<PlayerId, PlayerTrack> = { p1: newTrack(), p2: newTrack() };

  /** Feed one face check. Returns an event once an expression has been held. */
  update(faces: Record<PlayerId, FaceSample>, tMs: number): HighlightEvent[] {
    const events: HighlightEvent[] = [];
    for (const player of ['p1', 'p2'] as const) {
      const hit = this.updatePlayer(this.tracks[player], faces[player], tMs);
      if (hit) events.push({ kind: 'expression', player, tMs, ...hit });
    }
    return events;
  }

  private updatePlayer(track: PlayerTrack, face: FaceSample, tMs: number) {
    if (!face) {
      track.held = null;
      return null;
    }
    const now = readChannels(face.scores);
    if (!track.baseline) {
      track.baseline = now;
      track.firstSeenMs = tMs;
      return null;
    }
    const base = track.baseline;
    const found = classify(
      {
        smile: now.smile - base.smile,
        mouth: now.mouth - base.mouth,
        brows: now.brows - base.brows
      },
      face.armsUp
    );
    for (const k of ['smile', 'mouth', 'brows'] as const) {
      const rate = now[k] < base[k] ? BASELINE_DOWN : found ? 0 : BASELINE_UP;
      base[k] += (now[k] - base[k]) * rate;
    }
    if (!found || tMs - track.firstSeenMs < CALIBRATION_MS) {
      track.held = null;
      return null;
    }
    if (track.held?.expression !== found.expression) {
      track.held = { ...found, sinceMs: tMs };
      return null;
    }
    track.held.strength = Math.max(track.held.strength, found.strength);
    if (tMs - track.held.sinceMs < HOLD_MS) return null;
    if (tMs - (track.lastFiredMs[found.expression] ?? -Infinity) < COOLDOWN_MS) return null;
    track.lastFiredMs[found.expression] = tMs;
    return { expression: found.expression, strength: track.held.strength };
  }
}

function newTrack(): PlayerTrack {
  return { baseline: null, firstSeenMs: 0, held: null, lastFiredMs: {} };
}
