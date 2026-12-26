import type { Frame } from './types';
import { detectHands } from './mediapipe';
import { assignHandsToPlayers } from '../gesture/assign';
import { HandTracker } from '../gesture/handTracker';

export type FrameLoopOptions = {
  video: HTMLVideoElement;
  onFrame: (frame: Frame, dtMs: number) => void;
  /** Return false to skip hand detection, e.g. on screens that don't use it. */
  shouldDetect?: () => boolean;
};

/**
 * Longest gap between onFrame calls when the camera delivers nothing new, so
 * game timers keep running if the video stalls.
 */
const MAX_GAP_MS = 100;

export function startFrameLoop({
  video,
  onFrame,
  shouldDetect = () => true
}: FrameLoopOptions): () => void {
  let raf = 0;
  let last = performance.now();
  let lastVideoTime = -1;
  const tracker = new HandTracker();
  let stopped = false;

  function tick() {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (video.readyState < 2) return;

    const now = performance.now();
    const dt = now - last;
    // Tablets refresh at 60–120 Hz but the camera runs at ~30 fps. Detecting on
    // a frame we've already seen costs the same and tells us nothing new.
    if (video.currentTime === lastVideoTime && dt < MAX_GAP_MS) return;
    lastVideoTime = video.currentTime;
    last = now;

    const detected = shouldDetect() ? detectHands(video, now) : [];
    // Mirror x at source: the video is displayed mirrored, so every downstream
    // module thinks in "screen space" (left of screen = low x). Snip capture
    // is the only place that converts back to the unmirrored video frame.
    const mirrored = detected.map((h) => ({
      ...h,
      landmarks: h.landmarks.map((lm) => ({ x: 1 - lm.x, y: lm.y, z: lm.z }))
    }));
    const aspect = video.videoWidth / video.videoHeight || 16 / 9;
    const players = assignHandsToPlayers(tracker.update(mirrored, now, aspect));
    const frame: Frame = { timestamp: now, fps: dt > 0 ? 1000 / dt : 0, players };
    onFrame(frame, dt);
  }
  raf = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}
