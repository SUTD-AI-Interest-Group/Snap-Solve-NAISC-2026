import { HIGHLIGHTS_CONFIG } from '$lib/config';
import type { GameState, HighlightEvent, Phase } from '$lib/game/state';
import type { FaceCheck } from '$lib/vision/faces';
import { findFaces } from '$lib/vision/tracking';
import type { Frame, PlayerId } from '$lib/vision/types';
import { drawClipFrame } from '$lib/render/drawClipFrame';
import { ClipMaker, type Clip, type ClipFrame } from './clipMaker';
import { ExpressionDetector } from './expressions';
import { FaceLog } from './faceLog';
import { FrameWindow } from './frameWindow';
import { selectHighlights, stickersFromMs, type HighlightWindow } from './selector';

/** For the dev panel. */
export const reactionStats: {
  readings: ExpressionDetector['readings'] | null;
  costMs: number;
  gapMs: number;
} = { readings: null, costMs: 0, gapMs: 0 };

/** When to look at faces next. Slow devices look less often. */
export const nextFaceCheck = (seenMs: number, costMs: number): number =>
  seenMs + Math.max(HIGHLIGHTS_CONFIG.faceIntervalMs, costMs * HIGHLIGHTS_CONFIG.faceRestFactor);

const RECORDED: Phase[] = ['snip', 'countdown', 'solve', 'result'];

/**
 * Records one match. Created at the tracking check, where it learns each
 * player's resting face; frames and moments are kept from the snip phase on.
 * The best moments become GIFs in the background while the game is played.
 */
export class HighlightSession {
  /** Match clock. Only advances while the game runs, so pauses never show up in a clip. */
  clockMs = 0;
  private events: HighlightEvent[] = [];
  private frames = new FrameWindow<Promise<Blob | null>>(HIGHLIGHTS_CONFIG.windowMs);
  private detector = new ExpressionDetector();
  private faces = new FaceLog();
  private canvas = document.createElement('canvas');
  private nextCaptureMs = 0;
  private nextFaceMs = 0;
  private lastFaceMs = 0;
  /** Expressions seen since the last update. */
  private reactions: HighlightEvent[] = [];
  private endedAtMs: number | null = null;
  private maker = new ClipMaker((w) => this.footage(w));
  /** Moments worth a GIF already. One fewer than we ship, because the win takes a place. */
  private leading: HighlightWindow[] = [];
  private markFilmed = () => {};
  /** Resolves once the reaction to the final move has been filmed. */
  readonly filmed = new Promise<void>((resolve) => (this.markFilmed = resolve));
  /** True once filming has begun. */
  started = false;

  constructor(private names: Record<PlayerId, string>) {}

  /** Call once per running game frame, after tick(). */
  update(
    dtMs: number,
    state: GameState,
    gameEvents: HighlightEvent[],
    frame: Frame,
    video: HTMLVideoElement
  ): void {
    this.clockMs += dtMs;
    if (state.phase === 'result') this.endedAtMs ??= this.clockMs;
    if (this.clockMs >= this.nextFaceMs) void this.checkFaces(state.phase, frame, video);
    const reactions = this.reactions.splice(0);
    if (!RECORDED.includes(state.phase)) return;
    this.started = true;

    if (this.clockMs >= this.nextCaptureMs) {
      this.nextCaptureMs = this.clockMs + 1000 / HIGHLIGHTS_CONFIG.captureFps - dtMs / 2;
      this.capture(state, video);
    }
    if (gameEvents.length + reactions.length > 0) {
      this.events.push(...gameEvents, ...reactions);
      const pins = selectHighlights(this.events, this.names, HIGHLIGHTS_CONFIG.maxPinnedMoments);
      this.frames.setPins(pins);
      this.maker.keepOnly(pins);
      this.leading = pins.slice(0, HIGHLIGHTS_CONFIG.maxHighlightsPerGame - 1);
    }
    if (!this.ended) this.maker.prepare(this.leading.filter((w) => this.isFilmed(w)));
    if (this.done) this.markFilmed();
  }

  get ended(): boolean {
    return this.endedAtMs !== null;
  }

  /** True once the reaction to the final move has been filmed. */
  get done(): boolean {
    return this.endedAtMs !== null && this.clockMs - this.endedAtMs >= HIGHLIGHTS_CONFIG.winAfterMs;
  }

  /** The best moments that are completely filmed, in the order they happened. */
  filmedMoments(max: number): HighlightWindow[] {
    return selectHighlights(this.events, this.names, max)
      .filter((w) => this.isFilmed(w))
      .sort((a, b) => a.startMs - b.startMs);
  }

  /** What to add to the moments already chosen, once everything is filmed. */
  moreMoments(chosen: HighlightWindow[]): HighlightWindow[] {
    return selectHighlights(this.events, this.names, undefined, chosen)
      .slice(chosen.length)
      .sort((a, b) => a.startMs - b.startMs);
  }

  /** Null if the clip couldn't be made. */
  makeClip(window: HighlightWindow): Promise<Clip | null> {
    return this.maker.make(window);
  }

  /** Make clips at full speed, now that no hands are being tracked. */
  hurry(): void {
    this.maker.hurry();
  }

  /** Release all footage and stop making clips. */
  dispose(): void {
    this.maker.dispose();
    this.frames.clear();
  }

  private isFilmed(w: HighlightWindow): boolean {
    return w.endMs <= this.clockMs;
  }

  /** The frames of a moment, which can be shown before it is a clip. */
  async footage(window: HighlightWindow): Promise<ClipFrame[]> {
    const frames: ClipFrame[] = [];
    for (const f of this.frames.slice(window)) {
      const image = await f.data;
      if (!image) continue;
      frames.push({
        tMs: f.tMs,
        image,
        overlay: {
          kind: window.kind,
          player: window.player,
          ageMs: f.tMs - stickersFromMs(window),
          face: this.faces.at(window.player, f.tMs)
        }
      });
    }
    return frames;
  }

  private capture(state: GameState, video: HTMLVideoElement): void {
    if (!video.videoWidth) return;
    const w = HIGHLIGHTS_CONFIG.frameWidth;
    const h = Math.round((w * video.videoHeight) / video.videoWidth);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    drawClipFrame(ctx, video, state);
    // Compressed frames are ~40 KB each; raw ones would need over 1 GB for the window.
    const image = new Promise<Blob | null>((resolve) =>
      this.canvas.toBlob(resolve, 'image/jpeg', HIGHLIGHTS_CONFIG.jpegQuality)
    );
    this.frames.push(this.clockMs, image);
  }

  private async checkFaces(phase: Phase, frame: Frame, video: HTMLVideoElement): Promise<void> {
    const seenMs = this.clockMs;
    this.nextFaceMs = Infinity; // one check at a time
    let check: FaceCheck = { faces: [], costMs: 0 };
    try {
      check = await findFaces(video);
    } catch (e) {
      // Highlights are a bonus; never let them stop the game.
      console.warn('face check failed (continuing):', e);
    }
    this.nextFaceMs = nextFaceCheck(seenMs, check.costMs);
    const samples = this.faces.update(check.faces, frame.players, seenMs, {
      aspect: video.videoWidth / video.videoHeight || 16 / 9,
      // Framing a snip also puts both hands beside the face.
      watchHead: phase === 'solve' || phase === 'result'
    });
    this.reactions.push(...this.detector.update(samples, seenMs));
    Object.assign(reactionStats, {
      readings: this.detector.readings,
      costMs: check.costMs,
      gapMs: seenMs - this.lastFaceMs
    });
    this.lastFaceMs = seenMs;
  }
}
