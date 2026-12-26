import { HIGHLIGHTS_CONFIG } from '$lib/config';
import type { GameState, HighlightEvent, Phase } from '$lib/game/state';
import { detectFaces, type Face } from '$lib/vision/faces';
import type { Frame, PlayerHands, PlayerId } from '$lib/vision/types';
import { LM } from '$lib/vision/types';
import { drawClipFrame } from '$lib/render/drawClipFrame';
import { ExpressionDetector, type FaceSample } from './expressions';
import { FrameWindow } from './frameWindow';
import { selectHighlights, type HighlightWindow } from './selector';

export type ClipFrame = { tMs: number; image: Blob };
export type Clip = HighlightWindow & { frames: ClipFrame[] };

/** Slow devices get fewer face checks, so they never take over ~10% of the time. */
const FACE_COST_FACTOR = 10;

const RECORDED: Phase[] = ['snip', 'countdown', 'solve', 'result'];

/**
 * Records one match. Created at the tracking check, where it learns each
 * player's resting face; frames and moments are kept from the snip phase on.
 */
export class HighlightSession {
  /** Match clock. Only advances while the game runs, so pauses never show up in a clip. */
  clockMs = 0;
  private events: HighlightEvent[] = [];
  private frames = new FrameWindow<Promise<Blob | null>>(HIGHLIGHTS_CONFIG.windowMs);
  private detector = new ExpressionDetector();
  private canvas = document.createElement('canvas');
  private nextCaptureMs = 0;
  private nextFaceMs = 0;
  private endedAtMs: number | null = null;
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
    const reactions = this.checkFaces(frame, video);
    if (!RECORDED.includes(state.phase)) return;
    this.started = true;

    if (this.clockMs >= this.nextCaptureMs) {
      this.nextCaptureMs = this.clockMs + 1000 / HIGHLIGHTS_CONFIG.captureFps - dtMs / 2;
      this.capture(state, video);
    }
    if (gameEvents.length + reactions.length > 0) {
      this.events.push(...gameEvents, ...reactions);
      this.frames.setPins(
        selectHighlights(this.events, this.names, HIGHLIGHTS_CONFIG.maxPinnedMoments)
      );
    }
  }

  /** True once the reaction to the final move has been filmed. */
  get done(): boolean {
    return this.endedAtMs !== null && this.clockMs - this.endedAtMs >= HIGHLIGHTS_CONFIG.winAfterMs;
  }

  /** The best moments with their frames. */
  async finish(): Promise<Clip[]> {
    const clips = await Promise.all(
      selectHighlights(this.events, this.names).map(async (window) => {
        const frames: ClipFrame[] = [];
        for (const f of this.frames.slice(window)) {
          const image = await f.data;
          if (image) frames.push({ tMs: f.tMs, image });
        }
        return { ...window, frames };
      })
    );
    return clips.filter((c) => c.frames.length > 1);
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
    // Compressed frames are ~25 KB each; raw ones would need ~600 MB for the window.
    const image = new Promise<Blob | null>((resolve) =>
      this.canvas.toBlob(resolve, 'image/jpeg', HIGHLIGHTS_CONFIG.jpegQuality)
    );
    this.frames.push(this.clockMs, image);
  }

  private checkFaces(frame: Frame, video: HTMLVideoElement): HighlightEvent[] {
    if (this.clockMs < this.nextFaceMs) return [];
    const startedAt = performance.now();
    let faces: Face[] = [];
    try {
      faces = detectFaces(video, startedAt);
    } catch (e) {
      // Highlights are a bonus; never let them stop the game.
      console.warn('face check failed (continuing):', e);
    }
    const costMs = performance.now() - startedAt;
    this.nextFaceMs =
      this.clockMs + Math.max(HIGHLIGHTS_CONFIG.faceIntervalMs, costMs * FACE_COST_FACTOR);
    return this.detector.update(assignFaces(faces, frame.players), this.clockMs);
  }
}

/** Nearest face in each half of the screen, matching how hands are assigned. */
export function assignFaces(
  faces: Face[],
  hands: Record<PlayerId, PlayerHands>
): Record<PlayerId, FaceSample> {
  const pick = (player: PlayerId): FaceSample => {
    const face = faces
      .filter((f) => f.x < 0.5 === (player === 'p1'))
      .sort((a, b) => b.size - a.size)[0];
    if (!face) return null;
    const { left, right } = hands[player];
    const armsUp = [left, right].every((h) => !!h && h.landmarks[LM.WRIST].y < face.y);
    return { scores: face.scores, armsUp };
  };
  return { p1: pick('p1'), p2: pick('p2') };
}
