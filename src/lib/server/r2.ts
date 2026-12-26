import { AwsClient } from 'aws4fetch';
import { env } from '$env/dynamic/private';

// Cloudflare R2 through its S3-compatible API. Server only: SvelteKit refuses to
// build if anything under $lib/server is imported by browser code.

const UPLOAD_LINK_SECONDS = 5 * 60;
const VIEW_LINK_SECONDS = 60 * 60;

export type R2 = ReturnType<typeof createR2>;

/** Null until all four R2_ variables are set. */
export function r2FromEnv(): R2 | null {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) return null;
  const client = new AwsClient({
    service: 's3',
    region: 'auto',
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY
  });
  return createR2(client, `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}`);
}

export function createR2(client: AwsClient, bucketUrl: string) {
  async function request(url: string, init?: RequestInit): Promise<Response> {
    const res = await client.fetch(url, init);
    if (!res.ok && res.status !== 404)
      throw new Error(`R2 ${init?.method ?? 'GET'} failed: HTTP ${res.status}`);
    return res;
  }

  async function presign(url: URL, seconds: number, init?: RequestInit): Promise<string> {
    url.searchParams.set('X-Amz-Expires', String(seconds));
    const signed = await client.sign(url.toString(), {
      ...init,
      aws: { signQuery: true, allHeaders: true }
    });
    return signed.url;
  }

  return {
    async putJson(key: string, value: unknown): Promise<void> {
      const res = await request(`${bucketUrl}/${key}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value)
      });
      if (!res.ok) throw new Error('R2 PUT failed: no such bucket');
    },

    async getJson<T>(key: string): Promise<T | null> {
      const res = await request(`${bucketUrl}/${key}`);
      return res.ok ? res.json() : null;
    },

    /** Up to 1,000 keys, oldest reels first. */
    async listKeys(): Promise<string[]> {
      const res = await request(`${bucketUrl}?list-type=2&prefix=reels/`);
      if (!res.ok) return [];
      return [...(await res.text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
    },

    async deleteKeys(keys: string[]): Promise<void> {
      await Promise.all(keys.map((k) => request(`${bucketUrl}/${k}`, { method: 'DELETE' })));
    },

    /** A link that lets the browser upload one GIF to exactly this key. */
    uploadUrl(key: string): Promise<string> {
      return presign(new URL(`${bucketUrl}/${key}`), UPLOAD_LINK_SECONDS, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/gif' }
      });
    },

    /**
     * A temporary link to a private object that never outlives `expiresAtMs`,
     * optionally saved under `downloadAs`.
     */
    viewUrl(key: string, expiresAtMs: number, downloadAs?: string): Promise<string> {
      const url = new URL(`${bucketUrl}/${key}`);
      if (downloadAs)
        url.searchParams.set(
          'response-content-disposition',
          `attachment; filename="${downloadAs}"`
        );
      const secondsLeft = Math.ceil((expiresAtMs - Date.now()) / 1000);
      return presign(url, Math.max(1, Math.min(VIEW_LINK_SECONDS, secondsLeft)));
    }
  };
}
