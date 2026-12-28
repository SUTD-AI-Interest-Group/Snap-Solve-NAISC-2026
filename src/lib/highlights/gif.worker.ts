import { HIGHLIGHTS_CONFIG } from '$lib/config';
import { drawStickers } from '$lib/render/drawStickers';
import type { ClipFrame } from './clipMaker';
import { GifBuilder, paletteFrames } from './gifEncode';

export type GifWorkerMessage = { frames: ClipFrame[]; gentle: boolean } | 'hurry';

/** Rest this many times as long as each step took, to use about a quarter of one core. */
const REST_FACTOR = 3;

let gentle = false;

self.onmessage = async ({ data }: MessageEvent<GifWorkerMessage>) => {
  if (data === 'hurry') {
    gentle = false;
    return;
  }
  gentle = data.gentle;
  try {
    self.postMessage(await encode(data.frames));
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};

async function paced<T>(step: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  const result = await step();
  if (gentle) {
    const restMs = (performance.now() - startedAt) * REST_FACTOR;
    await new Promise((resolve) => setTimeout(resolve, restMs));
  }
  return result;
}

async function encode(frames: ClipFrame[]): Promise<Blob> {
  const first = await createImageBitmap(frames[0].image);
  const { width, height } = first;
  first.close();
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;

  const pixels = async (f: ClipFrame) => {
    const bitmap = await createImageBitmap(f.image);
    // Scaled because switching cameras mid-game can change the frame size.
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    if (f.overlay) drawStickers(ctx, f.overlay);
    return ctx.getImageData(0, 0, width, height).data;
  };

  const samples: Uint8ClampedArray[] = [];
  for (const i of paletteFrames(frames.length)) samples.push(await paced(() => pixels(frames[i])));
  const gif = await paced(async () => new GifBuilder(width, height, samples));
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i + 1];
    const delayMs = next ? next.tMs - frames[i].tMs : HIGHLIGHTS_CONFIG.lastFrameMs;
    await paced(async () => gif.add(await pixels(frames[i]), delayMs));
  }
  return new Blob([gif.finish()], { type: 'image/gif' });
}
