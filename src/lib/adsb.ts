import * as sat from 'satellite.js';
import { D2R, destination, distanceKm, FT_TO_KM, KT_TO_KMH, Observer, R2D, wrap360 } from './geo';
import { toGd } from './orbit';

export type RawPlane = {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  desc?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | 'ground';
  alt_geom?: number;
  gs?: number;
  track?: number;
  baro_rate?: number;
  seen_pos?: number;
  squawk?: string;
  ownOp?: string;
  year?: string;
  category?: string;
  seen?: number;
  emergency?: string;
};

export type PlaneFeed = { planes: RawPlane[]; fetchedAt: number; source: string };

export type PlaneLook = {
  id: string;
  call: string;
  reg?: string;
  type?: string;
  desc?: string;
  lat: number;
  lon: number;
  altFt: number;
  gsKt: number;
  track: number | null;
  vrFpm: number;
  az: number;
  el: number;
  rangeKm: number;
  groundKm: number;
  onGround: boolean;
};

/**
 * Free community ADS-B aggregators (same readsb JSON format). adsb.fi is first: no daily cap, ~1 request/second.
 * adsb.lol is the fallback (500 requests/day). Browsers can't read either (no CORS headers); native apps can.
 * EXPO_PUBLIC_ADSB_PROXY lets you point the app at your own CORS-enabled relay (used for web previews).
 */
const SOURCES: { name: string; url: (lat: string, lon: string, nm: number) => string }[] = [
  { name: 'adsb.fi', url: (la, lo, nm) => `https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/${nm}` },
  { name: 'adsb.lol', url: (la, lo, nm) => `https://api.adsb.lol/v2/point/${la}/${lo}/${nm}` },
];

const FEED_TIMEOUT_MS = 8000;

