import type { Expression, HighlightEvent } from '$lib/game/state';
import type { PlayerId } from '$lib/vision/types';
import { HIGHLIGHTS_CONFIG } from '$lib/config';

export const HIGHLIGHT_KINDS = [
  'winning',
  'celebration',
  'surprise',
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
  caption: string;
};

/** Two clips sharing more than this much of their footage look like a repeat. */
const MAX_OVERLAP_FRACTION = 0.25;

const EXPRESSION_CAPTION: Record<Expression, (name: string) => string> = {
  celebration: (name) => `${name} celebrates!`,
  surprise: (name) => `${name} can't believe it!`,
  smile: (name) => `${name} is all smiles`
};

/**
 * Pick the best moments, most important first: the win, then players' reactions
 * by strength, then the best streak and the last change of lead. Runs both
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
  const candidates: HighlightWindow[] = [];
  const add = (
    kind: HighlightKind,
    player: PlayerId,
    tMs: number,
    caption: string,
    beforeMs: number = clipBeforeMs,
    afterMs: number = clipAfterMs
  ) => {
    const startMs = Math.max(0, tMs - beforeMs);
    candidates.push({ kind, player, startMs, endMs: startMs + beforeMs + afterMs, caption });
  };

  const win = events.find((e) => e.kind === 'win');
  if (win) {
    const caption = `${names[win.player]} solves it!`;
    add('winning', win.player, win.tMs, caption, winBeforeMs, winAfterMs);
  }

  events
    .filter((e) => e.kind === 'expression')
    .sort((a, b) => b.strength - a.strength)
    .forEach((e) =>
      add(e.expression, e.player, e.tMs, EXPRESSION_CAPTION[e.expression](names[e.player]))
    );

  const streak = bestStreak(events);
  if (streak) {
    const caption = `${names[streak.player]} on a ${streak.count}-piece streak`;
    add('streak', streak.player, streak.lastMs, caption);
  }

  const flip = events.findLast((e) => e.kind === 'leadFlip');
  if (flip) add('comeback', flip.leader, flip.tMs, `${names[flip.leader]} takes the lead!`);

  const picked = [...chosen];
  for (const c of candidates) {
    if (picked.length >= max) break;
    if (!picked.some((p) => overlapFraction(c, p) > MAX_OVERLAP_FRACTION)) picked.push(c);
  }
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
