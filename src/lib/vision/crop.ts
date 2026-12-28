import { SIDE_WIDTH, sideStart } from './sides';
import type { Picture, Rect } from './types';

/** More detail than this only costs time; the models work on small images. */
const MAX_CROP_HEIGHT = 720;

export type Canvas = HTMLCanvasElement | OffscreenCanvas;

/** Null outside a browser. */
export function newCanvas(width: number, height: number): Canvas | null {
  if (typeof document === 'undefined')
    return typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(width, height);
  return Object.assign(document.createElement('canvas'), { width, height });
}

export const context2d = (canvas: Canvas) =>
  canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;

/**
 * MediaPipe decides from the browser's name whether it can draw in a worker, and
 * wrongly says no to Chrome on iPad. Giving it a canvas skips that check.
 */
export function workerCanvas(): OffscreenCanvas | undefined {
  if (typeof document !== 'undefined' || typeof OffscreenCanvas === 'undefined') return undefined;
  return new OffscreenCanvas(1, 1);
}

const crops = new Map<string, Canvas | null>();

export function sizeOf(picture: Picture): { width: number; height: number } {
  return 'videoWidth' in picture
    ? { width: picture.videoWidth, height: picture.videoHeight }
    : { width: picture.width, height: picture.height };
}

/**
 * Copy part of the picture, given in fractions of it, at up to `maxHeight` tall.
 * Copies with the same name share a canvas, so read one before making the next.
 */
export function crop(
  picture: Picture,
  part: Rect,
  name: string,
  maxHeight = MAX_CROP_HEIGHT
): Canvas | null {
  const { width, height } = sizeOf(picture);
  if (!width || !height) return null;
  const scale = Math.min(1, maxHeight / (part.h * height));
  const w = Math.round(part.w * width * scale);
  const h = Math.round(part.h * height * scale);
  const canvas = crops.get(name) ?? newCanvas(w, h);
  crops.set(name, canvas);
  if (!canvas) return null;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = context2d(canvas);
  if (!ctx) return null;
  const { x, y } = part;
  ctx.drawImage(picture, x * width, y * height, part.w * width, part.h * height, 0, 0, w, h);
  return canvas;
}

/** One player's side of the picture. */
export const cropSide = (picture: Picture, side: number): Canvas | null =>
  crop(picture, { x: sideStart(side), y: 0, w: SIDE_WIDTH, h: 1 }, `side ${side}`);