/** fetch() that gives up: a stalled mobile connection otherwise hangs forever and the fallback source is never tried. */
async function fetchJson(url: string, ms = FEED_TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Aircraft feed responded ${res.status}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/**
 * OpenSky Network: a second, independent receiver network (anonymous, rate limited, positions ~10 s old). Community feeds
 * like adsb.fi have almost no receivers in parts of the world (e.g. Pakistan returns 0 aircraft), where OpenSky still sees some.
 * Used only when the primary feeds come back empty or fail; results are cached ~25 s to stay inside the anonymous quota.
 */
let osCache: { key: string; at: number; feed: PlaneFeed } | null = null;
async function fetchOpenSky(o: Observer, radiusNm: number): Promise<PlaneFeed> {
  const nm = Math.min(250, radiusNm), dLat = nm / 60, dLon = dLat / Math.max(0.2, Math.cos(o.lat * D2R));
  const q = `lamin=${(o.lat - dLat).toFixed(2)}&lamax=${(o.lat + dLat).toFixed(2)}&lomin=${(o.lon - dLon).toFixed(2)}&lomax=${(o.lon + dLon).toFixed(2)}`;
  if (osCache && osCache.key === q && Date.now() - osCache.at < 25_000) return osCache.feed;
  const data = await fetchJson(`https://opensky-network.org/api/states/all?${q}`, 12_000);
  const now = Date.now(), tNow = typeof data.time === 'number' ? data.time : now / 1000;
  const planes: RawPlane[] = [];
  for (const v of (data.states ?? []) as any[][]) {
    const [hex, call, , timePos, , lon, lat, baro, ground, vel, trk, vr, , geo, squawk] = v;
    if (lat == null || lon == null || timePos == null) continue;
    planes.push({
      hex: String(hex), flight: call ? String(call).trim() : undefined, lat, lon,
      alt_baro: ground ? 'ground' : baro != null ? Math.round(baro * 3.28084) : undefined,
      alt_geom: geo != null ? Math.round(geo * 3.28084) : undefined,
      gs: vel != null ? vel * 1.94384 : undefined, track: trk ?? undefined,
      baro_rate: vr != null ? vr * 196.85 : undefined, seen_pos: Math.max(0, tNow - timePos), squawk: squawk ?? undefined,
    });
  }
  const feed = { planes, fetchedAt: now, source: 'OpenSky' };
  osCache = { key: q, at: now, feed };
  return feed;
}

let primaryEmptyUntil = 0; // after both community feeds return nothing, go straight to OpenSky for a minute

export async function fetchPlanes(o: Observer, radiusNm: number): Promise<PlaneFeed> {
  const la = o.lat.toFixed(3), lo = o.lon.toFixed(3), nm = Math.min(250, radiusNm);
  const proxy = process.env.EXPO_PUBLIC_ADSB_PROXY;
  // web: the Metro dev server relays the feeds (see metro.config.js); try it first, then the direct URLs
  const web = process.env.EXPO_OS === 'web';
  const list: { name: string; url: string }[] = proxy ? [{ name: 'proxy', url: `${proxy}?lat=${la}&lon=${lo}&nm=${nm}` }]
    : [...(web ? [{ name: 'relay', url: `/__adsb?lat=${la}&lon=${lo}&nm=${nm}` }] : []), ...SOURCES.map((s) => ({ name: s.name, url: s.url(la, lo, nm) }))];
  const errors: string[] = [];
  let empty: PlaneFeed | null = null;
  if (Date.now() >= primaryEmptyUntil) {
    for (const src of list) {
      try {
        const data = await fetchJson(src.url);
        const planes = data.aircraft ?? data.ac;
        if (!Array.isArray(planes)) throw new Error('unexpected response');
        if (planes.length) return { planes: planes as RawPlane[], fetchedAt: Date.now(), source: src.name };
        empty = { planes: [], fetchedAt: Date.now(), source: src.name };
      } catch (e: any) {
        errors.push(`${src.name}: ${e?.name === 'AbortError' ? 'timed out' : e?.message ?? 'failed'}`);
      }
    }
    if (empty) primaryEmptyUntil = Date.now() + 60_000;
  }
  try {
    const f = await fetchOpenSky(o, radiusNm);
    if (f.planes.length || empty || primaryEmptyUntil > Date.now()) return f;
    errors.push('OpenSky: no aircraft');
  } catch (e: any) {
    errors.push(`OpenSky: ${e?.name === 'AbortError' ? 'timed out' : e?.message ?? 'failed'}`);
  }
  if (empty) return empty;
  throw new Error(errors.join(' · ') || 'Aircraft feed unavailable');
}

/** Dead-reckon one aircraft to time `t` (ms) and compute where it is in the observer's sky. */
export function planeAt(p: RawPlane, fetchedAt: number, t: number, o: Observer): PlaneLook | null {
  if (p.lat == null || p.lon == null) return null;
  const onGround = p.alt_baro === 'ground';
  const baseFt = onGround ? 0 : typeof (p.alt_geom ?? p.alt_baro) === 'number' ? ((p.alt_geom ?? p.alt_baro) as number) : 0;
  const gs = p.gs ?? 0;
  const trk = p.track ?? null;
  const ageSec = Math.max(0, (t - fetchedAt) / 1000 + (p.seen_pos ?? 0));
  let { lat, lon } = p;
  let altFt = baseFt;
  if (!onGround && trk !== null && gs > 0) {
    ({ lat, lon } = destination(lat, lon, trk, (gs * KT_TO_KMH * ageSec) / 3600));
  }
  const vr = p.baro_rate ?? 0;
  if (!onGround) altFt = Math.max(0, baseFt + (vr * ageSec) / 60);

  const ecf = sat.geodeticToEcf({ latitude: (lat * Math.PI) / 180, longitude: (lon * Math.PI) / 180, height: altFt * FT_TO_KM });
  const la = sat.ecfToLookAngles(toGd(o), ecf);
  const rangeKm = la.rangeSat;
  const el = la.elevation * R2D;
  return {
    id: p.hex,
    call: (p.flight ?? '').trim() || p.r || p.hex.toUpperCase(),
    reg: p.r, type: p.t, desc: p.desc,
    lat, lon, altFt, gsKt: gs, track: trk, vrFpm: vr,
    az: wrap360(la.azimuth * R2D), el, rangeKm,
    groundKm: Math.sqrt(Math.max(0, rangeKm ** 2 - (altFt * FT_TO_KM - o.altM / 1000) ** 2)),
    onGround,
  };
}

/** An airliner is "clearly visible" when it is reasonably high and close enough to resolve as more than a speck. */
export const PLANE_MIN_EL = 8;
export const PLANE_MAX_RANGE_KM = 45;
export const isPlaneVisible = (l: PlaneLook) => !l.onGround && l.el >= PLANE_MIN_EL && l.rangeKm <= PLANE_MAX_RANGE_KM;

export type PlaneEvent = {
  visibleNow: boolean;
  appearT: number; appearAz: number; appearEl: number;
  closestT: number; closestAz: number; closestEl: number; closestKm: number;
  vanishT: number; vanishAz: number;
};

/** Scan the next `horizonSec` seconds (5 s steps) and report the first window when the plane is clearly visible. */
export function planeEvent(p: RawPlane, fetchedAt: number, now: number, o: Observer, horizonSec = 900): PlaneEvent | null {
  let start: PlaneLook & { t: number } | null = null;
  let last: (PlaneLook & { t: number }) | null = null;
  let best: (PlaneLook & { t: number }) | null = null;
  for (let s = 0; s <= horizonSec; s += 5) {
    const t = now + s * 1000;
    const l = planeAt(p, fetchedAt, t, o);
    if (!l) return null;
    if (isPlaneVisible(l)) {
      if (!start) start = { ...l, t };
      last = { ...l, t };
      if (!best || l.rangeKm < best.rangeKm) best = { ...l, t };
    } else if (start) break;
  }
  if (!start || !last || !best) return null;
  return {
    visibleNow: start.t === now,
    appearT: start.t, appearAz: start.az, appearEl: start.el,
    closestT: best.t, closestAz: best.az, closestEl: best.el, closestKm: best.rangeKm,
    vanishT: last.t, vanishAz: last.az,
  };
}

// ------------------------------------------------------------------ flight details (best effort)
export type Airport = { name: string; city?: string; iata?: string; icao?: string; country?: string; lat?: number; lon?: number };
export type FlightInfo = {
  airline?: string; flightNo?: string; origin?: Airport; destination?: Airport;
  owner?: string; manufacturer?: string; model?: string; photo?: string; photoThumb?: string;
};
const flightCache = new Map<string, FlightInfo | null>();
const inflight = new Map<string, Promise<FlightInfo | null>>();
const airport = (a: any): Airport | undefined => (a ? {
  name: a.name ?? '', city: a.municipality, iata: a.iata_code, icao: a.icao_code, country: a.country_name, lat: a.latitude, lon: a.longitude,
} : undefined);

async function getJson(url: string, ms = 8000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
}

/**
 * Airline, route, operator and photo for one aircraft, from the free adsbdb.com community database (callsign → flight
 * route, mode-S hex → airframe). ADS-B itself carries none of this, so it can be missing or wrong (charters, private jets,
 * reused callsigns). Scheduled departure/arrival times are not in any free source; see `flightProgress` for the estimates.
 */
export function lookupFlight(callsign: string | undefined, hex: string): Promise<FlightInfo | null> {
  const call = (callsign ?? '').trim().toUpperCase();
  const key = `${call}|${hex}`;
  if (flightCache.has(key)) return Promise.resolve(flightCache.get(key) ?? null);
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const [route, plane] = await Promise.all([
      call ? getJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(call)}`) : null,
      getJson(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(hex)}`),
    ]);
    const fr = route?.response?.flightroute, ac = plane?.response?.aircraft;
    const info: FlightInfo = {
      airline: fr?.airline?.name ?? ac?.registered_owner, flightNo: fr?.callsign_iata ?? undefined,
      origin: airport(fr?.origin), destination: airport(fr?.destination),
      owner: ac?.registered_owner, manufacturer: ac?.manufacturer, model: ac?.type, photo: ac?.url_photo, photoThumb: ac?.url_photo_thumbnail,
    };
    const empty = !info.airline && !info.origin && !info.model;
    flightCache.set(key, empty ? null : info);
    inflight.delete(key);
    return empty ? null : info;
  })();
  inflight.set(key, p);
  return p;
}

export type FlightProgress = {
  fraction: number; flownKm: number; remainingKm: number;
  /** estimated, from distance and current ground speed */
  etaT: number | null; departedT: number | null;
};

/** Progress along origin → destination, with an ETA from great-circle distance at the current ground speed. */
export function flightProgress(info: FlightInfo | null, lat: number, lon: number, gsKt: number, now: number): FlightProgress | null {
  const o = info?.origin, d = info?.destination;
  if (!o || !d || o.lat == null || o.lon == null || d.lat == null || d.lon == null) return null;
  const flownKm = distanceKm(o.lat, o.lon, lat, lon), remainingKm = distanceKm(lat, lon, d.lat, d.lon);
  const total = flownKm + remainingKm;
  const kmh = gsKt * KT_TO_KMH;
  return {
    fraction: total > 0 ? Math.min(1, Math.max(0, flownKm / total)) : 0, flownKm, remainingKm,
    etaT: kmh > 150 ? now + (remainingKm / kmh) * 3600e3 : null,
    departedT: kmh > 150 ? now - (flownKm / kmh) * 3600e3 : null,
  };
}
