import type { DetectedHand, Frame, PlayerHands, PlayerId } from './types';
import { findHands } from './tracking';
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

const nobody = (): Record<PlayerId, PlayerHands> => ({
  p1: { left: null, right: null },
  p2: { left: null, right: null }
});

/**
 * Calls onFrame for every new camera picture and every new hand position. It
 * never waits for hand detection: a slow device gets fewer hand positions, but
 * the picture stays smooth.
 */
export function startFrameLoop({
  video,
  onFrame,
  shouldDetect = () => true
}: FrameLoopOptions): () => void {
  let raf = 0;
  let last = performance.now();
  let shownVideoTime = -1;
  let searchedVideoTime = -1;
  let searching = false;
  let handsMoved = false;
  let players = nobody();
  const tracker = new HandTracker();
  let stopped = false;

  async function search(now: number) {
    searching = true;
    searchedVideoTime = video.currentTime;
    let detected: DetectedHand[] = [];
    try {
      detected = await findHands(video, now);
    } catch (e) {
      console.warn('hand detection failed (continuing):', e);
    }
    searching = false;
    if (stopped || !shouldDetect()) return;
    // Mirror x at source: the video is displayed mirrored, so every downstream
    // module thinks in "screen space" (left of screen = low x). Snip capture
    // is the only place that converts back to the unmirrored video frame.
    const mirrored = detected.map((h) => ({
      ...h,
      landmarks: h.landmarks.map((lm) => ({ x: 1 - lm.x, y: lm.y, z: lm.z }))
    }));
    const aspect = video.videoWidth / video.videoHeight || 16 / 9;
    players = assignHandsToPlayers(tracker.update(mirrored, now, aspect));
    handsMoved = true;
  }

  function tick() {
    if (stopped) return;
    raf = requestAnimationFrame(tick);
    if (video.readyState < 2) return;

    const now = performance.now();
    const dt = now - last;
    if (!shouldDetect()) players = nobody();
    // Tablets refresh at 60–120 Hz but the camera runs at ~30 fps. Detecting on
    // a frame we've already seen costs the same and tells us nothing new.
    else if (!searching && video.currentTime !== searchedVideoTime) void search(now);

    if (video.currentTime === shownVideoTime && !handsMoved && dt < MAX_GAP_MS) return;
    shownVideoTime = video.currentTime;
    handsMoved = false;
    last = now;
    onFrame({ timestamp: now, fps: dt > 0 ? 1000 / dt : 0, players }, dt);
  }
  raf = requestAnimationFrame(tick);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}
