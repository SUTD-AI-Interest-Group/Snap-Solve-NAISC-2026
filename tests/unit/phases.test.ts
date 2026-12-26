import { describe, it, expect } from 'vitest';
import { canPause, isHandsPhase } from '../../src/lib/game/state';

describe('phase helpers', () => {
  it('lobby screens neither pause nor use hands', () => {
    for (const p of ['splash', 'nicknames'] as const) {
      expect(isHandsPhase(p)).toBe(false);
      expect(canPause(p)).toBe(false);
    }
  });

  it('camera-driven phases do both', () => {
    for (const p of ['trackingCheck', 'snip', 'countdown', 'solve'] as const) {
      expect(isHandsPhase(p)).toBe(true);
      expect(canPause(p)).toBe(true);
    }
  });

  it('the result screen can be paused but does not need hands', () => {
    expect(isHandsPhase('result')).toBe(false);
    expect(canPause('result')).toBe(true);
  });
});
