import type { GameMeta } from '$lib/game/state';
import type { CreateReelRequest, CreateReelResponse } from './reel';
import type { PipelineHighlight } from './pipeline.svelte';

const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/**
 * Store the clips and return the page that shows them. The server hands out a
 * short-lived upload link per clip, so the storage keys never reach the browser
 * and the GIFs skip the server's request size limit.
 */
export async function uploadReel(
  meta: GameMeta,
  highlights: PipelineHighlight[],
  signal: AbortSignal
): Promise<string> {
  const body: CreateReelRequest = {
    ...meta,
    clips: highlights.map((h) => ({ kind: h.kind, caption: h.caption, size: h.gif.size }))
  };
  const res = await fetch('/api/highlights', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
  });
  if (!res.ok) throw new Error(`creating the reel failed: HTTP ${res.status}`);
  const { landingUrl, uploadUrls }: CreateReelResponse = await res.json();

  const results = await Promise.allSettled(
    highlights.map(async ({ gif }, i) => {
      const put = await fetch(uploadUrls[i], {
        method: 'PUT',
        headers: { 'Content-Type': 'image/gif' },
        body: gif,
        signal: AbortSignal.any([signal, AbortSignal.timeout(UPLOAD_TIMEOUT_MS)])
      });
      if (!put.ok) throw new Error(`HTTP ${put.status}`);
    })
  );
  const failures = results.filter((r) => r.status === 'rejected');
  failures.forEach((f) => console.warn('clip upload failed:', f.reason));
  // The page skips clips that never arrived, so some is enough.
  if (failures.length === results.length) throw new Error('no clip could be uploaded');
  return landingUrl;
}
