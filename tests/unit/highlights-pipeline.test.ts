import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HighlightSession } from '../../src/lib/highlights/session';
import type { HighlightWindow } from '../../src/lib/highlights/selector';

vi.mock('../../src/lib/highlights/uploader', () => ({ uploadReel: vi.fn(async () => '/reel') }));

import {
  endRecap,
  pipeline,
  resetPipeline,
  runPipeline
} from '../../src/lib/highlights/pipeline.svelte';

const moment = (caption: string): HighlightWindow => ({
  kind: 'smile',
  player: 'p1',
  startMs: 0,
  endMs: 10_000,
  atMs: 7000,
  caption
});
const image = new Blob(['jpeg']);
const meta = { p1Name: 'Ann', p2Name: 'Bo', winner: 'p1' as const, durationMs: 1000 };
const settle = () => new Promise((r) => setTimeout(r));
const captions = () => pipeline.recap.map((m) => m.caption);

/** A match with one moment from play and the win, whose GIFs finish on demand. */
function match() {
  let filmed = () => {};
  const gifs: (() => void)[] = [];
  const session = {
    hurry() {},
    dispose() {},
    filmed: new Promise<void>((r) => (filmed = r)),
    filmedMoments: () => [moment('smile')],
    moreMoments: () => [moment('win')],
    footage: async () => [
      { tMs: 0, image },
      { tMs: 900, image }
    ],
    makeClip: (w: HighlightWindow) =>
      new Promise((r) => gifs.push(() => r({ ...w, gif: image, durationMs: 1000 })))
  };
  return { session: session as unknown as HighlightSession, filmed: () => filmed(), gifs };
}

afterEach(resetPipeline);

describe('runPipeline', () => {
  it('fills the recap without waiting for any GIF', async () => {
    const { session, filmed, gifs } = match();
    const done = runPipeline(session, meta);
    await settle();
    expect(captions()).toEqual(['smile']);
    expect(pipeline.recap[0].durationMs).toBe(1000);
    expect(pipeline.recapComplete).toBe(false);

    filmed();
    await settle();
    expect(captions()).toEqual(['smile', 'win']);
    expect(pipeline.recapComplete).toBe(true);
    expect(pipeline.highlights).toHaveLength(0);

    gifs[0]();
    await settle();
    gifs[1]();
    await done;
    expect(pipeline.highlights.map((h) => h.caption)).toEqual(['smile', 'win']);
    expect(pipeline.stage).toBe('ready');
  });

  it('holds no footage for a recap that was skipped', async () => {
    const { session, filmed } = match();
    void runPipeline(session, meta);
    await settle();
    endRecap();
    filmed();
    await settle();
    expect(captions()).toEqual([]);
  });
});
