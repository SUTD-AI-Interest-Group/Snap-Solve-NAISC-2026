import { MAX_GIF_BYTES, HIGHLIGHTS_CONFIG, REEL_LIFETIME_MS } from '$lib/config';
import type { GameMeta, Winner } from '$lib/game/state';
import { HIGHLIGHT_KINDS, type HighlightKind } from './selector';

// The contract between the game, the upload endpoint and the reel page.

export type CreateReelRequest = GameMeta & {
  clips: { kind: HighlightKind; caption: string; size: number }[];
};
export type CreateReelResponse = { landingUrl: string; uploadUrls: string[] };

/** Stored next to the GIFs as meta.json. Clip N is stored as N.gif. */
export type ReelMeta = GameMeta & { clips: { kind: HighlightKind; caption: string }[] };

const PREFIX = 'reels/';
const ID = /^[0-9a-z]{9}-[0-9a-f]{32}$/;

/** Starts with the time, so ids sort oldest first; the rest can't be guessed. */
export function newReelId(nowMs: number): string {
  return `${nowMs.toString(36).padStart(9, '0')}-${crypto.randomUUID().replaceAll('-', '')}`;
}

export const isReelId = (id: string): boolean => ID.test(id);
export const metaKey = (id: string): string => `${PREFIX}${id}/meta.json`;
export const gifKey = (id: string, i: number): string => `${PREFIX}${id}/${i}.gif`;

/** When a reel stops being available, read from the time in its id. */
export const reelExpiresAt = (id: string): number =>
  parseInt(id.split('-')[0], 36) + REEL_LIFETIME_MS;

/** Everything belonging to reels that have expired. */
export function expiredKeys(keys: string[], nowMs: number): string[] {
  return keys.filter((k) => {
    const id = k.slice(PREFIX.length).split('/')[0];
    return k.startsWith(PREFIX) && isReelId(id) && reelExpiresAt(id) <= nowMs;
  });
}

/** Check a request from the internet. Returns null if any part is wrong. */
export function parseCreateReel(body: unknown): ReelMeta | null {
  const b = body as Partial<CreateReelRequest> | null;
  const winners: Winner[] = ['p1', 'p2', 'draw'];
  const text = (v: unknown, max: number): v is string =>
    typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!b || typeof b !== 'object') return null;
  if (!text(b.p1Name, 32) || !text(b.p2Name, 32)) return null;
  if (!winners.includes(b.winner as Winner)) return null;
  if (typeof b.durationMs !== 'number' || !Number.isFinite(b.durationMs)) return null;
  if (!Array.isArray(b.clips) || b.clips.length === 0) return null;
  if (b.clips.length > HIGHLIGHTS_CONFIG.maxHighlightsPerGame) return null;
  for (const c of b.clips) {
    if (!c || !HIGHLIGHT_KINDS.includes(c.kind) || !text(c.caption, 100)) return null;
    if (!Number.isInteger(c.size) || c.size <= 0 || c.size > MAX_GIF_BYTES) return null;
  }
  return {
    p1Name: b.p1Name,
    p2Name: b.p2Name,
    winner: b.winner as Winner,
    durationMs: b.durationMs,
    clips: b.clips.map(({ kind, caption }) => ({ kind, caption }))
  };
}
