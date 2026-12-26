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
    expect(create).toHaveBeenCalledTimes(3); // the failure, then one per side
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
      expect(create.mock.calls.map(([, o]) => o.baseOptions?.delegate)).toEqual([
        'GPU',
        'CPU',
        'CPU'
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shares one tracker between both players when a second will not load', async () => {
    const init = await freshInit();
    const { HandLandmarker: fresh } = await import('@mediapipe/tasks-vision');
    const only = { detectForVideo: vi.fn(), setOptions: vi.fn() };
    vi.mocked(fresh.createFromOptions)
      .mockResolvedValueOnce(only as never)
      .mockRejectedValueOnce(new Error('out of memory'));
    await init();
    expect(only.setOptions).toHaveBeenCalledWith({ numHands: 4 });
  });
});
