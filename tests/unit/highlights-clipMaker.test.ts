import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HighlightWindow } from '../../src/lib/highlights/selector';

type Job = { resolve: (gif: Blob) => void; reject: (e: Error) => void; hurry: AbortSignal };
const jobs: Job[] = [];
vi.mock('../../src/lib/highlights/clipper', () => ({
  framesToGif: (_frames: unknown, stop: AbortSignal, hurry: AbortSignal) =>
    new Promise<Blob>((resolve, reject) => {
      stop.addEventListener('abort', () => reject(new Error('stopped')));
      jobs.push({ resolve, reject, hurry });
    })
}));

import { ClipMaker } from '../../src/lib/highlights/clipMaker';

const moment = (startMs: number): HighlightWindow => ({
  kind: 'smile',
  player: 'p1',
  startMs,
  endMs: startMs + 10_000,
  atMs: startMs + 7000,
  caption: 'Ann is all smiles'
});
const image = new Blob(['jpeg']);
const gif = new Blob(['gif']);
const framesOf = async (w: HighlightWindow) => [
  { tMs: w.startMs, image },
  { tMs: w.startMs + 500, image }
];
const settle = () => new Promise((r) => setTimeout(r));

describe('ClipMaker', () => {
  beforeEach(() => void (jobs.length = 0));

  it('makes one clip at a time during play and reuses it afterwards', async () => {
    const maker = new ClipMaker(framesOf);
    const [a, b] = [moment(0), moment(20_000)];
    maker.prepare([a, b]);
    maker.prepare([a, b]);
    await settle();
    expect(jobs).toHaveLength(1);
    jobs[0].resolve(gif);
    await settle();
    expect(await maker.make(a)).toMatchObject({ gif, durationMs: 600 });
    maker.prepare([a, b]);
    await settle();
    expect(jobs).toHaveLength(2);
  });

  it('holds back until told to hurry', async () => {
    const maker = new ClipMaker(framesOf);
    maker.prepare([moment(0)]);
    await settle();
    expect(jobs[0].hurry.aborted).toBe(false);
    maker.hurry();
    expect(jobs[0].hurry.aborted).toBe(true);
  });

  it('gives null for a failed clip and does not retry it', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const maker = new ClipMaker(framesOf);
    const clip = maker.make(moment(0));
    await settle();
    jobs[0].reject(new Error('out of memory'));
    expect(await clip).toBeNull();
    maker.prepare([moment(0)]);
    await settle();
    expect(jobs).toHaveLength(1);
  });

  it('forgets clips that are out of the running, and stops when disposed', async () => {
    const maker = new ClipMaker(framesOf);
    maker.prepare([moment(0)]);
    await settle();
    jobs[0].resolve(gif);
    await settle();
    maker.keepOnly([]);
    const again = maker.make(moment(0));
    await settle();
    expect(jobs).toHaveLength(2);
    maker.dispose();
    expect(await again).toBeNull();
  });
});
