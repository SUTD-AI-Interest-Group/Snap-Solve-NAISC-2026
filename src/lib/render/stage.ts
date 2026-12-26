// How far the camera picture may be stretched to fill the screen before we
// letterbox instead. 12% is barely noticeable and lets 16:10 screens stay
// full-bleed; 4:3 tablets get bars rather than visibly squashed players.
const MAX_STRETCH = 1.12;

/**
 * Size of the canvas "stage" inside the viewport for a given video size.
 *
 * All game coordinates are normalized to the video frame, so shaping the
 * canvas itself keeps the video, cursors and boards aligned with no remapping.
 */
export function fitStage(
  viewW: number,
  viewH: number,
  videoW: number,
  videoH: number
): { w: number; h: number } {
  if (viewW <= 0 || viewH <= 0 || videoW <= 0 || videoH <= 0) return { w: viewW, h: viewH };
  const view = viewW / viewH;
  const video = videoW / videoH;
  const aspect = Math.min(video * MAX_STRETCH, Math.max(video / MAX_STRETCH, view));
  return view > aspect
    ? { w: Math.round(viewH * aspect), h: viewH }
    : { w: viewW, h: Math.round(viewW / aspect) };
}
