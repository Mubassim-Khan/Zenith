/**
 * Sky projection + per-time scene cache, shared by the planetarium and the AR overlay.
 * Everything is expressed as East/North/Up unit vectors so panning/zooming only needs 3 dot products per point.
 */
import { altAz, BODIES, CONSTELLATIONS, lstDeg, MESSIER, MILKY_WAY, starColor, STARS, type BodyPos } from './astro';
import { D2R, Observer, R2D, wrap360 } from './geo';

export type Proj = 'stereo' | 'rect';
export type View = { az: number; alt: number; fov: number; w: number; h: number; proj: Proj };
export type Vec = [number, number, number];

export const enu = (azDeg: number, altDeg: number): Vec => {
  const a = azDeg * D2R, e = altDeg * D2R;
  return [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
};

export type Projector = {
  /** screen [x, y] or null when the direction can't be drawn */
  p: (v: Vec) => [number, number] | null;
  scale: number;
  view: View;
};

export function makeProjector(view: View): Projector {
  const h = view.az * D2R, pt = view.alt * D2R;
  const f: Vec = [Math.sin(h) * Math.cos(pt), Math.cos(h) * Math.cos(pt), Math.sin(pt)];
  const r: Vec = [Math.cos(h), -Math.sin(h), 0];
  const u: Vec = [-Math.sin(h) * Math.sin(pt), -Math.cos(h) * Math.sin(pt), Math.cos(pt)];
  const half = (view.fov * D2R) / 2;
  const scale = view.proj === 'stereo' ? view.w / 2 / (2 * Math.tan(half / 2)) : view.w / 2 / Math.tan(half);
  const cx = view.w / 2, cy = view.h / 2;
  const p = (v: Vec): [number, number] | null => {
    const zc = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
    const xc = v[0] * r[0] + v[1] * r[1];
    const yc = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
    if (view.proj === 'stereo') {
      if (zc < -0.85) return null;
      const k = 2 / (1 + zc);
      return [cx + xc * k * scale, cy - yc * k * scale];
    }
    if (zc < 0.04) return null;
    return [cx + (xc / zc) * scale, cy - (yc / zc) * scale];
  };
  return { p, scale, view };
}

/** Screen point → az/alt (inverse projection), for tap-to-identify. */
export function unproject(sx: number, sy: number, view: View) {
  const h = view.az * D2R, pt = view.alt * D2R;
  const f: Vec = [Math.sin(h) * Math.cos(pt), Math.cos(h) * Math.cos(pt), Math.sin(pt)];
  const r: Vec = [Math.cos(h), -Math.sin(h), 0];
  const u: Vec = [-Math.sin(h) * Math.sin(pt), -Math.cos(h) * Math.sin(pt), Math.cos(pt)];
  const { scale } = makeProjector(view);
  const X = (sx - view.w / 2) / scale, Y = -(sy - view.h / 2) / scale;
  let d: Vec;
  if (view.proj === 'stereo') {
    const rho = Math.hypot(X, Y);
    const c = 2 * Math.atan(rho / 2);
    const s = rho > 1e-9 ? Math.sin(c) / rho : 0;
    d = [0, 1, 2].map((i) => Math.cos(c) * f[i] + s * (X * r[i] + Y * u[i])) as Vec;
  } else {
    const n = Math.hypot(1, X, Y);
    d = [0, 1, 2].map((i) => (f[i] + X * r[i] + Y * u[i]) / n) as Vec;
  }
  return { az: wrap360(Math.atan2(d[0], d[1]) * R2D), alt: Math.asin(Math.max(-1, Math.min(1, d[2]))) * R2D };
}

/** Angular separation (deg) of two az/alt directions. */
export function sep(az1: number, alt1: number, az2: number, alt2: number) {
  const a = enu(az1, alt1), b = enu(az2, alt2);
  return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * R2D;
}

// ------------------------------------------------------------------ scene (depends on time + place only)
export type SceneStar = { v: Vec; alt: number; az: number; mag: number; color: string; name?: string; idx: number };
export type Scene = {
  stars: SceneStar[];
  consts: { id: string; name: string; label: Vec; labelAlt: number; segs: [Vec, Vec][] }[];
  mw: Vec[][][];
  messier: { id: string; name: string; type: string; mag: number; v: Vec; alt: number; az: number }[];
  bodies: (BodyPos & { v: Vec })[];
  /** equatorial (RA/Dec) grid polylines */
  eq: Vec[][];
  lst: number;
};

export function buildScene(date: Date, o: Observer, bodies: BodyPos[]): Scene {
  const lst = lstDeg(date, o.lon);
  const conv = (ra: number, dec: number) => { const h = altAz(ra, dec, o.lat, lst); return { v: enu(h.az, h.alt), alt: h.alt, az: h.az }; };
  const stars: SceneStar[] = STARS.map((s, idx) => {
    const h = conv(s.ra, s.dec);
    return { v: h.v, alt: h.alt, az: h.az, mag: s.mag, color: starColor(s.bv), name: s.name && s.mag < 2.2 ? s.name : undefined, idx };
  });
  const consts = CONSTELLATIONS.map((c) => {
    const lab = conv(c.ra, c.dec);
    const segs: [Vec, Vec][] = [];
    for (const line of c.lines) for (let i = 1; i < line.length; i++) segs.push([conv(line[i - 1][0], line[i - 1][1]).v, conv(line[i][0], line[i][1]).v]);
    return { id: c.id, name: c.name, label: lab.v, labelAlt: lab.alt, segs };
  });
  const mw = MILKY_WAY.map((level) => level.map((ring) => ring.map(([ra, dec]) => conv(ra, dec).v)));
  const messier = MESSIER.map((m) => { const h = conv(m.ra, m.dec); return { ...m, v: h.v, alt: h.alt, az: h.az }; });
  const eq: Vec[][] = [];
  for (const dec of [-60, -30, 0, 30, 60]) { const line: Vec[] = []; for (let ra = 0; ra <= 360; ra += 6) line.push(conv(ra, dec).v); eq.push(line); }
  for (let ra = 0; ra < 360; ra += 30) { const line: Vec[] = []; for (let dec = -84; dec <= 84; dec += 6) line.push(conv(ra, dec).v); eq.push(line); }
  return { stars, consts, mw, messier, bodies: bodies.map((b) => ({ ...b, v: enu(b.az, b.alt) })), eq, lst };
}

/** Faintest magnitude worth drawing: depends on sky brightness and zoom. */
/** Faintest naked-eye star by Bortle sky class (1 = pristine dark sky ... 9 = inner city). */
export const BORTLE_LIMIT = [99, 7.6, 7.1, 6.6, 6.2, 5.6, 5.1, 4.6, 4.1, 3.6];

export function limitingMag(sunAlt: number, fov: number) {
  const zoomBoost = Math.max(0, Math.log2(90 / Math.max(5, fov))) * 0.8;
  if (sunAlt > 0) return -1.5; // daytime: only the brightest few
  if (sunAlt > -6) return 1.5 + zoomBoost;
  if (sunAlt > -12) return 3.8 + zoomBoost;
  return 5.6 + zoomBoost;
}

export { BODIES };
