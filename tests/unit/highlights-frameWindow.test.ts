import { describe, it, expect } from 'vitest';
import { FrameWindow } from '../../src/lib/highlights/frameWindow';

function fill(w: FrameWindow<number>, from: number, to: number, step = 1000) {
  for (let t = from; t <= to; t += step) w.push(t, t);
}

describe('FrameWindow', () => {
  it('drops the oldest frames once the window is full', () => {
    const w = new FrameWindow<number>(120_000);
    fill(w, 0, 300_000);
    expect(w.size).toBe(121);
    expect(w.slice({ startMs: 0, endMs: 179_000 })).toEqual([]);
  });

  it('keeps pinned frames, including ones filmed after pinning', () => {
    const w = new FrameWindow<number>(120_000);
    fill(w, 0, 10_000);
    w.setPins([{ startMs: 3000, endMs: 13_000 }]);
    fill(w, 11_000, 300_000);
    const kept = w.slice({ startMs: 3000, endMs: 13_000 }).map((f) => f.tMs);
    expect(kept).toHaveLength(11);
    expect(kept).toEqual([...kept].sort((a, b) => a - b));
    expect(w.size).toBe(121 + 11);
  });

  it('releases old frames when their pin goes away', () => {
    const w = new FrameWindow<number>(120_000);
    w.setPins([{ startMs: 0, endMs: 10_000 }]);
    fill(w, 0, 300_000);
    w.setPins([]);
    expect(w.size).toBe(121);
  });
});
