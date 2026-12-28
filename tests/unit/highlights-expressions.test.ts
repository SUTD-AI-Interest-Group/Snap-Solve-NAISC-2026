import { describe, it, expect } from 'vitest';
import { ExpressionDetector, type FaceSample } from '../../src/lib/highlights/expressions';
import type { HighlightEvent } from '../../src/lib/game/state';

type Look = {
  smile?: number;
  mouth?: number;
  brows?: number;
  scowl?: number;
  frown?: number;
  pucker?: number;
  blink?: [number, number];
  armsUp?: boolean;
  handsOnHead?: boolean;
  hidden?: boolean;
};

const look = (l: Look): FaceSample => ({
  scores: l.hidden
    ? null
    : {
        mouthSmileLeft: l.smile ?? 0,
        mouthSmileRight: l.smile ?? 0,
        jawOpen: l.mouth ?? 0,
        browInnerUp: l.brows ?? 0,
        browDownLeft: l.scowl ?? 0,
        browDownRight: l.scowl ?? 0,
        mouthFrownLeft: l.frown ?? 0,
        mouthFrownRight: l.frown ?? 0,
        mouthPucker: l.pucker ?? 0,
        eyeBlinkLeft: l.blink?.[0] ?? 0,
        eyeBlinkRight: l.blink?.[1] ?? 0
      },
  armsUp: l.armsUp ?? false,
  handsOnHead: l.handsOnHead ?? false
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

  it('detects a smile, a wide-open mouth, a laugh and a celebration', () => {
    expect(fired([REST, [1000, look({ smile: 0.7 })]])).toEqual(['smile']);
    expect(fired([REST, [1000, look({ mouth: 0.7 })]])).toEqual(['surprise']);
    expect(fired([REST, [1000, look({ mouth: 0.25, brows: 0.6 })]])).toEqual(['surprise']);
    expect(fired([REST, [1000, look({ smile: 0.7, mouth: 0.5 })]])).toEqual(['laugh']);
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
    expect(fired([REST, [6000, laugh]])).toEqual(['laugh']);
    expect(fired([REST, [1000, laugh], [10_000, look({})], [1000, laugh]])).toHaveLength(2);
  });

  it('detects a frustrated face, a wink and a pout', () => {
    expect(fired([REST, [1000, look({ scowl: 0.6, frown: 0.4 })]])).toEqual(['frustrated']);
    expect(fired([REST, [1000, look({ blink: [0.8, 0.1] })]])).toEqual(['wink']);
    expect(fired([REST, [1000, look({ pucker: 0.8 })]])).toEqual(['pout']);
  });

  it('ignores concentrating and closing both eyes', () => {
    expect(fired([REST, [3000, look({ scowl: 0.6 })]])).toEqual([]);
    expect(fired([REST, [3000, look({ blink: [0.8, 0.7] })]])).toEqual([]);
  });

  it('sees hands on the head even when they hide the face', () => {
    const hidden = look({ handsOnHead: true, hidden: true });
    expect(fired([REST, [1000, hidden]])).toEqual(['handsOnHead']);
    expect(fired([[3000, hidden]])).toEqual([]);
  });

  it('forgives losing the face briefly, but not for long', () => {
    const smile = look({ smile: 0.8 });
    expect(fired([REST, [200, smile], [400, null], [200, smile]])).toEqual(['smile']);
    expect(fired([REST, [400, smile], [800, null], [400, smile]])).toEqual([]);
  });

  it('keeps going when a smile grows into a laugh', () => {
    const smile = look({ smile: 0.6 });
    const laugh = look({ smile: 0.8, mouth: 0.6 });
    // Neither lasts long enough alone.
    expect(fired([REST, [200, smile], [400, laugh]])).toEqual(['laugh']);
    expect(fired([REST, [1000, smile], [1000, laugh]])).toEqual(['smile', 'laugh']);
  });

  it('does not report the smile that follows a laugh', () => {
    const laugh = look({ smile: 0.8, mouth: 0.6 });
    expect(fired([REST, [1000, laugh], [20_000, look({ smile: 0.6 })]])).toEqual(['laugh']);
  });

  it('is not fooled by one noisy check', () => {
    const smile = look({ smile: 0.6 });
    const noise = look({ smile: 0.6, mouth: 0.5 });
    expect(fired([REST, [200, smile], [200, noise], [2000, smile]])).toEqual(['smile']);
  });

  it('ranks celebration over laugh over surprise over smile', () => {
    const strength = (l: Look) => {
      const e = play([REST, [1000, look(l)]])[0];
      return e.kind === 'expression' ? e.strength : 0;
    };
    const surprise = strength({ mouth: 0.7 });
    expect(strength({ smile: 0.4, armsUp: true })).toBeGreaterThan(
      strength({ smile: 1, mouth: 1 })
    );
    expect(strength({ smile: 0.4, mouth: 0.3 })).toBeGreaterThan(surprise);
    expect(surprise).toBeGreaterThan(strength({ smile: 1 }));
  });
});
