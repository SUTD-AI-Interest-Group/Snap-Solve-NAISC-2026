import { swap } from '$lib/game/board';
import { sliceSnipInto9Pieces } from '$lib/game/slicer';
import { captureSnip } from '$lib/game/snip';
import type { GameState, PlayerSetup } from '$lib/game/state';
import type { ClipFrame } from '$lib/highlights/clipMaker';
import { framesToGif } from '$lib/highlights/clipper';
import { addToRecap, pipeline, resetPipeline } from '$lib/highlights/pipeline.svelte';
import { HIGHLIGHTS_CONFIG } from '$lib/config';
import { drawClipFrame } from '$lib/render/drawClipFrame';
import { findFaces } from '$lib/vision/tracking';
import type { Rect } from '$lib/vision/types';
import { nextMove } from './autoplay';
import { buildScene, type ScenePlayers } from './scenes';

// In the unmirrored video, player 1 is on the right.
const P1_VIDEO_AREA: Rect = { x: 0.59, y: 0.2, w: 0.32, h: 0.6 };
const P2_VIDEO_AREA: Rect = { x: 0.09, y: 0.2, w: 0.32, h: 0.6 };

/** The players of the match in progress, or stand-ins with a snip of the camera. */
export async function scenePlayers(
  state: GameState,
  video: HTMLVideoElement
): Promise<ScenePlayers> {
  if (state.phase === 'countdown' || state.phase === 'solve' || state.phase === 'result')
    return { p1: setupOf(state.p1), p2: setupOf(state.p2) };
  const named = state.phase === 'trackingCheck' || state.phase === 'snip';
  const [p1, p2] = await Promise.all([
    standIn(named ? state.p1Name : 'Player 1', video, P1_VIDEO_AREA),
    standIn(named ? state.p2Name : 'Player 2', video, P2_VIDEO_AREA)
  ]);
  return { p1, p2 };
}

const setupOf = ({ name, snip, pieces }: PlayerSetup): PlayerSetup => ({ name, snip, pieces });

async function standIn(name: string, video: HTMLVideoElement, area: Rect): Promise<PlayerSetup> {
  const snip = await captureSnip(video, area, video.videoWidth, video.videoHeight);
  return { name, snip, pieces: await sliceSnipInto9Pieces(snip) };
}

const FRAMES = 12;
const FRAME_MS = 250;

/**
 * Fill the result screen with made-up clips. Nothing is uploaded, so the QR
 * code opens the game instead. Stops once `cancelled` returns true.
 */
export async function showSampleClips(
  video: HTMLVideoElement,
  players: ScenePlayers,
  cancelled: () => boolean
): Promise<void> {
  resetPipeline();
  pipeline.stage = 'clipping';
  const { p1, p2 } = players;
  const samples = [
    { kind: 'laugh', player: 'p2', caption: `Sample: ${p2.name} cracks up!` },
    { kind: 'streak', player: 'p1', caption: `Sample: ${p1.name} on a 3-piece streak` },
    { kind: 'winning', player: 'p1', caption: `Sample: ${p1.name} solves it!` }
  ] as const;
  const filmed = [];
  for (const sample of samples) {
    const plain = await sampleFrames(video, players);
    const { faces } = await findFaces(video).catch(() => ({ faces: [] }));
    const face = faces.find((f) => f.x < 0.5 === (sample.player === 'p1')) ?? null;
    const { kind, player } = sample;
    const frames = plain.map((f) => ({
      ...f,
      overlay: { kind, player, ageMs: f.tMs - FRAME_MS, face }
    }));
    if (cancelled()) return;
    addToRecap(sample.caption, frames);
    filmed.push({ ...sample, frames });
  }
  pipeline.recapComplete = true;
  for (const { kind, caption, frames } of filmed) {
    const gif = await framesToGif(frames, new AbortController().signal, AbortSignal.abort());
    if (cancelled()) return;
    const durationMs = (FRAMES - 1) * FRAME_MS + HIGHLIGHTS_CONFIG.lastFrameMs;
    pipeline.highlights.push({ kind, caption, gif, durationMs, url: URL.createObjectURL(gif) });
  }
  pipeline.landingUrl = location.origin;
  pipeline.stage = 'ready';
}

/** The current camera picture with a board being solved on top. */
async function sampleFrames(video: HTMLVideoElement, players: ScenePlayers): Promise<ClipFrame[]> {
  const canvas = document.createElement('canvas');
  canvas.width = HIGHLIGHTS_CONFIG.frameWidth;
  canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);
  const ctx = canvas.getContext('2d')!;
  let state = buildScene('solve', players);
  const images: Promise<Blob | null>[] = [];
  for (let i = 0; i < FRAMES; i++) {
    drawClipFrame(ctx, video, state);
    // Browsers do this when idle, so waiting for each in turn takes seconds.
    images.push(new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg')));
    if (state.phase !== 'solve') continue;
    const move = nextMove(state.p1.board);
    if (move)
      state = { ...state, p1: { ...state.p1, board: swap(state.p1.board, move.from, move.to) } };
  }
  return (await Promise.all(images)).flatMap((image, i) =>
    image ? { tMs: i * FRAME_MS, image } : []
  );
}
