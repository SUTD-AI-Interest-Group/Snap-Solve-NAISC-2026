import { HIGHLIGHTS_CONFIG } from '$lib/config';
import type { Overlay } from '$lib/render/drawStickers';
import { framesToGif } from './clipper';
import type { HighlightWindow } from './selector';

export type ClipFrame = {
  tMs: number;
  image: Blob;
  /** Stickers to draw on the picture when it is shown. */
  overlay?: Overlay;
};
export type Clip = HighlightWindow & { gif: Blob; durationMs: number };

const keyOf = (w: HighlightWindow): string =>
  [w.kind, w.player, w.startMs, w.endMs, w.caption].join('|');

/**
 * Turns moments into GIFs. While the game runs it works on one at a time and
 * holds back, so hand tracking stays smooth; `hurry()` lifts that at the end.
 */
export class ClipMaker {
  /** Finished and running clips. A clip that failed stays as null, so it isn't retried. */
  private clips = new Map<string, Promise<Clip | null>>();
  private busy = false;
  private stop = new AbortController();
  private rush = new AbortController();

  constructor(private framesOf: (w: HighlightWindow) => Promise<ClipFrame[]>) {}

  /** Start on the first of these that has no clip yet, unless one is being made. */
  prepare(windows: HighlightWindow[]): void {
    if (this.busy) return;
    const next = windows.find((w) => !this.clips.has(keyOf(w)));
    if (next) void this.make(next);
  }

  make(window: HighlightWindow): Promise<Clip | null> {
    const key = keyOf(window);
    let clip = this.clips.get(key);
    if (!clip) {
      this.busy = true;
      clip = this.encode(window).finally(() => (this.busy = false));
      this.clips.set(key, clip);
    }
    return clip;
  }

  /** Forget clips of moments that are out of the running. */
  keepOnly(windows: HighlightWindow[]): void {
    const wanted = new Set(windows.map(keyOf));
    for (const key of this.clips.keys()) if (!wanted.has(key)) this.clips.delete(key);
  }

  hurry(): void {
    this.rush.abort();
  }

  dispose(): void {
    this.stop.abort();
    this.clips.clear();
  }

  private async encode(window: HighlightWindow): Promise<Clip | null> {
    try {
      const frames = await this.framesOf(window);
      if (frames.length < 2) return null;
      const gif = await framesToGif(frames, this.stop.signal, this.rush.signal);
      const durationMs = frames[frames.length - 1].tMs - frames[0].tMs;
      return { ...window, gif, durationMs: durationMs + HIGHLIGHTS_CONFIG.lastFrameMs };
    } catch (e) {
      if (!this.stop.signal.aborted) console.error(`making the ${window.kind} clip failed:`, e);
      return null;
    }
  }
}
