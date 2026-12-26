import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineRequest } from '../../src/lib/vision/engine';

const page = vi.hoisted(() => ({
  loadHands: vi.fn(async () => {}),
  extendRange: vi.fn(async () => {}),
  loadFaces: vi.fn(async () => {}),
  hands: vi.fn(async () => []),
  faces: vi.fn(async () => [])
}));
vi.mock('../../src/lib/vision/engine', () => ({ engine: page }));

let failing: string | null = null;
const sent: EngineRequest[] = [];
const terminate = vi.fn();
class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  terminate = terminate;
  postMessage(request: EngineRequest) {
    sent.push(request);
    const reply = failing ? { error: failing } : { value: [request.job] };
    queueMicrotask(() => this.onmessage?.({ data: { id: request.id, ...reply } }));
  }
}
vi.mock('../../src/lib/vision/tracking.worker?worker&inline', () => ({ default: FakeWorker }));

const video = {} as HTMLVideoElement;
const picture = { copy: true };

async function fresh() {
  vi.resetModules();
  return import('../../src/lib/vision/tracking');
}

beforeEach(() => {
  failing = null;
  sent.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', class {});
  vi.stubGlobal('createImageBitmap', async () => picture);
});
afterEach(() => vi.unstubAllGlobals());

describe('tracking', () => {
  it('works in the background, on copies of the camera picture', async () => {
    const t = await fresh();
    expect(await t.findHands(video, 1)).toEqual([]);
    await Promise.all([t.loadTracking(), t.loadTracking()]);
    expect(await t.findHands(video, 2)).toEqual(['hands']);
    expect(await t.findFaces(video, 3)).toEqual(['faces']);
    expect(sent.map((r) => r.job)).toEqual(['loadHands', 'hands', 'faces']);
    expect(sent[1]).toMatchObject({ picture, tMs: 2 });
    expect(page.loadHands).not.toHaveBeenCalled();
  });

  it('uses the page when the worker cannot track', async () => {
    failing = 'no WebGL here';
    const t = await fresh();
    await t.loadTracking();
    expect(terminate).toHaveBeenCalled();
    await t.findHands(video, 1);
    expect(page.hands).toHaveBeenCalledWith(video, 1);
  });

  it('reports a failure of both, then starts over', async () => {
    failing = 'offline';
    page.loadHands.mockRejectedValueOnce(new Error('offline too'));
    const t = await fresh();
    await expect(t.loadTracking()).rejects.toThrow('offline too');
    failing = null;
    await t.loadTracking();
    expect(await t.findHands(video, 1)).toEqual(['hands']);
  });
});
