/**
 * The app's own small server (server/), when there is one. It fetches each public feed once and hands the answer to everybody, so
 * a thousand phones cost CelesTrak or OpenSky one request instead of a thousand. Set EXPO_PUBLIC_API_URL to its address to use it;
 * without it, or whenever it does not answer, the app talks to the feeds directly as before.
 */
export const API = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

/** after a failure the server is left alone for a while, so an outage costs one wait, not one per request */
const REST_MS = 120_000;
let restUntil = 0;

/** fetch() that gives up: a stalled mobile connection would otherwise hang for ever and no fallback would be tried. */
export async function fetchFor(url: string, ms: number, init: RequestInit = {}): Promise<Response> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctl.signal });
    // the body has to arrive in time as well
    const body = await r.text();
    return new Response(r.status === 204 || r.status === 304 ? null : body, { status: r.status, headers: r.headers });
  } finally { clearTimeout(timer); }
}

/** Ask the app's server. Null when there is none, it is resting, or it could not answer: use the direct feed then. */
export async function fromServer(path: string, ms = 8000): Promise<Response | null> {
  if (!API || Date.now() < restUntil) return null;
  try {
    const r = await fetchFor(`${API}${path}`, ms);
    if (r.ok) return r;
    // 5xx = the server is up but this feed is not: only a server that is itself unwell is rested
    if (r.status !== 502) restUntil = Date.now() + REST_MS;
  } catch { restUntil = Date.now() + REST_MS; }
  return null;
}
