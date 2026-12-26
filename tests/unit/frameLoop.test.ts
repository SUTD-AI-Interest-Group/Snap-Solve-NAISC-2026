import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/lib/vision/tracking', () => ({ findHands: vi.fn(async () => []) }));

import { findHands } from '../../src/lib/vision/tracking';
import type { DetectedHand, Frame } from '../../src/lib/vision/types';
import { startFrameLoop } from '../../src/lib/vision/frameLoop';

let now = 0;
let pending: (() => void) | null = null;
const video = { readyState: 4, currentTime: 0 } as HTMLVideoElement;

function refresh(ms: number) {
  now += ms;
  const cb = pending;
  pending = null;
  cb?.();
}

/** Let a finished hand search reach the loop. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

const hand = (x: number): DetectedHand => ({
  landmarks: Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 })),
  confidence: 1
});

beforeEach(() => {
  now = 0;
  video.currentTime = 0;
  vi.mocked(findHands).mockClear();
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => ((pending = cb), 1));
  vi.stubGlobal('cancelAnimationFrame', () => (pending = null));
});
afterEach(() => vi.unstubAllGlobals());

describe('startFrameLoop', () => {
  it('detects once per camera frame and accounts for all elapsed time', async () => {
    const dts: number[] = [];
    const stop = startFrameLoop({ video, onFrame: (_f, dt) => dts.push(dt) });
    for (let i = 0; i < 8; i++) {
      if (i % 4 === 0) video.currentTime += 0.032;
      refresh(8); // 120 Hz display, ~30 fps camera
      await settle();
    }
    expect(findHands).toHaveBeenCalledTimes(2);
    expect(dts).toEqual([8, 8, 24, 8]); // a picture, its hands, and again
    stop();
  });

  it('keeps showing the camera while a slow hand search runs', async () => {
    let finish: (hands: DetectedHand[]) => void = () => {};
    vi.mocked(findHands).mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const frames: Frame[] = [];
    const stop = startFrameLoop({ video, onFrame: (f) => frames.push(f) });
    for (let i = 0; i < 5; i++) {
      video.currentTime += 0.033;
      refresh(33);
      await settle();
    }
    expect(frames).toHaveLength(5);
    expect(findHands).toHaveBeenCalledOnce();

    finish([hand(0.9)]);
    await settle();
    refresh(8);
    // Mirrored, so a hand on the camera's right belongs to the player on the left.
    expect(frames.at(-1)?.players.p1.left?.landmarks[0].x).toBeCloseTo(0.1);
    stop();
  });

  it('drops hands found after detection was switched off', async () => {
    let on = true;
    vi.mocked(findHands).mockImplementationOnce(async () => [hand(0.9)]);
    const frames: Frame[] = [];
    const stop = startFrameLoop({ video, onFrame: (f) => frames.push(f), shouldDetect: () => on });
    refresh(8);
    on = false;
    await settle();
    refresh(100);
    expect(frames.at(-1)?.players.p1).toEqual({ left: null, right: null });
    stop();
  });

  it('keeps timers running when the camera stalls', () => {
    const onFrame = vi.fn();
    const stop = startFrameLoop({ video, onFrame });
    for (let i = 0; i < 21; i++) refresh(10);
    expect(onFrame).toHaveBeenCalledTimes(3);
    stop();
  });

  it('still reports frames when detection is switched off', () => {
    const onFrame = vi.fn();
    const stop = startFrameLoop({ video, onFrame, shouldDetect: () => false });
    refresh(16);
    expect(onFrame).toHaveBeenCalledOnce();
    expect(findHands).not.toHaveBeenCalled();
    stop();
  });
});
