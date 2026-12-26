import { GifBuilder, paletteFrames } from './gifEncode';
import type { ClipFrame } from './session';

const LAST_FRAME_MS = 100;

self.onmessage = async (event: MessageEvent<ClipFrame[]>) => {
  try {
    self.postMessage(await encode(event.data));
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};

async function encode(frames: ClipFrame[]): Promise<Blob> {
  const first = await createImageBitmap(frames[0].image);
  const { width, height } = first;
  const ctx = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;

  const pixels = async (f: ClipFrame) => {
    const bitmap = await createImageBitmap(f.image);
    // Scaled because switching cameras mid-game can change the frame size.
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return ctx.getImageData(0, 0, width, height).data;
  };

  const samples: Uint8ClampedArray[] = [];
  for (const i of paletteFrames(frames.length)) samples.push(await pixels(frames[i]));
  const gif = new GifBuilder(width, height, samples);
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i + 1];
    gif.add(await pixels(frames[i]), next ? next.tMs - frames[i].tMs : LAST_FRAME_MS);
  }
  return new Blob([gif.finish()], { type: 'image/gif' });
}
