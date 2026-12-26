import { describe, it, expect } from 'vitest';
import { GifBuilder, paletteFrames } from '../../src/lib/highlights/gifEncode';

const W = 64;
const H = 48;

/** A gradient with camera-like noise and a red square that moves right each frame. */
function frame(n: number): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const inSquare = x >= n * 4 && x < n * 4 + 8 && y >= 10 && y < 18;
      const noise = ((x * 31 + y * 17 + n * 7) % 5) - 2;
      const rgb = inSquare ? [220, 30, 30] : [x * 3 + noise, y * 4 + noise, 90 + noise];
      px.set([...rgb, 255], (y * W + x) * 4);
    }
  return px;
}

describe('GifBuilder', () => {
  const frames = Array.from({ length: 10 }, (_, i) => frame(i));
  const build = (list: Uint8ClampedArray[]) => {
    const gif = new GifBuilder(W, H, list.slice(0, 3));
    list.forEach((f) => gif.add(f, 100));
    return gif.finish();
  };

  it('writes a looping GIF with every frame', () => {
    const bytes = build(frames);
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.startsWith('GIF89a')).toBe(true);
    expect(text).toContain('NETSCAPE2.0');
    expect(bytes.at(-1)).toBe(0x3b);
    // One graphic control extension per frame, each with a 10 cs delay.
    const controls = [...bytes.keys()].filter(
      (i) => bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 4 && bytes[i + 7] === 0
    );
    expect(controls).toHaveLength(frames.length);
    expect(controls.every((i) => bytes[i + 4] === 10)).toBe(true);
  });

  it('spends little on pixels that only carry noise', () => {
    const one = build(frames.slice(0, 1)).length;
    const perExtraFrame = (build(frames).length - one) / (frames.length - 1);
    expect(perExtraFrame).toBeLessThan(one / 5);
  });
});

describe('paletteFrames', () => {
  it('spreads samples over the clip without exceeding it', () => {
    expect(paletteFrames(3)).toEqual([0, 1, 2]);
    const many = paletteFrames(100);
    expect(many).toHaveLength(10);
    expect(many.at(-1)).toBeLessThan(100);
  });
});
