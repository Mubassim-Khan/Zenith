import * as sat from 'satellite.js';
import { destination, FT_TO_KM, KT_TO_KMH, Observer, R2D, wrap360 } from './geo';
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

export type PlaneFeed = { planes: RawPlane[]; fetchedAt: number };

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

export async function fetchPlanes(o: Observer, radiusNm: number): Promise<PlaneFeed> {
  const la = o.lat.toFixed(3), lo = o.lon.toFixed(3), nm = Math.min(250, radiusNm);
  const proxy = process.env.EXPO_PUBLIC_ADSB_PROXY;
  const urls = proxy ? [`${proxy}?lat=${la}&lon=${lo}&nm=${nm}`] : SOURCES.map((s) => s.url(la, lo, nm));
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Aircraft feed responded ${res.status}`);
      const data = await res.json();
      const planes = (data.aircraft ?? data.ac ?? []) as RawPlane[];
      return { planes, fetchedAt: Date.now() };
    } catch (e) { lastErr = e; }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Aircraft feed unavailable');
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

// ------------------------------------------------------------------ route lookup (best effort)
export type Route = { codes: string; airports: { name: string; code: string; country?: string }[] };
const routeCache = new Map<string, Route | null>();

/**
 * Origin/destination for a callsign via adsb.lol's community route database. ADS-B itself does not carry
 * routes, so this can be missing or wrong for charter/private flights. Results are cached per callsign.
 */
export async function lookupRoute(callsign: string, lat: number, lon: number): Promise<Route | null> {
  const key = callsign.trim().toUpperCase();
  if (!key || routeCache.has(key)) return routeCache.get(key) ?? null;
  try {
    const res = await fetch('https://api.adsb.lol/api/0/routeset', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planes: [{ callsign: key, lat, lng: lon }] }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    const r = Array.isArray(data) ? data[0] : null;
    const codes: string | undefined = r?._airport_codes_iata || r?.airport_codes;
    const route: Route | null = codes && codes !== 'unknown'
      ? { codes, airports: (r?._airports ?? []).map((a: any) => ({ name: a.name ?? '', code: a.iata || a.icao || '', country: a.countryiso2 })) }
      : null;
    routeCache.set(key, route);
    return route;
  } catch {
    routeCache.set(key, null);
    return null;
  }
}
