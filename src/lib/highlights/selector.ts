import type { Expression, HighlightEvent } from '$lib/game/state';
import type { PlayerId } from '$lib/vision/types';
import { HIGHLIGHTS_CONFIG } from '$lib/config';

export const HIGHLIGHT_KINDS = [
  'winning',
  'celebration',
  'laugh',
  'handsOnHead',
  'surprise',
  'frustrated',
  'wink',
  'pout',
  'smile',
  'streak',
  'comeback'
] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];

export type HighlightWindow = {
  kind: HighlightKind;
  player: PlayerId;
  /** On the match clock. */
  startMs: number;
  endMs: number;
  /** When it happened. */
  atMs: number;
  caption: string;
};

/** Two clips sharing more than this much of their footage look like a repeat. */
const MAX_OVERLAP_FRACTION = 0.25;

const EXPRESSION_CAPTION: Record<Expression, (name: string) => string> = {
  celebration: (name) => `${name} celebrates!`,
  laugh: (name) => `${name} cracks up!`,
  handsOnHead: (name) => `${name} can't watch!`,
  surprise: (name) => `${name} can't believe it!`,
  frustrated: (name) => `${name} feels the pressure`,
  wink: (name) => `${name} winks at the camera`,
  pout: (name) => `${name} pouts`,
  smile: (name) => `${name} is all smiles`
};

/** A reaction is only recognised once it has been held, so it began a little earlier. */
const REACTION_LEAD_MS = 500;

/** When a moment's stickers appear. */
export const stickersFromMs = ({ kind, atMs }: HighlightWindow): number =>
  kind in EXPRESSION_CAPTION ? atMs - REACTION_LEAD_MS : atMs;

/**
 * Pick the best moments, most important first: the win, then the strongest of
 * each kind of reaction, then repeated reactions, then the best streak and the last change of lead. Runs both
 * during the game (to decide which frames to protect) and after it. Moments in
 * `chosen` are already settled: they come first and count towards `max`.
 */
export function selectHighlights(
  events: HighlightEvent[],
  names: Record<PlayerId, string>,
  max: number = HIGHLIGHTS_CONFIG.maxHighlightsPerGame,
  chosen: HighlightWindow[] = []
): HighlightWindow[] {
  const { clipBeforeMs, clipAfterMs, winBeforeMs, winAfterMs } = HIGHLIGHTS_CONFIG;
  const picked = [...chosen];
  const windowOf = (
    kind: HighlightKind,
    player: PlayerId,
    atMs: number,
    caption: string,
    beforeMs: number = clipBeforeMs,
    afterMs: number = clipAfterMs
  ): HighlightWindow => {
    const startMs = Math.max(0, atMs - beforeMs);
    return { kind, player, startMs, endMs: startMs + beforeMs + afterMs, atMs, caption };
  };
  const pick = (w: HighlightWindow) => {
    if (picked.length >= max) return;
    if (!picked.some((p) => overlapFraction(w, p) > MAX_OVERLAP_FRACTION)) picked.push(w);
  };

  const win = events.find((e) => e.kind === 'win');
  if (win) {
    const caption = `${names[win.player]} solves it!`;
    pick(windowOf('winning', win.player, win.tMs, caption, winBeforeMs, winAfterMs));
  }

  const reactions = events
    .filter((e) => e.kind === 'expression')
    .sort((a, b) => b.strength - a.strength)
    .map((e) =>
      windowOf(e.expression, e.player, e.tMs, EXPRESSION_CAPTION[e.expression](names[e.player]))
    );
  for (const r of reactions) if (!picked.some((p) => p.kind === r.kind)) pick(r);
  // Those already picked overlap themselves, so only repeats are left to add.
  reactions.forEach(pick);

  const streak = bestStreak(events);
  if (streak) {
    const caption = `${names[streak.player]} on a ${streak.count}-piece streak`;
    pick(windowOf('streak', streak.player, streak.lastMs, caption));
  }

  const flip = events.findLast((e) => e.kind === 'leadFlip');
  if (flip)
    pick(windowOf('comeback', flip.leader, flip.tMs, `${names[flip.leader]} takes the lead!`));

  return picked;
}

/** The most correct placements one player made within `streakWindowMs`. */
function bestStreak(events: HighlightEvent[]) {
  const { streakWindowMs, streakMinSwaps } = HIGHLIGHTS_CONFIG;
  const progress = events
    .filter((e) => e.kind === 'swap')
    .filter((e) => e.correctAfter > e.correctBefore);
  let best: { player: PlayerId; count: number; lastMs: number } | null = null;
  for (const first of progress) {
    const run = progress.filter(
      (e) => e.player === first.player && e.tMs >= first.tMs && e.tMs - first.tMs <= streakWindowMs
    );
    if (run.length >= streakMinSwaps && run.length > (best?.count ?? 0))
      best = { player: first.player, count: run.length, lastMs: run[run.length - 1].tMs };
  }
  return best;
}

function overlapFraction(a: HighlightWindow, b: HighlightWindow): number {
  const shared = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
  return Math.max(0, shared) / Math.min(a.endMs - a.startMs, b.endMs - b.startMs);
}
