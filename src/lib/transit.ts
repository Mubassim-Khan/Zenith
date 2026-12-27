/**
 * When the space station crosses the face of the Moon. Only a strip a few kilometres wide sees it, for about a second, so each
 * crossing is found as a line on the ground: the station's shadow, if the Moon were the lamp. The line says how far you are from
 * it and where the nearest good spot is.
 */
import * as A from 'astronomy-engine';
import * as sat from 'satellite.js';
import { bearing, D2R, distanceKm, R2D, type Observer } from './geo';
import { ecfAt, makeCtx, predictPasses, satLook, type SatDef } from './orbit';

type V = { x: number; y: number; z: number };
export type Transit = {
  id: string;
  /** the middle of the crossing, at the best spot */
  t: number;
  /** the nearest place on the centre line */
  spot: { lat: number; lon: number }; km: number; dir: number;
  /** seconds from edge to edge there */
  lasts: number;
  /** the crossing also happens where you live, only shorter */
  home: boolean;
  /** how far from the Moon's middle it passes seen from home, in Moon radii */
  miss: number;
  moonAz: number; moonAlt: number; illum: number;
  sunAlt: number; sunlit: boolean;
};

const AU = 149597870.7, MOON_R = 1737.4, EA = 6378.137, EB = 6356.7523;
export const NEAR_KM = 60;
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: V) => Math.sqrt(dot(a, a));

/** The Moon's centre in the frame that turns with the Earth, km. */
export function moonEcf(t: number): V {
  const d = new Date(t), v = A.RotateVector(A.Rotation_EQJ_EQD(d), A.GeoMoon(d)), g = A.SiderealTime(d) * 15 * D2R, c = Math.cos(g), s = Math.sin(g);
  return { x: (v.x * c + v.y * s) * AU, y: (-v.x * s + v.y * c) * AU, z: v.z * AU };
}

/** Where the line from the Moon through `p` meets ground `h` km above sea level. */
function shadow(p: V, moon: V, h: number): V | null {
  const u = sub(p, moon), n = len(u), k = (EA + h) / (EB + h), R = EA + h;
  const d = { x: u.x / n, y: u.y / n, z: (u.z / n) * k }, q = { x: p.x, y: p.y, z: p.z * k };
  const a = dot(d, d), b = dot(q, d), c = dot(q, q) - R * R, disc = b * b - a * c;
  if (disc < 0) return null;
  const s = (-b - Math.sqrt(disc)) / a;
  return s < 0 ? null : { x: q.x + s * d.x, y: q.y + s * d.y, z: (q.z + s * d.z) / k };
}
const apart = (a: V, b: V) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b)))));

/** the lowest point of a function with one dip between a and b */
function dip(f: (t: number) => number, a: number, b: number) {
  for (let i = 0; i < 40 && b - a > 5; i++) { const m = (b - a) / 3; if (f(a + m) < f(b - m)) b -= m; else a += m; }
  return (a + b) / 2;
}

export function findTransits(def: SatDef, o: Observer, from: number, days: number, maxKm = NEAR_KM): Transit[] {
  const out: Transit[] = [], h = Math.max(0, o.altM / 1000);
  const here = sat.geodeticToEcf({ latitude: o.lat * D2R, longitude: o.lon * D2R, height: h });
  const up = { x: Math.cos(o.lat * D2R) * Math.cos(o.lon * D2R), y: Math.cos(o.lat * D2R) * Math.sin(o.lon * D2R), z: Math.sin(o.lat * D2R) };
  for (const p of predictPasses(def, o, from, days * 24, 10)) {
    const mid = (p.riseT + p.setT) / 2, m0 = moonEcf(mid), toMoon = sub(m0, here);
    if (Math.asin(dot(toMoon, up) / len(toMoon)) * R2D < 9) continue;
    // within one pass the Moon moves in a straight line, near enough
    const m1 = moonEcf(mid + 60e3), v = sub(m1, m0);
    const moon = (t: number): V => { const k = (t - mid) / 60e3; return { x: m0.x + v.x * k, y: m0.y + v.y * k, z: m0.z + v.z * k }; };
    const far = (t: number) => { const s = ecfAt(def.rec, t), g = s && shadow(s, moon(t), h); return g ? len(sub(g, here)) : 1e9; };
    let best = 1e9, bt = 0;
    for (let t = p.riseT; t <= p.setT; t += 10_000) { const d = far(t); if (d < best) { best = d; bt = t; } }
    if (best > maxKm + 400) continue; // the shadow runs at 7 km/s, and several times that under a low Moon
    const t = dip(far, bt - 10_000, bt + 10_000), g = shadow(ecfAt(def.rec, t)!, moon(t), h);
    if (!g || far(t) > maxKm) continue;
    const gd = sat.eciToGeodetic(g, 0), spot = { lat: gd.latitude * R2D, lon: gd.longitude * R2D };
    const sep = (at: V, x: number) => apart(sub(ecfAt(def.rec, x)!, at), sub(moon(x), at));
    const ht = dip((x) => sep(here, x), t - 20_000, t + 20_000), r = Math.asin(MOON_R / len(sub(moon(t), g))), miss = sep(here, ht) / r;
    const illum = A.Illumination(A.Body.Moon, new Date(t)).phase_fraction;
    if (illum < 0.06) continue; // too thin a Moon to see anything cross
    const ctx = makeCtx(new Date(t), o), look = sat.ecfToLookAngles(ctx.obs, moon(t));
    out.push({
      id: `${def.norad}-${Math.round(p.riseT / 60e3)}`, t, spot, km: distanceKm(o.lat, o.lon, spot.lat, spot.lon), dir: bearing(o.lat, o.lon, spot.lat, spot.lon),
      lasts: (2 * r) / (sep(g, t + 500) / 0.5), home: miss < 1, miss,
      moonAz: (look.azimuth * R2D + 360) % 360, moonAlt: look.elevation * R2D, illum, sunAlt: ctx.sunEl, sunlit: satLook(def, ctx)?.sunlit ?? false,
    });
  }
  return out;
}

/** Drag on the station is never known exactly: after a few days the line can move by kilometres. */
export const isRough = (x: Transit, now: number) => x.t - now > 2.5 * 86400e3;
