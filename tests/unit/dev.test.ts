import { describe, it, expect } from 'vitest';
import { autoplayGestures, nextMove } from '../../src/lib/dev/autoplay';
import {
  SCENES,
  buildScene,
  finishSolve,
  neighbour,
  sceneOf,
  type ScenePlayers
} from '../../src/lib/dev/scenes';
import { makeSolvedBoard, scrambleSwap, swap } from '../../src/lib/game/board';
import { EMPTY_GESTURES, type GameState, type HighlightEvent } from '../../src/lib/game/state';
import { tick } from '../../src/lib/game/tick';

const setup = (name: string) => ({ name, snip: {} as ImageBitmap, pieces: [] });
const players: ScenePlayers = { p1: setup('Ann'), p2: setup('Ben') };

/** Auto-play until the phase changes. */
function playOut(start: GameState, dtMs: number) {
  let state = start;
  const events: HighlightEvent[] = [];
  let elapsedMs = 0;
  while (state.phase === start.phase && elapsedMs < 60_000) {
    if (state.phase === 'snip' && state.p1.kind === 'locked' && state.p2.kind === 'locked') break;
    elapsedMs += dtMs;
    const result = tick(state, { type: 'tick', dtMs, tMs: elapsedMs }, autoplayGestures(state));
    state = result.state;
    events.push(...result.events);
  }
  return { state, events, elapsedMs };
}

describe('dev scenes', () => {
  it('opens the screen it was asked for', () => {
    for (const { id } of SCENES) expect(sceneOf(buildScene(id, players), id === 'final')).toBe(id);
  });

  it('steps through in order and stops at the ends', () => {
    expect(neighbour('splash', -1)).toBeNull();
    expect(neighbour('solve', 1)).toBe('replay');
    expect(neighbour('final', 1)).toBeNull();
  });

  it.each(['p1', 'p2', 'draw'] as const)('ends a solve through the game rules: %s', (winner) => {
    const almost = finishSolve(buildScene('solve', players), winner);
    const { state } = tick(almost, { type: 'tick', dtMs: 33 }, EMPTY_GESTURES);
    expect(state).toMatchObject({ phase: 'result', winner });
  });
});

describe('auto-play', () => {
  it('knows when a board is done', () => {
    expect(nextMove(makeSolvedBoard())).toBeNull();
    expect(nextMove(swap(makeSolvedBoard(), 2, 7))).toEqual({ from: 7, to: 2 });
    expect(nextMove(scrambleSwap())).not.toBeNull();
  });

  // 33 ms is a normal camera; 100 ms is the slowest the frame loop runs.
  it.each([33, 100])('gets through every hand-tracked screen at %i ms a frame', (dtMs) => {
    expect(playOut(buildScene('trackingCheck', players), dtMs).state.phase).toBe('snip');

    const snip = playOut(buildScene('snip', players), dtMs).state;
    expect(snip).toMatchObject({ p1: { kind: 'locked' }, p2: { kind: 'locked' } });

    const { state, events } = playOut(buildScene('solve', players), dtMs);
    expect(state.phase).toBe('result');
    const swaps = events.filter((e) => e.kind === 'swap');
    expect(swaps.every((e) => e.correctAfter > e.correctBefore)).toBe(true);
  });
});
