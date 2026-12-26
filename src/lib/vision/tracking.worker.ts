import { engine, type EngineReply, type EngineRequest } from './engine';
import type { Picture } from './types';

if (import.meta.env.DEV) {
  // The dev server only serves module workers, which can't use importScripts.
  // MediaPipe then loads its engine through this hook.
  Object.assign(self, {
    import: async (url: string) => (0, eval)(await (await fetch(url)).text())
  });
}

self.onmessage = async ({ data }: MessageEvent<EngineRequest>) => {
  const { id, job, picture, tMs } = data;
  const reply = (r: EngineReply) => self.postMessage(r);
  try {
    const run = engine[job] as (picture?: Picture, tMs?: number) => Promise<unknown>;
    reply({ id, value: await run(picture, tMs) });
  } catch (e) {
    reply({ id, error: (e as { message?: string } | null)?.message ?? String(e) });
  } finally {
    picture?.close();
  }
};
