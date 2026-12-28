import type { Expression, HighlightEvent } from '$lib/game/state';
import type { PlayerId } from '$lib/vision/types';

/** What one check saw of a player. Null means neither their face nor their pose. */
export type FaceSample = {
  /** Null when the face is hidden, for example behind the player's hands. */
  scores: Record<string, number> | null;
  /** Both hands are above the middle of the face. */
  armsUp: boolean;
  handsOnHead: boolean;
} | null;

const CHANNELS = ['smile', 'mouth', 'brows', 'scowl', 'frown', 'pucker', 'wink'] as const;
export type Channels = Record<(typeof CHANNELS)[number], number>;

/** Faces differ at rest, so learn each player's before judging changes from it. */
const CALIBRATION_MS = 2000;
/** An expression must last this long, which filters out talking and blinks. */
const HOLD_MS = 400;
/** The model loses a moving face now and then. Keep a reaction going this long without it. */
const LOST_FACE_MS = 500;
/** One laugh shouldn't fill the reel. */
const COOLDOWN_MS = 8000;
// The resting face is a floor: follow drops quickly and rises slowly, so someone
// who smiled through calibration still ends up with a neutral baseline.
const BASELINE_DOWN = 0.3;
const BASELINE_UP = 0.01;

/** Weakest first. Any reaction outranks every milder kind, however strong. */
const RANKING: Expression[] = [
  'smile',
  'pout',
  'wink',
  'frustrated',
  'surprise',
  'handsOnHead',
  'laugh',
  'celebration'
];
/** These grow into each other, so going from one to the next is still one reaction. */
const JOY: Expression[] = ['smile', 'laugh', 'celebration'];

type Found = { expression: Expression; strength: number };

const rank = (e: Expression) => RANKING.indexOf(e);
const sameReaction = (a: Expression, b: Expression) =>
  a === b || (JOY.includes(a) && JOY.includes(b));

function readChannels(s: Record<string, number>): Channels {
  const v = (name: string) => s[name] ?? 0;
  const pair = (name: string) => (v(`${name}Left`) + v(`${name}Right`)) / 2;
  return {
    smile: pair('mouthSmile'),
    mouth: v('jawOpen'),
    brows: Math.max(v('browInnerUp'), pair('browOuterUp'), pair('eyeWide')),
    scowl: pair('browDown'),
    frown: Math.max(pair('mouthFrown'), pair('mouthPress')),
    pucker: v('mouthPucker'),
    // Blinking and laughing shut both eyes; only a wink shuts one.
    wink: Math.abs(v('eyeBlinkLeft') - v('eyeBlinkRight'))
  };
}

/** Name the expression, given how far each channel is above the resting face. */
export function classify(d: Channels, armsUp: boolean): Found | null {
  const found = (expression: Expression, amount: number): Found => ({
    expression,
    strength: rank(expression) + Math.min(0.99, Math.max(0, amount))
  });
  if (armsUp && (d.smile > 0.3 || d.mouth > 0.3))
    return found('celebration', (d.smile + d.mouth) / 2);
  if (d.smile > 0.3 && d.mouth > 0.25) return found('laugh', (d.smile + d.mouth) / 2);
  if (d.mouth > 0.4 || (d.mouth > 0.15 && d.brows > 0.35))
    return found('surprise', (d.mouth + d.brows) / 2);
  if (d.scowl > 0.3 && d.frown > 0.2 && d.smile < 0.2)
    return found('frustrated', (d.scowl + d.frown) / 2);
  if (d.wink > 0.35) return found('wink', d.wink);
  if (d.pucker > 0.45 && d.mouth < 0.15 && d.smile < 0.2) return found('pout', d.pucker);
  if (d.smile > 0.35) return found('smile', d.smile);
  return null;
}

type Held = {
  sinceMs: number;
  seenMs: number;
  /** The two strongest checks of this reaction so far, strongest first. */
  seen: Found[];
  /** Rank of the strongest kind already reported, or -1. */
  reported: number;
};

