import { describe, it, expect } from 'vitest';
import { HIGHLIGHT_KINDS } from '../../src/lib/highlights/selector';
import type { FacePoint } from '../../src/lib/highlights/faceLog';
import { WORDS, drawStickers, type Overlay } from '../../src/lib/render/drawStickers';
import { SPRITES, canWrite, type Context2D } from '../../src/lib/render/pixelArt';

type Box = { x: number; y: number; w: number; h: number; fill: string };

/** A canvas that only notes the rectangles drawn on it. */
function draw(overlay: Overlay, width = 640, height = 360): Box[] {
  const boxes: Box[] = [];
  const ctx = {
    canvas: { width, height },
    fillStyle: '',
    save() {},
    restore() {},
    fillRect(x: number, y: number, w: number, h: number) {
      boxes.push({ x, y, w, h, fill: this.fillStyle });
    }
  };
  drawStickers(ctx as unknown as Context2D, overlay);
  return boxes;
}

const faceAt = (x: number, y: number): FacePoint => ({
  x,
  y,
  size: 0.12,
  eyes: [
    { x: x - 0.04, y: y - 0.03 },
    { x: x + 0.04, y: y - 0.03 }
  ],
  top: { x, y: y - 0.12 }
});

describe('drawStickers', () => {
  it('can spell every word', () => {
    for (const word of Object.values(WORDS)) expect(canWrite(word), word).toBe(true);
  });

  it('has sprites with even rows', () => {
    for (const [name, rows] of Object.entries(SPRITES))
      expect(new Set(rows.map((r) => r.length)).size, name).toBe(1);
  });

  it.each(HIGHLIGHT_KINDS)('draws %s, with or without a face, on whole pixels', (kind) => {
    for (const face of [faceAt(0.3, 0.5), null])
      for (const ageMs of [0, 500, 2500, 5000]) {
        const boxes = draw({ kind, player: 'p1', ageMs, face });
        expect(boxes.length).toBeGreaterThan(0);
        for (const b of boxes)
          for (const v of [b.x, b.y, b.w, b.h]) expect(Number.isInteger(v)).toBe(true);
      }
  });

  it('draws nothing before the moment', () => {
    expect(draw({ kind: 'smile', player: 'p1', ageMs: -1, face: null })).toEqual([]);
  });

  it('keeps the word on screen when the face is in a corner', () => {
    const word = (x: number, y: number) =>
      draw({ kind: 'comeback', player: 'p1', ageMs: 1500, face: faceAt(x, y) }).filter(
        (b) => b.w === 15
      );
    for (const [x, y] of [
      [0.02, 0.05],
      [0.98, 0.05]
    ]) {
      const boxes = word(x, y);
      expect(boxes.length).toBeGreaterThan(0);
      expect(Math.min(...boxes.map((b) => b.x))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...boxes.map((b) => b.x + b.w))).toBeLessThanOrEqual(640);
      expect(Math.min(...boxes.map((b) => b.y))).toBeGreaterThanOrEqual(0);
    }
  });

  it('grows with the picture', () => {
    const overlay: Overlay = { kind: 'streak', player: 'p2', ageMs: 1000, face: null };
    const widest = (width: number, height: number) =>
      Math.max(...draw(overlay, width, height).map((b) => b.w));
    expect(widest(1280, 720)).toBe(2 * widest(640, 360));
  });
});
