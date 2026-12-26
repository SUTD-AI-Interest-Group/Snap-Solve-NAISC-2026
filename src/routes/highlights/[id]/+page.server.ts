import { error } from '@sveltejs/kit';
import { gifKey, isReelId, metaKey, reelExpiresAt, type ReelMeta } from '$lib/highlights/reel';
import { r2FromEnv } from '$lib/server/r2';
import type { PageServerLoad } from './$types';

// The layout prerenders by default; this page depends on what's in storage.
export const prerender = false;

export const load: PageServerLoad = async ({ params, setHeaders }) => {
  // The clip links and the clips themselves expire.
  setHeaders({ 'cache-control': 'private, no-store' });
  const { id } = params;
  if (!isReelId(id)) error(404, 'No such reel');
  // Checked here because deleting the files can lag behind by up to an hour.
  const expiresAt = reelExpiresAt(id);
  if (expiresAt <= Date.now()) error(404, 'This reel has expired');
  const r2 = r2FromEnv();
  if (!r2) error(503, 'Highlight storage is not configured');
  const meta = await r2.getJson<ReelMeta>(metaKey(id));
  if (!meta) error(404, 'This reel has expired');
  return {
    p1Name: meta.p1Name,
    p2Name: meta.p2Name,
    winner: meta.winner,
    durationMs: meta.durationMs,
    clips: await Promise.all(
      meta.clips.map(async ({ kind, caption }, i) => ({
        caption,
        src: await r2.viewUrl(gifKey(id, i), expiresAt),
        download: await r2.viewUrl(gifKey(id, i), expiresAt, `snap-solve-${i + 1}-${kind}.gif`)
      }))
    )
  };
};
