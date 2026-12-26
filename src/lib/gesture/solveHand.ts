import type { Hand, PlayerHands } from '../vision/types';
import { getCursorPoint } from './cursor';

/**
 * The hand a player is solving with: the one nearest the middle of their board.
 * A hand that is holding a piece stays chosen until it lets go, or dragging to
 * the edge of the board would hand over to a resting hand and drop the piece.
 */
export function pickSolveHand(
  { left, right }: PlayerHands,
  boardCenterX: number,
  currentId: number | null
): Hand | null {
  if (!left || !right) return left ?? right;
  const current = [left, right].find((h) => h.id === currentId);
  if (current?.pinch === 'holding') return current;
  const distance = (h: Hand) => Math.abs(getCursorPoint(h).x - boardCenterX);
  return distance(left) <= distance(right) ? left : right;
}