type PlayerTrack = {
  baseline: Channels | null;
  firstSeenMs: number;
  held: Held | null;
  lastFiredMs: Partial<Record<Expression, number>>;
};

/** What the dev panel shows for one player. */
export type Reading = {
  faceSeen: boolean;
  /** How far each score is above the resting face. */
  above: Channels | null;
  now: Expression | null;
  lastCaught: Expression | null;
};

const noReading = (): Reading => ({ faceSeen: false, above: null, now: null, lastCaught: null });

export class ExpressionDetector {
  private tracks: Record<PlayerId, PlayerTrack> = { p1: newTrack(), p2: newTrack() };
  readonly readings: Record<PlayerId, Reading> = { p1: noReading(), p2: noReading() };

  /** Feed one face check. Returns an event once an expression has been held. */
  update(faces: Record<PlayerId, FaceSample>, tMs: number): HighlightEvent[] {
    const events: HighlightEvent[] = [];
    for (const player of ['p1', 'p2'] as const) {
      const found = this.look(player, faces[player], tMs);
      this.readings[player].now = found?.expression ?? null;
      const hit = hold(this.tracks[player], found, !!faces[player], tMs);
      if (!hit) continue;
      this.readings[player].lastCaught = hit.expression;
      events.push({ kind: 'expression', player, tMs, ...hit });
    }
    return events;
  }

  /** What the player is doing right now, learning their resting face on the way. */
  private look(player: PlayerId, sample: FaceSample, tMs: number): Found | null {
    const track = this.tracks[player];
    const reading = this.readings[player];
    reading.faceSeen = !!sample?.scores;
    reading.above = null;
    let found: Found | null = null;
    let calibrated = track.baseline !== null && tMs - track.firstSeenMs >= CALIBRATION_MS;
    if (sample?.scores) {
      const now = readChannels(sample.scores);
      if (!track.baseline) {
        track.baseline = now;
        track.firstSeenMs = tMs;
        calibrated = false;
      }
      const base = track.baseline;
      const above = { ...now };
      for (const k of CHANNELS) above[k] = now[k] - base[k];
      reading.above = above;
      found = classify(above, sample.armsUp);
      for (const k of CHANNELS) {
        const rate = now[k] < base[k] ? BASELINE_DOWN : found ? 0 : BASELINE_UP;
        base[k] += (now[k] - base[k]) * rate;
      }
    }
    if (!calibrated) return null;
    if (sample?.handsOnHead) return { expression: 'handsOnHead', strength: rank('handsOnHead') };
    return found;
  }
}

function hold(track: PlayerTrack, found: Found | null, visible: boolean, tMs: number) {
  if (!found) {
    // A face back at rest ends the reaction, which is what filters out talking.
    if (visible || (track.held && tMs - track.held.seenMs > LOST_FACE_MS)) track.held = null;
    return null;
  }
  const { held } = track;
  if (!held || !sameReaction(held.seen[0].expression, found.expression)) {
    track.held = { sinceMs: tMs, seenMs: tMs, seen: [found], reported: -1 };
    return null;
  }
  held.seenMs = tMs;
  held.seen = [...held.seen, found].sort((a, b) => b.strength - a.strength).slice(0, 2);
  if (tMs - held.sinceMs < HOLD_MS) return null;
  // The second strongest, so that one noisy check can't turn a smile into a laugh.
  const { expression } = held.seen[1];
  if (rank(expression) <= held.reported) return null;
  if (tMs - (track.lastFiredMs[expression] ?? -Infinity) < COOLDOWN_MS) return null;
  held.reported = rank(expression);
  track.lastFiredMs[expression] = tMs;
  return held.seen[1];
}

function newTrack(): PlayerTrack {
  return { baseline: null, firstSeenMs: 0, held: null, lastFiredMs: {} };
}
