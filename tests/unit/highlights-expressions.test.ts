import { describe, it, expect } from 'vitest';
import { ExpressionDetector, type FaceSample } from '../../src/lib/highlights/expressions';
import type { HighlightEvent } from '../../src/lib/game/state';

type Look = { smile?: number; mouth?: number; brows?: number; armsUp?: boolean };

const look = ({ smile = 0, mouth = 0, brows = 0, armsUp = false }: Look): FaceSample => ({
  scores: {
    mouthSmileLeft: smile,
    mouthSmileRight: smile,
    jawOpen: mouth,
    browInnerUp: brows
  },
  armsUp
});

/** Plays p1's looks in order, checking the face every 200 ms like the game does. */
function play(steps: [ms: number, FaceSample][]): HighlightEvent[] {
  const detector = new ExpressionDetector();
  const events: HighlightEvent[] = [];
  let t = 0;
  for (const [ms, p1] of steps)
    for (const end = t + ms; t < end; t += 200)
      events.push(...detector.update({ p1, p2: null }, t));
  return events;
}
const fired = (steps: [number, FaceSample][]) =>
  play(steps).map((e) => (e.kind === 'expression' ? e.expression : e.kind));

const REST: [number, FaceSample] = [3000, look({})];

describe('ExpressionDetector', () => {
  it('stays quiet on a resting face', () => {
    expect(fired([[20_000, look({ smile: 0.1, mouth: 0.05, brows: 0.2 })]])).toEqual([]);
  });

  it('detects a smile, a wide-open mouth and a celebration', () => {
    expect(fired([REST, [1000, look({ smile: 0.7 })]])).toEqual(['smile']);
    expect(fired([REST, [1000, look({ mouth: 0.7 })]])).toEqual(['surprise']);
    expect(fired([REST, [1000, look({ mouth: 0.25, brows: 0.6 })]])).toEqual(['surprise']);
    expect(fired([REST, [1000, look({ smile: 0.7, mouth: 0.5 })]])).toEqual(['celebration']);
    expect(fired([REST, [1000, look({ smile: 0.5, armsUp: true })]])).toEqual(['celebration']);
  });

  it('does not treat raised arms alone as a celebration', () => {
    expect(fired([REST, [3000, look({ armsUp: true })]])).toEqual([]);
  });

  it('ignores a mouth that opens only briefly, as in talking', () => {
    const talking = Array.from({ length: 10 }, (_, i): [number, FaceSample] => [
      200,
      look({ mouth: i % 2 ? 0.6 : 0.05 })
    ]);
    expect(fired([REST, ...talking])).toEqual([]);
  });

  it('judges against each player’s own resting face', () => {
    const smiley = look({ smile: 0.5 });
    expect(fired([[10_000, smiley]])).toEqual([]);
    expect(
      fired([
        [3000, smiley],
        [1000, look({ smile: 0.95 })]
      ])
    ).toEqual(['smile']);
  });

  it('recovers when a player smiled through calibration', () => {
    const big = look({ smile: 0.9 });
    expect(
      fired([
        [3000, big],
        [3000, look({})],
        [1000, big]
      ])
    ).toEqual(['smile']);
  });

  it('reports one long laugh once, then again after a break', () => {
    const laugh = look({ smile: 0.8, mouth: 0.6 });
    expect(fired([REST, [6000, laugh]])).toEqual(['celebration']);
    expect(fired([REST, [1000, laugh], [10_000, look({})], [1000, laugh]])).toHaveLength(2);
  });

  it('needs the face in view for the whole hold', () => {
    const smile = look({ smile: 0.8 });
    expect(fired([REST, [400, smile], [200, null], [400, smile]])).toEqual([]);
  });

  it('ranks celebration over surprise over smile', () => {
    const strength = (l: Look) => {
      const e = play([REST, [1000, look(l)]])[0];
      return e.kind === 'expression' ? e.strength : 0;
    };
    const surprise = strength({ mouth: 0.7 });
    expect(strength({ smile: 0.4, mouth: 0.3 })).toBeGreaterThan(surprise);
    expect(surprise).toBeGreaterThan(strength({ smile: 1 }));
  });
});
