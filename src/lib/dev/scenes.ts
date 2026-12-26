import { makeSolvedBoard, scrambleSwap, swap } from '$lib/game/board';
import type { GameState, PlayerSetup, Winner } from '$lib/game/state';
import { COUNTDOWN_MS, SOLVE_DURATION_MS } from '$lib/game/tick';

export const SCENES = [
  { id: 'splash', label: 'Title' },
  { id: 'nicknames', label: 'Names' },
  { id: 'trackingCheck', label: 'Hand check' },
  { id: 'snip', label: 'Snip' },
  { id: 'countdown', label: 'Countdown' },
  { id: 'solve', label: 'Solve' },
  { id: 'replay', label: 'Game over' },
  { id: 'final', label: 'Final screen' }
] as const;

export type SceneId = (typeof SCENES)[number]['id'];
export type ScenePlayers = { p1: PlayerSetup; p2: PlayerSetup };

const SAMPLE_SOLVE_MS = 83_450;

export function sceneOf(state: GameState, final: boolean): SceneId {
  if (state.phase === 'result') return final ? 'final' : 'replay';
  return state.phase;
}

/** The scene `step` places along, or null past either end. */
export function neighbour(id: SceneId, step: 1 | -1): SceneId | null {
  return SCENES[SCENES.findIndex((s) => s.id === id) + step]?.id ?? null;
}

/** The state each screen starts in, as if the players had just reached it. */
export function buildScene(id: SceneId, { p1, p2 }: ScenePlayers): GameState {
  const names = { p1Name: p1.name, p2Name: p2.name };
  switch (id) {
    case 'splash':
      return { phase: 'splash' };
    case 'nicknames':
      return { phase: 'nicknames', p1Name: '', p2Name: '' };
    case 'trackingCheck':
      return { phase: 'trackingCheck', ...names, p1Ready: 0, p2Ready: 0, autoCountdownMs: null };
    case 'snip':
      return { phase: 'snip', ...names, p1: { kind: 'idle' }, p2: { kind: 'idle' } };
    case 'countdown':
      return { phase: 'countdown', remainingMs: COUNTDOWN_MS, p1, p2 };
    case 'solve':
      return {
        phase: 'solve',
        remainingMs: SOLVE_DURATION_MS,
        startMs: SOLVE_DURATION_MS,
        p1: { ...p1, board: scrambleSwap() },
        p2: { ...p2, board: scrambleSwap() }
      };
    case 'replay':
    case 'final':
      return {
        phase: 'result',
        winner: 'p1',
        durationMs: SAMPLE_SOLVE_MS,
        p1: { ...p1, board: makeSolvedBoard() },
        p2: { ...p2, board: scrambleSwap() }
      };
  }
}

/**
 * Bring a solve to the point where the next tick ends it, so the ending runs
 * through the game's own rules.
 */
export function finishSolve(state: GameState, winner: Winner): GameState {
  if (state.phase !== 'solve') return state;
  if (winner === 'draw') {
    const board = swap(makeSolvedBoard(), 0, 1);
    return {
      ...state,
      remainingMs: 0,
      p1: { ...state.p1, board },
      p2: { ...state.p2, board }
    };
  }
  return { ...state, [winner]: { ...state[winner], board: makeSolvedBoard() } };
}
