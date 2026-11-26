import * as sat from 'satellite.js';
import { D2R, Observer, R2D, wrap360 } from './geo';

export const MIN_SUN_DEPRESSION = -6; // observer sun elevation (deg) below which the sky is dark enough (civil twilight)
const AU_KM = 149597870.7;

export type SatDef = { norad: number; name: string; rec: sat.SatRec; group: string };

/** Everything that depends on time + observer but not on the individual satellite. */
export type Ctx = {
  date: Date;
  gmst: number;
  obs: sat.GeodeticLocation;
  sunEciAU: { x: number; y: number; z: number };
  sunEl: number;
  sunAz: number;
};

export type Look = {
  az: number;
  el: number;
  range: number;
  lat: number;
  lon: number;
  altKm: number;
  speedKms: number;
  sunlit: boolean;
};

export type Sample = { t: number; az: number; el: number; sunlit: boolean };

export const toGd = (o: Observer): sat.GeodeticLocation => ({
  latitude: o.lat * D2R,
  longitude: o.lon * D2R,
  height: o.altM / 1000,
});

export function makeCtx(date: Date, o: Observer): Ctx {
  const gmst = sat.gstime(date);
  const obs = toGd(o);
  const sunEciAU = sat.sunPos(sat.jday(date)).rsun;
  const sunEcf = sat.eciToEcf(
    { x: sunEciAU.x * AU_KM, y: sunEciAU.y * AU_KM, z: sunEciAU.z * AU_KM }, gmst);
  const la = sat.ecfToLookAngles(obs, sunEcf);
  return { date, gmst, obs, sunEciAU, sunEl: la.elevation * R2D, sunAz: wrap360(la.azimuth * R2D) };
}

export function sunAltAz(date: Date, o: Observer) {
  const c = makeCtx(date, o);
  return { el: c.sunEl, az: c.sunAz };
}

export function satLook(def: SatDef, ctx: Ctx): Look | null {
  const pv = sat.propagate(def.rec, ctx.date);
  if (!pv) return null;
  const { position: pos, velocity: vel } = pv;
  if (!Number.isFinite(pos.x)) return null;
  const ecf = sat.eciToEcf(pos, ctx.gmst);
  const la = sat.ecfToLookAngles(ctx.obs, ecf);
  const gd = sat.eciToGeodetic(pos, ctx.gmst);
  return {
    az: wrap360(la.azimuth * R2D),
    el: la.elevation * R2D,
    range: la.rangeSat,
    lat: sat.degreesLat(gd.latitude),
    lon: sat.degreesLong(gd.longitude),
    altKm: gd.height,
    speedKms: Math.hypot(vel.x, vel.y, vel.z),
    sunlit: sat.shadowFraction(ctx.sunEciAU, pos) < 0.5,
  };
}

/** Elevation only (no Sun/shadow work): the fast path for scanning many hours of passes. */
export function satEl(def: SatDef, t: number, obsGd: sat.GeodeticLocation): number {
  const d = new Date(t);
  const pv = sat.propagate(def.rec, d);
  if (!pv || !Number.isFinite(pv.position.x)) return -90;
  const ecf = sat.eciToEcf(pv.position, sat.gstime(d));
  return sat.ecfToLookAngles(obsGd, ecf).elevation * R2D;
}

/** Cheap az/el/sunlit for a point in time (used for trails and predictions). */
export function satSample(def: SatDef, t: number, o: Observer): Sample | null {
  const l = satLook(def, makeCtx(new Date(t), o));
  return l ? { t, az: l.az, el: l.el, sunlit: l.sunlit } : null;
}

export function trajectory(def: SatDef, t0: number, seconds: number, stepSec: number, o: Observer): Sample[] {
  const out: Sample[] = [];
  for (let s = 0; s <= seconds; s += stepSec) {
    const p = satSample(def, t0 + s * 1000, o);
    if (p) out.push(p);
  }
  return out;
}

/** Sub-satellite points (lat/lon) for drawing a ground track on a map. */
export function groundTrack(def: SatDef, t0: number, seconds: number, stepSec: number, o: Observer) {
  const out: { latitude: number; longitude: number }[] = [];
  for (let s = 0; s <= seconds; s += stepSec) {
    const l = satLook(def, makeCtx(new Date(t0 + s * 1000), o));
    if (l) out.push({ latitude: l.lat, longitude: l.lon });
  }
  return out;
}

