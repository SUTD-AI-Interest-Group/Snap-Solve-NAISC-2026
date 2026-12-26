import { describe, it, expect, vi } from 'vitest';
import { AwsClient } from 'aws4fetch';

vi.mock('$env/dynamic/private', () => ({ env: {} }));

import {
  expiredKeys,
  gifKey,
  isReelId,
  metaKey,
  newReelId,
  parseCreateReel,
  reelExpiresAt
} from '../../src/lib/highlights/reel';
import { REEL_LIFETIME_MS } from '../../src/lib/config';
import { createR2, r2FromEnv } from '../../src/lib/server/r2';

const valid = {
  p1Name: 'Ann',
  p2Name: 'Ben',
  winner: 'p1',
  durationMs: 61_000,
  clips: [{ kind: 'smile', caption: 'Ann is all smiles', size: 2_000_000 }]
};

describe('reel ids', () => {
  it('are valid, unique and sort by time', () => {
    const old = newReelId(Date.UTC(2026, 0, 1));
    const recent = newReelId(Date.UTC(2026, 11, 26));
    expect(isReelId(old)).toBe(true);
    expect(old < recent).toBe(true);
    expect(newReelId(5)).not.toBe(newReelId(5));
  });

  it('reject anything that could reach another key', () => {
    for (const id of ['', '../secrets', 'abc', `${newReelId(1)}/x`])
      expect(isReelId(id)).toBe(false);
  });
});

describe('expiry', () => {
  const played = Date.UTC(2026, 11, 26);

  it('is 24 hours after the game', () => {
    expect(REEL_LIFETIME_MS).toBe(86_400_000);
    expect(reelExpiresAt(newReelId(played))).toBe(played + REEL_LIFETIME_MS);
  });

  it('removes whole expired reels, and nothing else', () => {
    const [old, recent] = [newReelId(played), newReelId(played + 1)];
    const keys = [old, recent].flatMap((id) => [metaKey(id), gifKey(id, 0)]);
    const all = [...keys, 'other/file.txt', 'reels/readme.txt'];
    const expiry = played + REEL_LIFETIME_MS;
    expect(expiredKeys(all, expiry)).toEqual([metaKey(old), gifKey(old, 0)]);
    expect(expiredKeys(all, expiry - 1)).toEqual([]);
  });
});

describe('parseCreateReel', () => {
  it('accepts a real request and stores only known fields', () => {
    expect(parseCreateReel({ ...valid, extra: 1 })).toEqual({
      ...valid,
      clips: [{ kind: 'smile', caption: 'Ann is all smiles' }]
    });
  });

  it('rejects malformed or oversized requests', () => {
    const clip = valid.clips[0];
    for (const bad of [
      null,
      'x',
      { ...valid, p1Name: '' },
      { ...valid, winner: 'p3' },
      { ...valid, durationMs: 'soon' },
      { ...valid, clips: [] },
      { ...valid, clips: [clip, clip, clip, clip] },
      { ...valid, clips: [null] },
      { ...valid, clips: [{ ...clip, kind: '../x' }] },
      { ...valid, clips: [{ ...clip, size: 1e9 }] }
    ])
      expect(parseCreateReel(bad)).toBeNull();
  });
});

describe('R2 links', () => {
  const r2 = createR2(
    new AwsClient({ service: 's3', region: 'auto', accessKeyId: 'ID', secretAccessKey: 'SECRET' }),
    'https://acct.r2.cloudflarestorage.com/clips'
  );

  it('is off until the variables are set', () => {
    expect(r2FromEnv()).toBeNull();
  });

  it('signs an upload for one key, as a GIF, for five minutes', async () => {
    const url = new URL(await r2.uploadUrl('reels/a/0.gif'));
    expect(url.pathname).toBe('/clips/reels/a/0.gif');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-type;host');
    expect(url.href).not.toContain('SECRET');
  });

  it('signs a download with a file name', async () => {
    const url = new URL(
      await r2.viewUrl('reels/a/0.gif', Date.now() + 1e9, 'snap-solve-1-smile.gif')
    );
    expect(url.searchParams.get('response-content-disposition')).toContain('snap-solve-1-smile');
    expect(url.searchParams.get('X-Amz-Signature')).toBeTruthy();
  });

  it('never signs a download past the expiry', async () => {
    const seconds = async (msLeft: number) => {
      const url = await r2.viewUrl('reels/a/0.gif', Date.now() + msLeft);
      return Number(new URL(url).searchParams.get('X-Amz-Expires'));
    };
    expect(await seconds(REEL_LIFETIME_MS)).toBe(3600);
    expect(await seconds(60_000)).toBeLessThanOrEqual(60);
  });
});
