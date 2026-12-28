import { describe, it, expect } from 'vitest';
import { FaceLog } from '../../src/lib/highlights/faceLog';
import type { Face } from '../../src/lib/vision/faces';
import type { Hand, PinchKind, PlayerHands } from '../../src/lib/vision/types';

const face = (x: number, size = 0.1, id = 0): Face => ({
  x,
  y: 0.5,
  size,
  eyes: [
    { x: x - 0.03, y: 0.46 },
    { x: x + 0.03, y: 0.46 }
  ],
  top: { x, y: 0.4 },
  scores: { id }
});
const hand = (x: number, y: number, pinch: PinchKind = 'idle'): Hand => ({
  id: 1,
  pinch,
  confidence: 1,
  landmarks: Array.from({ length: 21 }, () => ({ x, y, z: 0 }))
});
const NONE: PlayerHands = { left: null, right: null };
const hands = (p1: PlayerHands = NONE) => ({ p1, p2: NONE });
const SOLVE = { aspect: 16 / 9, watchHead: true };

describe('FaceLog', () => {
  it('gives each player the nearest face on their side', () => {
    const faces = [face(0.1, 0.05, 1), face(0.3, 0.12, 2), face(0.8, 0.1, 3)];
    const { p1, p2 } = new FaceLog().update(faces, hands(), 0, SOLVE);
    expect(p1?.scores).toEqual({ id: 2 });
    expect(p2?.scores).toEqual({ id: 3 });
  });

  it('sees hands on the head, for a second after they hide the face', () => {
    const log = new FaceLog();
    const holding = hands({ left: hand(0.23, 0.38), right: hand(0.37, 0.38) });
    expect(log.update([face(0.3)], holding, 0, SOLVE).p1).toMatchObject({ handsOnHead: true });
    expect(log.update([], holding, 900, SOLVE).p1).toEqual({
      scores: null,
      armsUp: false,
      handsOnHead: true
    });
    expect(log.update([], holding, 1100, SOLVE).p1).toBeNull();
  });

  it('is not fooled by one hand, pinching, hands away from the head or framing', () => {
    const cases: PlayerHands[] = [
      { left: hand(0.23, 0.38), right: null },
      { left: hand(0.23, 0.38, 'holding'), right: hand(0.37, 0.38) },
      { left: hand(0.1, 0.38), right: hand(0.45, 0.38) },
      { left: hand(0.23, 0.7), right: hand(0.37, 0.7) },
      { left: hand(0.35, 0.38), right: hand(0.37, 0.38) }
    ];
    for (const c of cases)
      expect(new FaceLog().update([face(0.3)], hands(c), 0, SOLVE).p1?.handsOnHead).toBe(false);
    const holding = hands({ left: hand(0.23, 0.38), right: hand(0.37, 0.38) });
    const snip = { ...SOLVE, watchHead: false };
    expect(new FaceLog().update([face(0.3)], holding, 0, snip).p1?.handsOnHead).toBe(false);
  });

  it('remembers where a face was, filling in between checks', () => {
    const log = new FaceLog();
    expect(log.at('p1', 0)).toBeNull();
    log.update([face(0.2)], hands(), 1000, SOLVE);
    log.update([face(0.3)], hands(), 1400, SOLVE);
    expect(log.at('p1', 1200)?.x).toBeCloseTo(0.25);
    expect(log.at('p1', 1400)?.x).toBeCloseTo(0.3);
    expect(log.at('p1', 2000)?.x).toBeCloseTo(0.3);
    expect(log.at('p1', 2600)).toBeNull();
    expect(log.at('p2', 1200)).toBeNull();
  });
});
