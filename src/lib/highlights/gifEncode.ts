import { GIFEncoder, quantize, applyPalette } from 'gifenc';

/** Colour change, summed over R, G and B, below which a pixel counts as unchanged. */
const STILL_THRESHOLD = 30;
const PALETTE_SAMPLE_FRAMES = 10;
const PALETTE_PIXEL_STEP = 7;

/**
 * Build a GIF one frame at a time. All frames share one palette, so colours
 * don't flicker, and pixels that haven't visibly changed are left transparent.
 * That hides camera noise and shrinks the file a lot.
 */
export class GifBuilder {
  private gif = GIFEncoder();
  private shown: Uint8ClampedArray | null = null;
  private palette: number[][];
  private transparentIndex: number;

  constructor(
    private width: number,
    private height: number,
    samples: Uint8ClampedArray[]
  ) {
    const colours = quantize(thin(samples), 255);
    this.transparentIndex = colours.length;
    this.palette = colours;
  }

  add(rgba: Uint8ClampedArray, delayMs: number): void {
    const { width, height, palette, transparentIndex } = this;
    const index = applyPalette(rgba, palette);
    if (!this.shown) {
      this.shown = rgba.slice();
      this.gif.writeFrame(index, width, height, {
        palette: [...palette, [0, 0, 0]],
        delay: delayMs
      });
      return;
    }
    const shown = this.shown;
    for (let i = 0, p = 0; i < index.length; i++, p += 4) {
      const change =
        Math.abs(rgba[p] - shown[p]) +
        Math.abs(rgba[p + 1] - shown[p + 1]) +
        Math.abs(rgba[p + 2] - shown[p + 2]);
      if (change < STILL_THRESHOLD) {
        index[i] = transparentIndex;
      } else {
        shown[p] = rgba[p];
        shown[p + 1] = rgba[p + 1];
        shown[p + 2] = rgba[p + 2];
      }
    }
    // dispose 1 keeps the previous picture under the transparent pixels.
    this.gif.writeFrame(index, width, height, {
      transparent: true,
      transparentIndex,
      dispose: 1,
      delay: delayMs
    });
  }

  finish(): Uint8Array<ArrayBuffer> {
    this.gif.finish();
    return this.gif.bytes();
  }
}

/** Positions of the frames to build the palette from, spread over the clip. */
export function paletteFrames(count: number): number[] {
  const n = Math.min(count, PALETTE_SAMPLE_FRAMES);
  return Array.from({ length: n }, (_, i) => Math.floor((i * count) / n));
}

function thin(samples: Uint8ClampedArray[]): Uint8Array {
  const out: number[] = [];
  for (const s of samples)
    for (let p = 0; p < s.length; p += 4 * PALETTE_PIXEL_STEP)
      out.push(s[p], s[p + 1], s[p + 2], 255);
  return new Uint8Array(out);
}
