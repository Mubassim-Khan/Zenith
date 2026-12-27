// Run it anywhere Node 20+ runs:  node server/node.mjs   (PORT, default 8788)
import http from 'node:http';
import { gzipSync } from 'node:zlib';
import { handle } from './handler.mjs';

const port = Number(process.env.PORT ?? 8788);
http.createServer(async (q, s) => {
  try {
    const body = q.method === 'POST' ? await new Promise((ok, no) => { const c = []; let n = 0; q.on('data', (d) => { n += d.length; if (n > 70e3) { no(new Error('too long')); q.destroy(); } else c.push(d); }); q.on('end', () => ok(Buffer.concat(c))); q.on('error', no); }) : undefined;
    const r = await handle(new Request(`http://localhost${q.url}`, { method: q.method, headers: { 'content-type': q.headers['content-type'] ?? '' }, body }));
    let out = Buffer.from(await r.arrayBuffer());
    r.headers.forEach((v, k) => s.setHeader(k, v));
    if (out.length > 1000 && /gzip/.test(q.headers['accept-encoding'] ?? '')) { out = gzipSync(out); s.setHeader('Content-Encoding', 'gzip'); s.setHeader('Vary', 'Accept-Encoding'); }
    s.statusCode = r.status; s.end(q.method === 'HEAD' ? undefined : out);
  } catch { if (!s.headersSent) s.statusCode = 400; s.end(); }
}).listen(port, () => console.log(`listening on ${port}`));
