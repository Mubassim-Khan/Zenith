// The app's caching server: asks each public feed once and gives everyone the same answer.
// One web-standard function (Request in, Response out), so it runs on Vercel, Cloudflare, Deno or plain Node (node.mjs).
// It keeps no accounts, writes down no addresses or positions, and only forwards the few requests listed in ROUTES.

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const UA = { 'User-Agent': 'sky-cache/1.0', Accept: '*/*' };
const GROUPS = new Set(['stations', 'visual', 'weather', 'gps-ops', 'amateur', 'science']);
const HOURLY = 'cloud_cover,cloud_cover_low,weather_code,cape,precipitation_probability,wind_gusts_10m,visibility,temperature_2m,dew_point_2m';
const env = globalThis.process?.env ?? {};

const bad = (m) => Object.assign(new Error(m), { status: 400 });
const num = (q, k, lo, hi) => { const s = q.get(k), v = Number(s); if (s === null || s === '' || !Number.isFinite(v) || v < lo || v > hi) throw bad(`bad ${k}`); return v; };

async function get(url, ms, check, init = {}) {
  const r = await fetch(url, { ...init, headers: { ...UA, ...init.headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  const body = await r.text();
  // feeds sometimes answer 200 with an apology page: that must never be cached as data
  if (!check(body)) throw new Error(`${new URL(url).host} sent something unexpected`);
  return body;
}
const isJson = (b) => { try { JSON.parse(b); return true; } catch { return false; } };

// ---- OpenSky counts requests per address: 400 a day without an account, 4,000 with a free one. One server asking on behalf of
// everybody only makes sense with an account; without it this feed is declined and each phone uses its own allowance.
let token = null;
async function openSkyAuth() {
  if (!env.OPENSKY_CLIENT_ID || !env.OPENSKY_CLIENT_SECRET) throw new Error('no OpenSky account set up');
  if (token && Date.now() < token.until) return token.value;
  const r = await fetch('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token', {
    method: 'POST', signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.OPENSKY_CLIENT_ID, client_secret: env.OPENSKY_CLIENT_SECRET }),
  });
  if (!r.ok) throw new Error('OpenSky sign-in failed');
  const j = await r.json();
  token = { value: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 1800) - 60) * 1000 };
  return token.value;
}

