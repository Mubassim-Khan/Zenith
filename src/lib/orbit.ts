import * as sat from 'satellite.js';
import { D2R, Observer, R2D, wrap180, wrap360 } from './geo';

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
export function groundTrack(def: SatDef, t0: number, seconds: number, stepSec: number) {
  const out: { latitude: number; longitude: number; altKm: number }[] = [];
  for (let s = 0; s <= seconds; s += stepSec) {
    const l = overGround(def, t0 + s * 1000);
    if (l) out.push({ latitude: l.lat, longitude: l.lon, altKm: l.altKm });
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

// ---- skipping ahead. A low satellite spends ~95% of the day far below the horizon. How far it is from being visible (as an angle
// at the Earth's centre) and the fastest that angle can shrink give a time before which it cannot possibly rise, so nothing in
// between needs computing. The bounds are deliberately loose: the passes found are exactly those of a full scan (tested).
const MU = 398600.8, RE = 6378.137, W_EARTH = 7.2921159e-5;

type Reach = { /** apogee distance, km */ far: number; /** fastest angular speed over the ground, rad/s */ rate: number };
const reaches = new WeakMap<sat.SatRec, Reach>();
function reachOf(rec: sat.SatRec): Reach {
  let r = reaches.get(rec);
  if (!r) {
    const n = rec.no / 60, e = Math.min(0.95, rec.ecco), a = Math.cbrt(MU / (n * n));
    r = { far: a * (1 + e) * 1.01 + 20, rate: 1.05 * ((n * (1 + e) ** 2) / (1 - e * e) ** 1.5 + W_EARTH) };
    reaches.set(rec, r);
  }
  return r;
}

type Site = { x: number; y: number; z: number; /** straight up */ ux: number; uy: number; uz: number; /** unit vector from the Earth's centre */ cx: number; cy: number; cz: number; r: number };
function siteOf(gd: sat.GeodeticLocation): Site {
  const p = sat.geodeticToEcf(gd), r = Math.hypot(p.x, p.y, p.z), cl = Math.cos(gd.latitude);
  return { ...p, ux: cl * Math.cos(gd.longitude), uy: cl * Math.sin(gd.longitude), uz: Math.sin(gd.latitude), cx: p.x / r, cy: p.y / r, cz: p.z / r, r };
}

/** Seconds during which a satellite now at `ecf` cannot climb above `minEl` (degrees). 0 = it might be up already. */
function hiddenFor(rec: sat.SatRec, ecf: { x: number; y: number; z: number }, s: Site, minEl: number): number {
  const { far, rate } = reachOf(rec);
  const e = (minEl - 0.5) * D2R;
  const cos = (ecf.x * s.cx + ecf.y * s.cy + ecf.z * s.cz) / Math.hypot(ecf.x, ecf.y, ecf.z);
  const away = Math.acos(Math.max(-1, Math.min(1, cos)));
  const limit = Math.acos(Math.min(1, (Math.min(s.r, RE) * Math.cos(e)) / far)) - e + 0.01;
  return Math.max(0, (away - limit) / rate);
}

const JD_UNIX = 2440587.5;
/** Position over the ground at `t` (ms), without the Date and calendar work of sat.propagate(). */
export function ecfAt(rec: sat.SatRec, t: number): { x: number; y: number; z: number } | null {
  const pv = sat.sgp4(rec, (t / 86400e3 + JD_UNIX - rec.jdsatepoch) * 1440);
  if (!pv || !Number.isFinite(pv.position.x)) return null;
  return sat.eciToEcf(pv.position, sat.gstime(t / 86400e3 + JD_UNIX));
}

/** The point on the ground a satellite is above, and how high it is, without the rest of satLook(). */
export function overGround(def: SatDef, t: number): { lat: number; lon: number; altKm: number } | null {
  const jd = t / 86400e3 + JD_UNIX, pv = sat.sgp4(def.rec, (jd - def.rec.jdsatepoch) * 1440);
  if (!pv || !Number.isFinite(pv.position.x)) return null;
  const g = sat.eciToGeodetic(pv.position, sat.gstime(jd));
  return { lat: g.latitude * R2D, lon: wrap180(g.longitude * R2D), altKm: g.height };
}

const elevation = (p: { x: number; y: number; z: number }, s: Site) => {
  const dx = p.x - s.x, dy = p.y - s.y, dz = p.z - s.z;
  return Math.asin((dx * s.ux + dy * s.uy + dz * s.uz) / Math.hypot(dx, dy, dz)) * R2D;
};

/**
 * Keeps a list of satellites cheap to redraw every second: those below the horizon are left alone until they could be back.
 * One per place; `looks` returns only what is above `minEl`.
 */
export class Sieve {
  private until = new Map<sat.SatRec, number>();
  private site: Site;
  constructor(private o: Observer, private minEl = -1) { this.site = siteOf(toGd(o)); }
  /** is this observer the one the sieve was made for? */
  fits(o: Observer) { return o.lat === this.o.lat && o.lon === this.o.lon && o.altM === this.o.altM; }
  looks(sats: SatDef[], ctx: Ctx): { s: SatDef; l: Look }[] {
    const t = ctx.date.getTime(), out: { s: SatDef; l: Look }[] = [];
    for (const s of sats) {
      const u = this.until.get(s.rec);
      // the lower bound matters when the clock is moved back
      if (u !== undefined && t < u && t > u - 7200e3) continue;
      const l = satLook(s, ctx);
      if (!l) continue;
      if (l.el >= this.minEl) { out.push({ s, l }); this.until.delete(s.rec); continue; }
      const p = ecfAt(s.rec, t), wait = p ? hiddenFor(s.rec, p, this.site, this.minEl) : 0;
      if (wait > 2) this.until.set(s.rec, t + Math.min(wait, 7000) * 1000); else this.until.delete(s.rec);
    }
    return out;
  }
}

/**
 * Passes of one satellite above `minEl` that begin within [from, from + hours].
 * Coarse 30 s scan that jumps over the time the satellite cannot be up; horizon crossings refined by bisection.
 */
export function predictPasses(def: SatDef, o: Observer, from: number, hours: number, minEl: number): Pass[] {
  const STEP = 30_000;
  const end = from + hours * 3600_000;
  const site = siteOf(toGd(o));
  const elAt = (t: number) => { const p = ecfAt(def.rec, t); return p ? elevation(p, site) : -90; };
  const passes: Pass[] = [];
  let prevEl = elAt(from);
  let prevT = from;
  let riseT: number | null = prevEl >= minEl ? from : null;
  let ongoing = riseT !== null;

  // a pass that has begun by the end of the window is followed until it sets (6 h at most, for very high orbits)
  for (let t = from + STEP; t <= end + STEP || (riseT !== null && t <= end + 6 * 3600e3); t += STEP) {
    const p = ecfAt(def.rec, t);
    const el = p ? elevation(p, site) : -90;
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
    if (p && el < minEl) {
      // whole steps, so a scan with and without skipping looks at the same moments
      const steps = Math.floor((hiddenFor(def.rec, p, site, minEl) * 1000) / STEP) - 1;
      if (steps > 0) { t += steps * STEP; prevT = t; }
    }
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
