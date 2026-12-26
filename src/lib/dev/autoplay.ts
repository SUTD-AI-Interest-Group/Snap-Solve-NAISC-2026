import type { Board } from '$lib/game/board';
import {
  EMPTY_GESTURES,
  EMPTY_HAND,
  type GameState,
  type GestureSnapshot,
  type HandGesture
} from '$lib/game/state';
import { getBoardArea } from '$lib/game/tick';
import type { PieceId, PlayerId, Point } from '$lib/vision/types';

/** Time to place one piece. Player 1 is quicker, so the match has a winner. */
const MOVE_MS: Record<PlayerId, number> = { p1: 1600, p2: 2300 };
const PICK_UP_AT = 0.25;
const ARRIVE_AT = 0.7;
const DROP_AT = 0.85;

const FRAMING_MS = 1200;

/** A move that puts one more piece where it belongs, or null if solved. */
export function nextMove(board: Board): { from: number; to: number } | null {
  const to = board.cells.findIndex((piece, cell) => piece !== cell);
  return to < 0 ? null : { from: board.cells.indexOf(to as PieceId), to };
}

/** What the camera would see if two players were playing well. */
export function autoplayGestures(state: GameState): GestureSnapshot {
  switch (state.phase) {
    case 'trackingCheck': {
      const hand = (x: number): HandGesture => ({
        ...EMPTY_HAND,
        present: true,
        cursor: { x, y: 0.6 }
      });
      return {
        p1: { left: hand(0.15), right: hand(0.35) },
        p2: { left: hand(0.65), right: hand(0.85) }
      };
    }
    case 'snip':
      return { p1: frame(state.p1, 0.25), p2: frame(state.p2, 0.75) };
    case 'solve': {
      const elapsedMs = state.startMs - state.remainingMs;
      return {
        p1: { left: drag(state.p1.board, 'p1', elapsedMs), right: EMPTY_HAND },
        p2: { left: drag(state.p2.board, 'p2', elapsedMs), right: EMPTY_HAND }
      };
    }
    default:
      return EMPTY_GESTURES;
  }
}

type SnipState = Extract<GameState, { phase: 'snip' }>['p1'];

/** Two pinches opening outwards from the middle of the player's half. */
function frame(snip: SnipState, centreX: number): { left: HandGesture; right: HandGesture } {
  const heldMs = snip.kind === 'framing' ? snip.holdMs : snip.kind === 'locked' ? FRAMING_MS : 0;
  const open = 0.3 + 0.7 * Math.min(1, heldMs / FRAMING_MS);
  const corner = (side: -1 | 1): HandGesture => ({
    present: true,
    pinch: 'holding',
    cursor: { x: centreX + side * 0.16 * open, y: 0.55 + side * 0.28 * open }
  });
  return { left: corner(-1), right: corner(1) };
}

function drag(board: Board, player: PlayerId, elapsedMs: number): HandGesture {
  const move = nextMove(board);
  if (!move) return EMPTY_HAND;
  const progress = (elapsedMs % MOVE_MS[player]) / MOVE_MS[player];
  const along = Math.min(1, Math.max(0, (progress - PICK_UP_AT) / (ARRIVE_AT - PICK_UP_AT)));
  const from = cellCentre(move.from, player);
  const to = cellCentre(move.to, player);
  return {
    present: true,
    pinch: progress >= PICK_UP_AT && progress < DROP_AT ? 'holding' : 'idle',
    cursor: { x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along }
  };
}

function cellCentre(cell: number, player: PlayerId): Point {
  const area = getBoardArea(player);
  return {
    x: area.x + (((cell % 3) + 0.5) / 3) * area.w,
    y: area.y + ((Math.floor(cell / 3) + 0.5) / 3) * area.h
  };
}
