import { error, json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { MAX_STORED_REELS } from '$lib/config';
import {
  gifKey,
  keysToPrune,
  metaKey,
  newReelId,
  parseCreateReel,
  type CreateReelResponse
} from '$lib/highlights/reel';
import { r2FromEnv } from '$lib/server/r2';
import type { RequestHandler } from './$types';

/** Register a game's clips and return one upload link per clip. */
export const POST: RequestHandler = async ({ request, url }) => {
  if (request.headers.get('origin') !== url.origin) error(403, 'Wrong origin');
  const meta = parseCreateReel(await request.json().catch(() => null));
  if (!meta) error(400, 'Invalid highlights');
  const r2 = r2FromEnv();
  if (!r2) error(503, 'Highlight storage is not configured');

  const id = newReelId(Date.now());
  try {
    await r2.putJson(metaKey(id), meta);
    const uploadUrls = await Promise.all(meta.clips.map((_, i) => r2.uploadUrl(gifKey(id, i))));
    try {
      await r2.deleteKeys(keysToPrune(await r2.listKeys(), MAX_STORED_REELS));
    } catch (e) {
      console.error('pruning old reels failed (continuing):', e);
    }
    // The booth laptop may serve the game from localhost, which phones can't open.
    const site = env.HIGHLIGHTS_SITE_URL?.replace(/\/+$/, '') || url.origin;
    const body: CreateReelResponse = { landingUrl: `${site}/highlights/${id}`, uploadUrls };
    return json(body);
  } catch (e) {
    console.error('creating a reel failed:', e);
    error(502, 'Highlight storage is unavailable');
  }
};