export type Visibility ='visible' | 'daylight' | 'eclipsed';

export type Pass = {
  id: string;
  norad: number;
  name: string;
  riseT: number; riseAz: number;
  peakT: number; peakAz: number; peakEl: number;
  setT: number; setAz: number;
  ongoing: boolean;
  visibility: Visibility;
  /** first/last moments when the satellite is above min elevation, sunlit and the sky is dark (null if never) */
  visFrom: number | null;
  visTo: number | null;
};

export const periodMinutes = (rec: sat.SatRec) => (2 * Math.PI) / rec.no;

/**
 * Passes of one satellite above `minEl` within [from, from + hours].
 * Coarse 30 s scan, horizon crossings refined by bisection.
 */
export function predictPasses(def: SatDef, o: Observer, from: number, hours: number, minEl: number): Pass[] {
  const STEP = 30_000;
  const end = from + hours * 3600_000;
  const gd = toGd(o);
  const elAt = (t: number) => satEl(def, t, gd);
  const passes: Pass[] = [];
  let prevEl = elAt(from);
  let prevT = from;
  let riseT: number | null = prevEl >= minEl ? from : null;
  let ongoing = riseT !== null;

  for (let t = from + STEP; t <= end + STEP; t += STEP) {
    const el = elAt(t);
    if (riseT === null && prevEl < minEl && el >= minEl) {
      riseT = bisect(elAt, prevT, t, minEl, true);
      ongoing = false;
    } else if (riseT !== null && prevEl >= minEl && el < minEl) {
      const setT = bisect(elAt, prevT, t, minEl, false);
      passes.push(describe(def, o, riseT, setT, ongoing, minEl));
      riseT = null;
      ongoing = false;
    }
    prevEl = el;
    prevT = t;
    if (t > end && riseT === null) break;
  }
  return passes.filter((p) => p.riseT <= end);
}

function bisect(f: (t: number) => number, a: number, b: number, level: number, rising: boolean) {
  for (let i = 0; i < 9; i++) {
    const m = (a + b) / 2;
    const above = f(m) >= level;
    if (above === rising) b = m; else a = m;
  }
  return (a + b) / 2;
}

function describe(def: SatDef, o: Observer, riseT: number, setT: number, ongoing: boolean, minEl: number): Pass {
  const N = Math.max(8, Math.ceil((setT - riseT) / 15_000));
  let peak: Sample | null = null;
  let visFrom: number | null = null, visTo: number | null = null;
  let anyDark = false, anySunlit = false;
  for (let i = 0; i <= N; i++) {
    const t = riseT + ((setT - riseT) * i) / N;
    const ctx = makeCtx(new Date(t), o);
    const l = satLook(def, ctx);
    if (!l) continue;
    if (!peak || l.el > peak.el) peak = { t, az: l.az, el: l.el, sunlit: l.sunlit };
    const dark = ctx.sunEl <= MIN_SUN_DEPRESSION;
    anyDark ||= dark;
    anySunlit ||= l.sunlit;
    if (dark && l.sunlit && l.el >= Math.max(minEl, 5)) {
      visFrom ??= t;
      visTo = t;
    }
  }
  const r = satSample(def, riseT, o), s = satSample(def, setT, o);
  const visibility: Visibility = visFrom !== null ? 'visible' : anyDark ? 'eclipsed' : 'daylight';
  return {
    id: `${def.norad}-${Math.round(riseT / 1000)}`,
    norad: def.norad, name: def.name,
    riseT, riseAz: r?.az ?? 0,
    peakT: peak?.t ?? riseT, peakAz: peak?.az ?? 0, peakEl: peak?.el ?? 0,
    setT, setAz: s?.az ?? 0,
    ongoing, visibility, visFrom, visTo,
  };
}

/** Quality 1-5 from peak elevation (higher passes are closer, longer and clearer). */
export const passQuality = (p: Pass) => (p.peakEl >= 70 ? 5 : p.peakEl >= 50 ? 4 : p.peakEl >= 30 ? 3 : p.peakEl >= 15 ? 2 : 1);

export const visibilityLabel: Record<Visibility, string> = {
  visible: 'Visible',
  daylight: 'Daylight',
  eclipsed: 'In shadow',
};
