import { describe, it, expect } from 'vitest';
import { rangeResponse } from '../../src/lib/swRange';

const full = () => new Response('0123456789', { headers: { 'Content-Type': 'audio/mpeg' } });

describe('rangeResponse', () => {
  it.each([
    ['bytes=0-1', 'bytes 0-1/10', '01'],
    ['bytes=7-', 'bytes 7-9/10', '789'],
    ['bytes=-3', 'bytes 7-9/10', '789'],
    ['bytes=5-99', 'bytes 5-9/10', '56789']
  ])('serves %s as a partial reply', async (header, contentRange, body) => {
    const res = await rangeResponse(full(), header);
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe(contentRange);
    expect(res.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(await res.text()).toBe(body);
  });

  it('rejects a range past the end', async () => {
    const res = await rangeResponse(full(), 'bytes=10-');
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */10');
  });

  it('falls back to the whole file for syntax it does not support', async () => {
    const res = await rangeResponse(full(), 'bytes=0-1,4-5');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('0123456789');
  });
});
