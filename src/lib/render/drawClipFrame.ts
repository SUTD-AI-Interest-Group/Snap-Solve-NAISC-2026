import type { GameState } from '$lib/game/state';
import { drawVideoMirrored } from './canvas';
import { drawBoard } from './drawPuzzle';
import { CANVAS_COLORS } from './theme';

const BOARD_FRACTION = 0.28;
/** Width that the sizes below were chosen for; other widths scale with it. */
const DESIGN_WIDTH = 480;
const MARGIN = 10;
// drawBoard's borders are sized for a full screen; draw large and scale down.
const BOARD_SCALE = 1 / 3;

/**
 * One frame of a highlight clip. Unlike the game screen, the video is undimmed
 * and the boards sit small in the corners, because the boards would otherwise
 * cover the faces the clip is about.
 */
export function drawClipFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  state: GameState
): void {
  drawVideoMirrored(ctx, video);
  if (state.phase !== 'solve' && state.phase !== 'result') return;

  const zoom = ctx.canvas.width / DESIGN_WIDTH;
  const width = DESIGN_WIDTH;
  const height = ctx.canvas.height / zoom;
  ctx.save();
  ctx.scale(zoom, zoom);

  const h = height * BOARD_FRACTION;
  const w = (h * width) / height / 1.5;
  const y = height - h - MARGIN;
  for (const [player, x, tint, name] of [
    [state.p1, MARGIN, CANVAS_COLORS.p1Board, CANVAS_COLORS.p1],
    [state.p2, width - w - MARGIN, CANVAS_COLORS.p2Board, CANVAS_COLORS.p2]
  ] as const) {
    ctx.save();
    ctx.scale(BOARD_SCALE, BOARD_SCALE);
    const k = 1 / BOARD_SCALE;
    drawBoard(ctx, player.board, player.pieces, { x: x * k, y: y * k, w: w * k, h: h * k }, tint);
    ctx.restore();

    ctx.save();
    ctx.font = "16px 'Lilita One', sans-serif";
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineJoin = 'round';
    ctx.strokeText(player.name, x + w / 2, y - 8, w);
    ctx.fillStyle = name;
    ctx.fillText(player.name, x + w / 2, y - 8, w);
    ctx.restore();
  }
  ctx.restore();
}
