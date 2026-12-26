import { HIGHLIGHTS_CONFIG } from '$lib/config';
import type { GameMeta } from '$lib/game/state';
import type { ClipFrame } from './clipMaker';
import type { HighlightWindow } from './selector';
import type { HighlightSession } from './session';
import { uploadReel } from './uploader';

/**
 * `recording` and `clipping` mean more clips may still come. `local` means the
 * clips are ready but couldn't be uploaded; `none` means there are no clips.
 */
export type PipelineStage = 'recording' | 'clipping' | 'uploading' | 'ready' | 'local' | 'none';

export type PipelineHighlight = {
  kind: HighlightWindow['kind'];
  caption: string;
  gif: Blob;
  durationMs: number;
  /** Object URL for showing and saving the GIF on this device. */
  url: string;
};

/** A moment for the recap, played from its frames so it needn't wait for a GIF. */
export type RecapMoment = { caption: string; frames: ClipFrame[]; durationMs: number };

type Pipeline = {
  recap: RecapMoment[];
  /** True once no more moments will join the recap. */
  recapComplete: boolean;
  stage: PipelineStage;
  landingUrl: string | null;
  highlights: PipelineHighlight[];
};

const initial = (): Pipeline => ({
  recap: [],
  recapComplete: false,
  stage: 'recording',
  landingUrl: null,
  highlights: []
});

export const pipeline = $state<Pipeline>(initial());

let running: AbortController | null = null;

export function resetPipeline(): void {
  running?.abort();
  running = null;
  pipeline.highlights.forEach((h) => URL.revokeObjectURL(h.url));
  Object.assign(pipeline, initial());
}

/** Queue a moment for the recap. */
export function addToRecap(caption: string, frames: ClipFrame[]): void {
  if (pipeline.recapComplete || frames.length < 2) return;
  const durationMs = frames[frames.length - 1].tMs - frames[0].tMs + HIGHLIGHTS_CONFIG.lastFrameMs;
  pipeline.recap.push({ caption, frames, durationMs });
}

/** The recap is over or was skipped. Its frames can go; the clips are kept apart. */
export function endRecap(): void {
  pipeline.recap = [];
  pipeline.recapComplete = true;
}

/** Let go of every clip on this device and stop making more. */
export function dropClips(): void {
  resetPipeline();
  pipeline.stage = 'none';
}

/**
 * Let go of footage the players no longer need. Clips that couldn't be uploaded
 * stay, because this device has the only copy.
 */
export function dropLeftovers(): void {
  if (pipeline.stage === 'local') return;
  const { stage, landingUrl } = pipeline;
  dropClips();
  // The QR code still works.
  if (stage === 'ready') Object.assign(pipeline, { stage, landingUrl });
}

/**
 * Finish a match's clips and upload them. Call as soon as the game ends: moments
 * already filmed go to the recap right away, while the final reaction is filmed
 * and the clips are made.
 */
export async function runPipeline(session: HighlightSession, meta: GameMeta): Promise<void> {
  resetPipeline();
  const { signal } = (running = new AbortController());
  signal.addEventListener('abort', () => session.dispose());
  session.hurry();

  const recap = async (windows: HighlightWindow[]) => {
    for (const w of windows) {
      const frames = await session.footage(w);
      if (signal.aborted) return;
      addToRecap(w.caption, frames);
    }
  };
  const finishClips = async (windows: HighlightWindow[]) => {
    for (const w of windows) {
      const clip = await session.makeClip(w);
      if (signal.aborted) return;
      if (!clip) continue;
      const { kind, caption, gif, durationMs } = clip;
      const url = URL.createObjectURL(gif);
      pipeline.highlights.push({ kind, caption, gif, durationMs, url });
    }
  };

  // The last place is kept for the ending.
  const chosen = session.filmedMoments(HIGHLIGHTS_CONFIG.maxHighlightsPerGame - 1);
  await recap(chosen);
  const firstClips = finishClips(chosen);
  await session.filmed;
  if (signal.aborted) return;
  pipeline.stage = 'clipping';
  const rest = session.moreMoments(chosen);
  await recap(rest);
  if (signal.aborted) return;
  pipeline.recapComplete = true;
  await firstClips;
  await finishClips(rest);
  if (signal.aborted) return;
  session.dispose();
  if (pipeline.highlights.length === 0) {
    pipeline.stage = 'none';
    return;
  }

  pipeline.stage = 'uploading';
  try {
    const landingUrl = await uploadReel(meta, pipeline.highlights, signal);
    if (signal.aborted) return;
    pipeline.landingUrl = landingUrl;
    pipeline.stage = 'ready';
  } catch (e) {
    if (signal.aborted) return;
    console.warn('uploading highlights failed; keeping them on this device:', e);
    pipeline.stage = 'local';
  }
}
