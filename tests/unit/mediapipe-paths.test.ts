import { describe, it, expect, vi } from 'vitest';

vi.mock('@mediapipe/tasks-vision', () => {
  const FilesetResolver = {
    forVisionTasks: vi.fn(async (base: string) => ({
      wasmLoaderPath: `${base}/vision_wasm_internal.js`,
      wasmBinaryPath: `${base}/vision_wasm_internal.wasm`
    }))
  };
  const HandLandmarker = {
    createFromOptions: vi.fn(async () => ({
      detectForVideo: () => ({ landmarks: [], handedness: [], worldLandmarks: [] })
    }))
  };
  return { FilesetResolver, HandLandmarker };
});

import versionOnDisk from '../../static/mediapipe/.version?raw';
import {
  FACE_MODEL_URL,
  MEDIAPIPE_VERSION,
  TRACKER_ASSETS
} from '../../src/lib/vision/trackerAssets';

// The loader keeps its result for the page's lifetime, so load a fresh copy per test.
async function freshInit() {
  vi.resetModules();
  return (await import('../../src/lib/vision/mediapipe')).initHandLandmarker;
}

describe('mediapipe loading', () => {
  it('pins the asset URLs to the MediaPipe version on disk', () => {
    expect(MEDIAPIPE_VERSION).toBe(versionOnDisk.trim());
  });

  it('loads exactly the URLs the service worker caches', async () => {
    const init = await freshInit();
    const { HandLandmarker: fresh } = await import('@mediapipe/tasks-vision');
    await init();
    const [fileset, options] = vi.mocked(fresh.createFromOptions).mock.calls.at(-1)!;
    expect([
      fileset.wasmLoaderPath,
      fileset.wasmBinaryPath,
      options.baseOptions?.modelAssetPath
    ]).toEqual(TRACKER_ASSETS.filter((url) => url !== FACE_MODEL_URL));
  });

  it('shares one load between calls and retries after a failure', async () => {
    const init = await freshInit();
    const { HandLandmarker: fresh } = await import('@mediapipe/tasks-vision');
    const create = vi.mocked(fresh.createFromOptions);
    create.mockClear();
    create.mockRejectedValueOnce(new Error('offline'));
    await expect(init()).rejects.toThrow('offline');
    await Promise.all([init(), init()]);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('falls back to the CPU when the GPU fails its first detection', async () => {
    const canvas = { width: 0, height: 0, getContext: () => null };
    vi.stubGlobal('document', { createElement: () => canvas });
    try {
      const init = await freshInit();
      const { HandLandmarker: fresh } = await import('@mediapipe/tasks-vision');
      const create = vi.mocked(fresh.createFromOptions);
      create.mockClear();
      const broken = {
        detectForVideo: () => {
          throw new Error('no float buffers');
        },
        close: vi.fn()
      };
      create.mockResolvedValueOnce(broken as unknown as Awaited<ReturnType<typeof create>>);
      await init();
      expect(broken.close).toHaveBeenCalled();
      expect(create.mock.calls.map(([, o]) => o.baseOptions?.delegate)).toEqual(['GPU', 'CPU']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('watches the whole picture until the second tracker is in, then one side each', async () => {
    const canvas = { width: 0, height: 0, getContext: () => ({ fillRect() {}, drawImage() {} }) };
    vi.stubGlobal('document', { createElement: () => ({ ...canvas }) });
    try {
      vi.resetModules();
      const m = await import('../../src/lib/vision/mediapipe');
      const { HandLandmarker: fresh } = await import('@mediapipe/tasks-vision');
      const fake = () => ({
        detectForVideo: vi.fn((_image: unknown, _tMs: number) => ({
          landmarks: [],
          handedness: [],
          worldLandmarks: []
        }))
      });
      const [a, b] = [fake(), fake()];
      vi.mocked(fresh.createFromOptions)
        .mockResolvedValueOnce(a as never)
        .mockRejectedValueOnce(new Error('out of memory'));
      const video = { videoWidth: 1280, videoHeight: 720 } as HTMLVideoElement;

      await m.initHandLandmarker();
      m.detectHands(video, 1);
      expect(a.detectForVideo.mock.lastCall?.[0]).toBe(video);

      // Failing to load a second one leaves the first in charge.
      await m.extendHandRange();
      m.detectHands(video, 2);
      expect(a.detectForVideo.mock.lastCall?.[0]).toBe(video);

      vi.resetModules();
      const again = await import('../../src/lib/vision/mediapipe');
      const { HandLandmarker: fresh2 } = await import('@mediapipe/tasks-vision');
      vi.mocked(fresh2.createFromOptions)
        .mockResolvedValueOnce(a as never)
        .mockResolvedValueOnce(b as never);
      await again.initHandLandmarker();
      await again.extendHandRange();
      again.detectHands(video, 3);
      expect(a.detectForVideo.mock.lastCall?.[0]).toMatchObject({ width: 691, height: 720 });
      expect(b.detectForVideo.mock.lastCall?.[0]).toMatchObject({ width: 691, height: 720 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
