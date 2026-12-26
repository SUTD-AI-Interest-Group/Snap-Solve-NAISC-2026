/**
 * Build a 206 reply to a single-range request from a complete cached body.
 * Safari only plays <audio> when range requests get a real 206, so replying
 * with the full cached file would leave iPads silent.
 */
export async function rangeResponse(full: Response, header: string): Promise<Response> {
  const body = await full.blob();
  const size = body.size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  // Unsupported syntax (e.g. several ranges): a server may ignore Range.
  if (!m || (m[1] === '' && m[2] === '')) {
    return new Response(body, { status: 200, headers: full.headers });
  }
  // "bytes=-N" asks for the last N bytes.
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (start >= size || end < start) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': full.headers.get('Content-Type') ?? 'application/octet-stream',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes'
    }
  });
}
