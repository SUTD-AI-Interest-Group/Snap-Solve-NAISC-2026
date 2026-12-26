import type { GameMeta } from '$lib/game/state';
import { framesToGif } from './clipper';
import type { HighlightKind } from './selector';
import type { HighlightSession } from './session';
import { uploadReel } from './uploader';

/**
 * `local` means the clips are ready but couldn't be uploaded; `none` means the
 * match had no clips to show.
 */
export type PipelineStage = 'recording' | 'clipping' | 'uploading' | 'ready' | 'local' | 'none';

export type PipelineHighlight = {
  kind: HighlightKind;
  caption: string;
  gif: Blob;
  /** Object URL for showing and saving the GIF on this device. */
  url: string;
};

type Pipeline = {
  stage: PipelineStage;
  totalClips: number;
  landingUrl: string | null;
  highlights: PipelineHighlight[];
};

const initial = (): Pipeline => ({
  stage: 'recording',
  totalClips: 0,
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

/** Turn a finished match into GIFs and upload them. Progress shows in `pipeline`. */
export async function runPipeline(session: HighlightSession, meta: GameMeta): Promise<void> {
  resetPipeline();
  const { signal } = (running = new AbortController());

  const clips = await session.finish();
  if (signal.aborted) return;
  pipeline.stage = 'clipping';
  pipeline.totalClips = clips.length;

  for (const { kind, caption, frames } of clips) {
    try {
      const gif = await framesToGif(frames, signal);
      if (signal.aborted) return;
      pipeline.highlights.push({ kind, caption, gif, url: URL.createObjectURL(gif) });
    } catch (e) {
      if (signal.aborted) return;
      console.error(`making the ${kind} clip failed:`, e);
    }
  }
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
