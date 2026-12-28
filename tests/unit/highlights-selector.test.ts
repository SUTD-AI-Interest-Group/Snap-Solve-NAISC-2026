import { describe, it, expect } from 'vitest';
import { selectHighlights, stickersFromMs } from '../../src/lib/highlights/selector';
import type { Expression, HighlightEvent } from '../../src/lib/game/state';
import type { PlayerId } from '../../src/lib/vision/types';

const NAMES = { p1: 'Ann', p2: 'Ben' };

const win = (player: PlayerId, tMs: number): HighlightEvent => ({ kind: 'win', player, tMs });
const swap = (player: PlayerId, tMs: number, gain = 1): HighlightEvent => ({
  kind: 'swap',
  player,
  from: 0,
  to: 1,
  correctBefore: 3,
  correctAfter: 3 + gain,
  tMs
});
const flip = (leader: PlayerId, tMs: number): HighlightEvent => ({
  kind: 'leadFlip',
  leader,
  p1Correct: 4,
  p2Correct: 5,
  tMs
});
const face = (
  expression: Expression,
  strength: number,
  tMs: number,
  player: PlayerId = 'p1'
): HighlightEvent => ({ kind: 'expression', player, expression, strength, tMs });

const kinds = (events: HighlightEvent[], max?: number) =>
  selectHighlights(events, NAMES, max).map((w) => w.kind);

describe('selectHighlights', () => {
  it('returns nothing for an uneventful match', () => {
    expect(selectHighlights([], NAMES)).toEqual([]);
    expect(selectHighlights([swap('p1', 1000), swap('p1', 2000)], NAMES)).toEqual([]);
  });

  it('cuts 10 seconds around a reaction: 7 before, 3 after', () => {
    const [w] = selectHighlights([face('surprise', 1.5, 60_000, 'p2')], NAMES);
    expect(w).toMatchObject({ kind: 'surprise', player: 'p2', startMs: 53_000, endMs: 63_000 });
    expect(w.caption).toContain('Ben');
  });

  it('keeps the full length when a moment comes early', () => {
    const [w] = selectHighlights([face('smile', 0.6, 2000)], NAMES);
    expect(w).toMatchObject({ startMs: 0, endMs: 10_000 });
  });

  it('centres the win so the reaction after it is included', () => {
    const [w] = selectHighlights([win('p1', 90_000)], NAMES);
    expect(w).toMatchObject({ kind: 'winning', startMs: 85_000, endMs: 95_000 });
  });

  it('ranks the win first, then reactions by strength, then gameplay', () => {
    const events = [
      face('smile', 0.6, 20_000),
      flip('p2', 40_000),
      face('celebration', 2.8, 60_000),
      face('surprise', 1.6, 80_000),
      win('p1', 120_000)
    ];
    expect(kinds(events)).toEqual(['winning', 'celebration', 'surprise']);
    expect(kinds(events, 5)).toEqual(['winning', 'celebration', 'surprise', 'smile', 'comeback']);
  });

  it('shows a different reaction before repeating one', () => {
    const events = [
      face('laugh', 6.9, 20_000),
      face('laugh', 6.5, 40_000, 'p2'),
      face('pout', 1.5, 60_000)
    ];
    expect(kinds(events, 2)).toEqual(['laugh', 'pout']);
    expect(kinds(events, 5)).toEqual(['laugh', 'pout', 'laugh']);
    const [chosen] = selectHighlights([events[0]], NAMES);
    const picked = selectHighlights(events, NAMES, 2, [chosen]);
    expect(picked.map((w) => w.kind)).toEqual(['laugh', 'pout']);
  });

  it('starts stickers when the reaction began, and on the winning move', () => {
    const [reaction] = selectHighlights([face('wink', 2.5, 60_000)], NAMES);
    expect(stickersFromMs(reaction)).toBe(59_500);
    const [won] = selectHighlights([win('p1', 60_000)], NAMES);
    expect(stickersFromMs(won)).toBe(60_000);
  });

  it('drops moments that mostly repeat a better clip', () => {
    const events = [face('celebration', 2.5, 60_000), face('smile', 0.7, 62_000, 'p2')];
    expect(kinds(events)).toEqual(['celebration']);
  });

  it('finds the densest streak by one player', () => {
    const events = [
      swap('p1', 10_000),
      swap('p2', 10_500),
      swap('p1', 12_000),
      swap('p1', 14_000),
      swap('p1', 14_500, -1)
    ];
    const [w] = selectHighlights(events, NAMES);
    expect(w).toMatchObject({ kind: 'streak', player: 'p1', endMs: 17_000 });
    expect(w.caption).toContain('3-piece');
  });

  it('ignores swaps spread too far apart to be a streak', () => {
    expect(kinds([swap('p1', 0), swap('p1', 4000), swap('p1', 8000)])).toEqual([]);
  });

  it('uses the last change of lead', () => {
    const [w] = selectHighlights([flip('p1', 20_000), flip('p2', 50_000)], NAMES);
    expect(w).toMatchObject({ kind: 'comeback', player: 'p2', endMs: 53_000 });
  });

  it('adds to moments already chosen without repeating or replacing them', () => {
    const [smile] = selectHighlights([face('smile', 0.5, 20_000)], NAMES);
    const events = [
      face('smile', 0.5, 20_000),
      face('surprise', 0.9, 21_000),
      face('surprise', 0.8, 60_000),
      win('p2', 90_000)
    ];
    const picked = selectHighlights(events, NAMES, 3, [smile]);
    expect(picked.map((h) => h.kind)).toEqual(['smile', 'winning', 'surprise']);
    expect(picked[2].endMs).toBe(63_000);
  });
});
