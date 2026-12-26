import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../src/lib/vision/mediapipe', () => ({ detectHands: vi.fn(() => []) }));

import { detectHands } from '../../src/lib/vision/mediapipe';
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

beforeEach(() => {
  now = 0;
  video.currentTime = 0;
  vi.mocked(detectHands).mockClear();
  vi.stubGlobal('performance', { now: () => now });
  vi.stubGlobal('requestAnimationFrame', (cb: () => void) => ((pending = cb), 1));
  vi.stubGlobal('cancelAnimationFrame', () => (pending = null));
});
afterEach(() => vi.unstubAllGlobals());

describe('startFrameLoop', () => {
  it('detects once per camera frame and accounts for all elapsed time', () => {
    const dts: number[] = [];
    const stop = startFrameLoop({ video, onFrame: (_f, dt) => dts.push(dt) });
    for (let i = 0; i < 8; i++) {
      if (i % 4 === 0) video.currentTime += 0.032;
      refresh(8); // 120 Hz display, ~30 fps camera
    }
    expect(detectHands).toHaveBeenCalledTimes(2);
    expect(dts).toEqual([8, 32]);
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
    expect(detectHands).not.toHaveBeenCalled();
    stop();
  });
});
