import { describe, it, expect } from 'vitest';
import { fitStage } from '../../src/lib/render/stage';

describe('fitStage', () => {
  it('fills a 16:9 screen', () => {
    expect(fitStage(1920, 1080, 1280, 720)).toEqual({ w: 1920, h: 1080 });
  });

  it('fills a 16:10 Android tablet', () => {
    expect(fitStage(1280, 800, 1280, 720)).toEqual({ w: 1280, h: 800 });
  });

  it('letterboxes a 4:3 iPad instead of squashing the picture', () => {
    const s = fitStage(1024, 768, 1280, 720);
    expect(s.w).toBe(1024);
    expect(s.h).toBeLessThan(768);
    expect(16 / 9 / (s.w / s.h)).toBeCloseTo(1.12, 2);
  });

  it('pillarboxes a very wide window', () => {
    const s = fitStage(2560, 1080, 1280, 720);
    expect(s.h).toBe(1080);
    expect(s.w).toBeLessThan(2560);
  });

  it('falls back to the viewport until the video has a size', () => {
    expect(fitStage(1024, 768, 0, 0)).toEqual({ w: 1024, h: 768 });
  });
});