/** path -> { key, fresh: how long an answer is good for, keep: how long an old one still beats none, load } */
const ROUTES = [
  // CelesTrak publishes every couple of hours and blocks addresses that ask more often
  [/^\/v1\/tle\/([a-z-]+)$/, ([g]) => {
    if (!GROUPS.has(g)) throw bad('unknown group');
    return { key: `tle:${g}`, fresh: 2 * HOUR, keep: 5 * DAY, type: 'text/plain', load: () => get(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=tle`, 20e3, (b) => /^1 \d/m.test(b)) };
  }],
  [/^\/v1\/satcat\/(\d{1,9})$/, ([n]) => ({ key: `cat:${n}`, fresh: 7 * DAY, keep: 30 * DAY, load: () => get(`https://celestrak.org/satcat/records.php?CATNR=${n}&FORMAT=json`, 12e3, isJson) })],
  [/^\/v1\/kp$/, () => ({ key: 'kp', fresh: HOUR, keep: DAY, load: () => get('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 9e3, isJson) })],
  // who is aboard the space stations: The Space Devs allow about 15 free requests an hour per address
  [/^\/v1\/crew$/, () => ({ key: 'crew', fresh: 6 * HOUR, keep: 30 * DAY, load: () => get('https://ll.thespacedevs.com/2.3.0/expeditions/?is_active=true&mode=detailed&limit=10', 20e3, isJson) })],
  [/^\/v1\/launches$/, () => ({ key: 'launches', fresh: 30 * MIN, keep: 7 * DAY, load: () => get('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=normal&hide_recent_previous=true', 25e3, isJson) })],
  // places are rounded to a tenth of a degree (~11 km): neighbours share an answer, and nobody's address is passed on
  [/^\/v1\/weather$/, (_, q) => {
    const at = `latitude=${num(q, 'lat', -90, 90).toFixed(1)}&longitude=${num(q, 'lon', -180, 180).toFixed(1)}&forecast_days=3&timeformat=unixtime&timezone=GMT`;
    return { key: `wx:${at}`, fresh: 30 * MIN, keep: 12 * HOUR, load: async () => {
      const [wx, air] = await Promise.all([
        get(`https://api.open-meteo.com/v1/forecast?${at}&hourly=${HOURLY}`, 9e3, isJson),
        get(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&hourly=aerosol_optical_depth`, 6e3, isJson).catch(() => 'null'),
      ]);
      return `{"wx":${wx},"air":${air}}`;
    } };
  }],
  // aircraft near a place, for browsers (the feeds themselves only talk to apps): set EXPO_PUBLIC_ADSB_PROXY to this address
  [/^\/v1\/planes$/, (_, q) => {
    const la = num(q, 'lat', -90, 90).toFixed(1), lo = num(q, 'lon', -180, 180).toFixed(1), nm = Math.ceil(num(q, 'nm', 1, 250) / 10) * 10;
    return { key: `ac:${la},${lo},${nm}`, fresh: 8e3, keep: MIN, load: () => get(`https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/${nm}`, 8e3, isJson)
      .catch(() => get(`https://api.adsb.lol/v2/point/${la}/${lo}/${nm}`, 8e3, isJson)) };
  }],
  [/^\/v1\/world$/, () => ({ key: 'world', fresh: 90e3, keep: 5 * MIN, load: async () => get('https://opensky-network.org/api/states/all', 25e3, isJson, { headers: { Authorization: `Bearer ${await openSkyAuth()}` } }) })],
];

// ---- memory: small, shared by everyone this instance serves. The CDN in front (Cache-Control below) does most of the work.
const MAX_ENTRIES = 500;
const store = new Map(); // key -> { body, at }
const loading = new Map(); // key -> promise, so a crowd asking at once is one request upstream
const failed = new Map(); // key -> when: a feed that just failed is not asked again for a moment
const RETRY = 30e3;

async function cached({ key, fresh, keep, load }) {
  const hit = store.get(key), age = hit ? Date.now() - hit.at : Infinity;
  if (age < fresh) return { ...hit, how: 'hit' };
  const stale = age < keep ? { ...hit, how: 'stale' } : null;
  if (Date.now() - (failed.get(key) ?? 0) < RETRY) { if (stale) return stale; throw new Error('feed unavailable'); }
  if (!loading.has(key)) {
    loading.set(key, load().then((body) => {
      const e = { body, at: Date.now() };
      store.delete(key); store.set(key, e); failed.delete(key);
      if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value);
      return e;
    }, (e) => { if (failed.size > MAX_ENTRIES) failed.clear(); failed.set(key, Date.now()); throw e; }).finally(() => loading.delete(key)));
  }
  try { return { ...(await loading.get(key)), how: 'miss' }; } catch (e) { if (stale) return stale; throw e; }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const reply = (status, body, headers = {}) => new Response(body, { status, headers: { ...CORS, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });

// ---- opt-in crash and speed reports: one log line each, with only the fields the app is known to send
let quota = { at: 0, n: 0 };
async function report(req) {
  if (Date.now() - quota.at > MIN) quota = { at: Date.now(), n: 0 };
  if (++quota.n > 120) return reply(429, 'slow down');
  if (Number(req.headers.get('content-length') ?? 0) > 60e3) return reply(413, 'too long');
  const text = await req.text();
  if (text.length > 60e3) return reply(413, 'too long');
  let list; try { list = JSON.parse(text); } catch { return reply(400, 'not JSON'); }
  if (!Array.isArray(list)) return reply(400, 'not a list');
  for (const r of list.slice(0, 20)) {
    const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined);
    console.log('report ' + JSON.stringify({ kind: s(r?.kind, 10), at: s(r?.at, 20), app: s(r?.app, 40), os: s(r?.os, 40), name: s(r?.name, 80), ms: Number.isFinite(r?.ms) ? r.ms : undefined, text: s(r?.text, 300), where: s(r?.where, 1500) }));
  }
  return reply(204, null);
}

export async function handle(req) {
  const { pathname, searchParams } = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return reply(204, null);
  if (req.method === 'POST' && pathname === '/v1/report') return report(req);
  if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, 'no');
  if (pathname === '/') return reply(200, 'ok');
  for (const [re, make] of ROUTES) {
    const m = pathname.match(re);
    if (!m) continue;
    try {
      const route = make(m.slice(1), searchParams), r = await cached(route);
      const left = r.how === 'stale' ? 30 : Math.max(1, Math.round((route.fresh - (Date.now() - r.at)) / 1000));
      return reply(200, r.body, {
        'Content-Type': `${route.type ?? 'application/json'}; charset=utf-8`, 'X-Cache': r.how, Age: String(Math.round((Date.now() - r.at) / 1000)),
        'Cache-Control': `public, max-age=0, s-maxage=${left}, stale-while-revalidate=${Math.round(route.fresh / 1000)}, stale-if-error=${Math.round(route.keep / 1000)}`,
      });
    } catch (e) {
      // 502 tells the app "this feed, not me": it then asks the feed itself
      return reply(e.status ?? 502, e.status ? e.message : 'feed unavailable');
    }
  }
  return reply(404, 'not found');
}
