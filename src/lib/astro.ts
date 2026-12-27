/**
 * Astronomy: Sun, Moon, planets (astronomy-engine, accurate to ~1 arcminute), bright stars and
 * constellations (Hipparcos via d3-celestial, precessed to the current date), plus "when can I see it"
 * windows and an events calendar.
 */
import * as A from 'astronomy-engine';
import skyData from '../data/sky.json';
import { D2R, Observer, R2D, wrap360 } from './geo';

// ------------------------------------------------------------------ catalog
export type BodyId = 'sun' | 'moon' | 'mercury' | 'venus' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune';

export const BODIES: { id: BodyId; name: string; body: A.Body; color: string; blurb: string; nakedEye: boolean }[] = [
  { id: 'sun', name: 'Sun', body: A.Body.Sun, color: '#F2C14E', blurb: 'Our star. Never look at it directly.', nakedEye: true },
  { id: 'moon', name: 'Moon', body: A.Body.Moon, color: '#E8E4DA', blurb: 'Earth’s only natural satellite, 384,400 km away.', nakedEye: true },
  { id: 'mercury', name: 'Mercury', body: A.Body.Mercury, color: '#B8A99A', blurb: 'Elusive. Only seen low in twilight, never far from the Sun.', nakedEye: true },
  { id: 'venus', name: 'Venus', body: A.Body.Venus, color: '#F3E3B5', blurb: 'The brightest planet, the “evening” or “morning star”.', nakedEye: true },
  { id: 'mars', name: 'Mars', body: A.Body.Mars, color: '#E07A5F', blurb: 'The red planet. Brightest around opposition every ~26 months.', nakedEye: true },
  { id: 'jupiter', name: 'Jupiter', body: A.Body.Jupiter, color: '#E9C9A0', blurb: 'Gas giant; binoculars show its four big moons.', nakedEye: true },
  { id: 'saturn', name: 'Saturn', body: A.Body.Saturn, color: '#E6D29A', blurb: 'Ringed planet; a small telescope shows the rings.', nakedEye: true },
  { id: 'uranus', name: 'Uranus', body: A.Body.Uranus, color: '#9FD3D6', blurb: 'At the limit of naked-eye visibility; use binoculars.', nakedEye: false },
  { id: 'neptune', name: 'Neptune', body: A.Body.Neptune, color: '#7C9BE0', blurb: 'Needs a telescope. The most distant planet.', nakedEye: false },
];
export const PLANETS = BODIES.filter((b) => b.id !== 'sun' && b.id !== 'moon');
export const bodyMeta = (id: string) => BODIES.find((b) => b.id === id);

type SkyJson = {
  stars: [number, number, number, number, number][];
  names: Record<string, { n: string; c: string; b: string }>;
  consts: { id: string; name: string; rank: number; ra: number; dec: number; lines: [number, number][][] }[];
  messier: [string, string, string, number, number, number][];
  mw: [number, number][][][];
};
const SKY = skyData as unknown as SkyJson;

// ---- precess J2000 catalog coordinates to the current epoch (first-order, plenty for display)
const YEARS = (Date.now() - Date.UTC(2000, 0, 1, 12)) / (365.25 * 86400000);
function precess(ra: number, dec: number): [number, number] {
  const r = ra * D2R, d = dec * D2R;
  const dRa = (3.075 + 1.336 * Math.sin(r) * Math.tan(Math.max(-1.55, Math.min(1.55, d)))) * 15 / 3600 * YEARS; // deg
  const dDec = (20.04 * Math.cos(r)) / 3600 * YEARS;
  return [wrap360(ra + dRa), dec + dDec];
}

export type Star = { ra: number; dec: number; mag: number; bv: number; hip: number; name?: string; con?: string; bayer?: string };
export const STARS: Star[] = SKY.stars.map(([ra, dec, mag, bv, hip]) => {
  const [r2, d2] = precess(ra, dec);
  const nm = SKY.names[String(hip)];
  return { ra: r2, dec: d2, mag, bv, hip, name: nm?.n, con: nm?.c, bayer: nm?.b };
});
export const NAMED_STARS = STARS.filter((s) => s.name && s.mag <= 2.6);

export type Constellation = { id: string; name: string; rank: number; ra: number; dec: number; lines: [number, number][][] };
export const CONSTELLATIONS: Constellation[] = SKY.consts.map((c) => {
  const [ra, dec] = precess(c.ra, c.dec);
  return { ...c, ra, dec, lines: c.lines.map((l) => l.map(([a, b]) => precess(a, b))) };
});
export const MESSIER = SKY.messier.map(([id, name, type, mag, ra, dec]) => {
  const [r2, d2] = precess(ra, dec);
  return { id, name, type, mag, ra: r2, dec: d2 };
});
export const MILKY_WAY = SKY.mw.map((level) => level.map((ring) => ring.map(([ra, dec]) => precess(ra, dec))));

// ------------------------------------------------------------------ coordinates
export const toObs = (o: Observer) => new A.Observer(o.lat, o.lon, o.altM);

/** Altitude / azimuth (degrees) of a fixed point on the sky, given its J2000 right ascension (hours) and declination (degrees). */
export function pointAltAz(raH: number, decDeg: number, date: Date, o: Observer) {
  const h = A.Horizon(date, toObs(o), raH, decDeg, 'normal');
  return { alt: h.altitude, az: h.azimuth };
}

/** Local sidereal time in degrees. */
export const lstDeg = (date: Date, lon: number) => wrap360(A.SiderealTime(date) * 15 + lon);

/** Fast RA/Dec → Alt/Az (degrees) with a simple refraction term near the horizon. */
export function altAz(raDeg: number, decDeg: number, latDeg: number, lst: number) {
  const H = (lst - raDeg) * D2R, d = decDeg * D2R, p = latDeg * D2R;
  const sinAlt = Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(H);
  let alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * R2D;
  const az = Math.atan2(-Math.sin(H) * Math.cos(d), Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(H)) * R2D;
  if (alt > -1.5) alt += 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * D2R) / 60; // Bennett refraction
  return { az: wrap360(az), alt };
}

/** Inverse: Alt/Az → RA/Dec (degrees), for tapping the planetarium. */
export function raDec(az: number, alt: number, latDeg: number, lst: number) {
  const A_ = az * D2R, h = alt * D2R, p = latDeg * D2R;
  const sinDec = Math.sin(h) * Math.sin(p) + Math.cos(h) * Math.cos(p) * Math.cos(A_);
  const dec = Math.asin(sinDec);
  const H = Math.atan2(-Math.sin(A_) * Math.cos(h), Math.sin(h) * Math.cos(p) - Math.cos(h) * Math.sin(p) * Math.cos(A_));
  return { ra: wrap360(lst - H * R2D), dec: dec * R2D };
}

export type BodyPos = {
  id: BodyId; name: string; color: string;
  az: number; alt: number; ra: number; dec: number;
  mag: number; illum: number; distKm: number; constellation: string;
};

export function bodyPositions(date: Date, o: Observer): BodyPos[] {
  const obs = toObs(o);
  return BODIES.map((b) => {
    const eq = A.Equator(b.body, date, obs, true, true);
    const hor = A.Horizon(date, obs, eq.ra, eq.dec, 'normal');
    let mag = b.id === 'sun' ? -26.7 : 0, illum = 1;
    try {
      const il = A.Illumination(b.body, date);
      mag = il.mag; illum = il.phase_fraction;
    } catch { /* Sun */ }
    return {
      id: b.id, name: b.name, color: b.color,
      az: hor.azimuth, alt: hor.altitude, ra: eq.ra * 15, dec: eq.dec,
      mag, illum, distKm: eq.dist * 149597870.7, constellation: A.Constellation(eq.ra, eq.dec).name,
    };
  });
}

/** Altitude of a body only (cheaper call path, used for scans). */
function bodyAlt(body: A.Body, date: Date, obs: A.Observer) {
  const eq = A.Equator(body, date, obs, true, true);
  return A.Horizon(date, obs, eq.ra, eq.dec, 'normal').altitude;
}

// ------------------------------------------------------------------ night / moon
export type Night = {
  sunset: Date | null; sunrise: Date | null;
  civilDusk: Date | null; nauticalDusk: Date | null; astroDusk: Date | null;
  astroDawn: Date | null; nauticalDawn: Date | null; civilDawn: Date | null;
  moonrise: Date | null; moonset: Date | null;
  moonPhaseDeg: number; moonIllum: number; moonName: string;
  /** 0–10: how dark the night will be (Moon brightness and time above horizon during astronomical darkness) */
  darkScore: number;
};

export function moonPhaseName(deg: number) {
  const d = wrap360(deg);
  if (d < 12 || d >= 348) return 'New Moon';
  if (d < 80) return 'Waxing crescent';
  if (d < 100) return 'First quarter';
  if (d < 168) return 'Waxing gibbous';
  if (d < 192) return 'Full Moon';
  if (d < 260) return 'Waning gibbous';
  if (d < 280) return 'Last quarter';
  return 'Waning crescent';
}

const d8 = (t: A.AstroTime | null) => (t ? t.date : null);

/** The night that starts on the evening of `date` (local), computed from local noon. */
export function nightFor(date: Date, o: Observer): Night {
  const obs = toObs(o);
  const noon = new Date(date); noon.setHours(12, 0, 0, 0);
  const sunset = d8(A.SearchRiseSet(A.Body.Sun, obs, -1, noon, 1));
  const start = sunset ?? noon;
  const alt = (dir: number, deg: number, from: Date) => d8(A.SearchAltitude(A.Body.Sun, obs, dir, from, 1, deg));
  const civilDusk = alt(-1, -6, noon), nauticalDusk = alt(-1, -12, noon), astroDusk = alt(-1, -18, noon);
  const sunrise = d8(A.SearchRiseSet(A.Body.Sun, obs, +1, start, 1));
  const astroDawn = alt(+1, -18, start), nauticalDawn = alt(+1, -12, start), civilDawn = alt(+1, -6, start);
  const moonrise = d8(A.SearchRiseSet(A.Body.Moon, obs, +1, noon, 1));
  const moonset = d8(A.SearchRiseSet(A.Body.Moon, obs, -1, noon, 1));
  const mid = new Date(((sunset?.getTime() ?? noon.getTime() + 6 * 3600e3) + (sunrise?.getTime() ?? noon.getTime() + 18 * 3600e3)) / 2);
  const phase = A.MoonPhase(mid);
  const illum = A.Illumination(A.Body.Moon, mid).phase_fraction;

  // dark score: sample the astronomical night, penalise Moon above horizon weighted by illumination
  let dark = 0, n = 0;
  const a = astroDusk ?? nauticalDusk ?? sunset, b = astroDawn ?? nauticalDawn ?? sunrise;
  if (a && b && b > a) {
    for (let t = a.getTime(); t <= b.getTime(); t += 30 * 60e3) {
      const mAlt = bodyAlt(A.Body.Moon, new Date(t), obs);
      dark += mAlt > 0 ? 1 - illum * Math.min(1, 0.4 + mAlt / 60) : 1;
      n++;
    }
  }
  const darkScore = n ? Math.round((dark / n) * 10 * (astroDusk ? 1 : 0.6)) : 0;
  return { sunset, sunrise, civilDusk, nauticalDusk, astroDusk, astroDawn, nauticalDawn, civilDawn, moonrise, moonset, moonPhaseDeg: phase, moonIllum: illum, moonName: moonPhaseName(phase), darkScore };
}

// ------------------------------------------------------------------ planet visibility windows
export type Window = {
  start: Date; end: Date;
  peakT: Date; peakAlt: number; peakAz: number;
  mag: number;
  /** "evening" (after sunset), "morning" (before sunrise) or "all night" */
  when: 'evening' | 'morning' | 'all night' | 'night';
};

// ---- where a body is on the sky, cheaply. Its exact position is a long sum of terms, but it moves smoothly: worked out exactly a
// couple of times a day (hourly for the Moon, which is close enough for your own spot on Earth to matter) and read off a curve
// through three of those in between, it is right to a few thousandths of a degree.
type Eq = { ra: number; dec: number };
const tracks = new Map<string, Map<number, Eq>>();
function trackOf(body: A.Body, o: Observer): (t: number) => Eq {
  const key = `${body}|${o.lat}|${o.lon}|${o.altM}`, obs = toObs(o);
  if (!tracks.has(key)) { if (tracks.size > 24) tracks.clear(); tracks.set(key, new Map()); }
  const nodes = tracks.get(key)!;
  const step = body === A.Body.Moon ? 3600e3 : 12 * 3600e3;
  const node = (i: number) => {
    let e = nodes.get(i);
    if (!e) {
      if (nodes.size > 3000) nodes.clear();
      const q = A.Equator(body, new Date(i * step), obs, true, true);
      nodes.set(i, (e = { ra: q.ra, dec: q.dec }));
    }
    return e;
  };
  return (t) => {
    const i = Math.round(t / step), x = t / step - i, a = node(i - 1), b = node(i), c = node(i + 1);
    // right ascension runs 0..24 h: keep the three values on the same side of midnight
    const near = (v: number) => (v - b.ra > 12 ? v - 24 : v - b.ra < -12 ? v + 24 : v);
    const curve = (p: number, q: number, r: number) => q + (x * (r - p)) / 2 + (x * x * (p - 2 * q + r)) / 2;
    return { ra: (curve(near(a.ra), b.ra, near(c.ra)) + 24) % 24, dec: curve(a.dec, b.dec, c.dec) };
  };
}

const WINDOW_STEP = 10 * 60e3;
/** The Sun's height every 10 minutes from noon to noon: the same for every planet, so worked out once per night. */
const sunNights = new Map<string, number[]>();
function sunNight(o: Observer, noon: number): number[] {
  const key = `${o.lat}|${o.lon}|${o.altM}|${noon}`;
  let a = sunNights.get(key);
  if (!a) {
    if (sunNights.size > 120) sunNights.clear();
    const sun = trackOf(A.Body.Sun, o), obs = toObs(o);
    a = [];
    for (let t = noon; t <= noon + 24 * 3600e3; t += WINDOW_STEP) { const e = sun(t); a.push(A.Horizon(new Date(t), obs, e.ra, e.dec, 'normal').altitude); }
    sunNights.set(key, a);
  }
  return a;
}

const SUN_LIMIT: Record<string, number> = { mercury: -4, venus: -3, jupiter: -6, mars: -8, saturn: -8, moon: 2, uranus: -15, neptune: -18 };
const MIN_ALT = 8;

/** Visible windows for one body over the next `nights` nights (10-minute sampling). */
export function visibilityWindows(id: BodyId, o: Observer, from: Date, nights: number): Window[] {
  const meta = bodyMeta(id)!;
  const obs = toObs(o);
  const out: Window[] = [];
  const sunLimit = SUN_LIMIT[id] ?? -8;
  const at = trackOf(meta.body, o);
  for (let k = 0; k < nights; k++) {
    const noon = new Date(from); noon.setDate(noon.getDate() + k); noon.setHours(12, 0, 0, 0);
    const t0 = noon.getTime(), t1 = t0 + 24 * 3600e3;
    let cur: { s: number; e: number; pk: number; pa: number; paz: number } | null = null;
    const flush = () => {
      if (!cur || cur.e - cur.s < 15 * 60e3) { cur = null; return; }
      const il = A.Illumination(meta.body, new Date(cur.pk));
      const sunset = A.SearchRiseSet(A.Body.Sun, obs, -1, noon, 1)?.date.getTime() ?? t0 + 6 * 3600e3;
      const sunrise = A.SearchRiseSet(A.Body.Sun, obs, +1, new Date(sunset), 1)?.date.getTime() ?? t1;
      const nightLen = sunrise - sunset;
      const when: Window['when'] = cur.e - cur.s > nightLen * 0.75 ? 'all night' : cur.s - sunset < nightLen * 0.3 && cur.e < sunset + nightLen * 0.7 ? 'evening' : cur.e > sunrise - nightLen * 0.3 && cur.s > sunset + nightLen * 0.3 ? 'morning' : 'night';
      out.push({ start: new Date(cur.s), end: new Date(cur.e), peakT: new Date(cur.pk), peakAlt: cur.pa, peakAz: cur.paz, mag: il.mag, when });
      cur = null;
    };
    const sun = sunNight(o, t0);
    for (let t = t0, i = 0; t <= t1; t += WINDOW_STEP, i++) {
      if (sun[i] > sunLimit) { flush(); continue; }
      const eq = at(t);
      const hor = A.Horizon(new Date(t), obs, eq.ra, eq.dec, 'normal');
      if (hor.altitude >= MIN_ALT) {
        if (!cur) cur = { s: t, e: t, pk: t, pa: hor.altitude, paz: hor.azimuth };
        cur.e = t;
        if (hor.altitude > cur.pa) { cur.pa = hor.altitude; cur.pk = t; cur.paz = hor.azimuth; }
      } else flush();
    }
    flush();
  }
  return out;
}

/**
 * When a body isn't visible soon (too close to the Sun), find roughly when it returns:
 * the first day it is far enough from the Sun, then that night's window.
 */
export function nextReturn(id: BodyId, o: Observer, from: Date): { window: Window | null; reason: string } {
  const meta = bodyMeta(id)!;
  const minElong = id === 'mercury' ? 17 : id === 'venus' ? 12 : 22;
  for (let k = 0; k < 400; k += 3) {
    const d = new Date(from.getTime() + k * 86400e3);
    if (A.AngleFromSun(meta.body, d) >= minElong) {
      const w = visibilityWindows(id, o, d, 10)[0] ?? null;
      if (w) return { window: w, reason: k === 0 ? '' : `${meta.name} is too close to the Sun right now.` };
    }
  }
  return { window: null, reason: `${meta.name} stays too close to the Sun or too low from your latitude for the next year.` };
}

// ------------------------------------------------------------------ stars & constellations
export type StarVis = {
  status: 'never' | 'circumpolar' | 'tonight' | 'not tonight';
  transit: Date | null; transitAlt: number; transitAz: number;
  rise: Date | null; set: Date | null;
  bestMonth: string; bestDate: Date;
  visibleFrom: Date | null; visibleTo: Date | null;
};

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Best date: when the object crosses the meridian around local midnight (Sun opposite in RA). */
function bestDateFor(raDeg: number, year: number) {
  const marEquinox = A.Seasons(year).mar_equinox.date;
  const days = wrap360(raDeg - 180) / 0.9856;
  const d = new Date(marEquinox.getTime() + days * 86400e3);
  return d.getTime() < Date.now() - 30 * 86400e3 ? new Date(d.getTime() + 365.25 * 86400e3) : d;
}

export function fixedObjectVisibility(raDeg: number, decDeg: number, o: Observer, night: Night): StarVis {
  const maxAlt = 90 - Math.abs(o.lat - decDeg);
  const minAlt = -90 + Math.abs(o.lat + decDeg);
  const best = bestDateFor(raDeg, new Date().getFullYear());
  const base = { bestMonth: `${best.getDate() <= 10 ? 'early' : best.getDate() <= 20 ? 'mid' : 'late'} ${MONTHS[best.getMonth()]}`, bestDate: best };
  if (maxAlt < 0) return { ...base, status: 'never', transit: null, transitAlt: maxAlt, transitAz: 0, rise: null, set: null, visibleFrom: null, visibleTo: null };

  const a = night.astroDusk ?? night.nauticalDusk ?? night.sunset;
  const b = night.astroDawn ?? night.nauticalDawn ?? night.sunrise;
  // transit: LST == RA. Step by sidereal rate.
  const ref = a ?? new Date();
  const lst0 = lstDeg(ref, o.lon);
  const hoursToTransit = wrap360(raDeg - lst0) / 15 / 1.0027379;
  let transit = new Date(ref.getTime() + hoursToTransit * 3600e3);
  if (b && transit > b) transit = new Date(transit.getTime() - 23.9345 * 3600e3);
  const tz = altAz(raDeg, decDeg, o.lat, lstDeg(transit, o.lon));

  // dark-window visibility (alt >= 15°)
  let visFrom: Date | null = null, visTo: Date | null = null;
  if (a && b && b > a) {
    for (let t = a.getTime(); t <= b.getTime(); t += 10 * 60e3) {
      const p = altAz(raDeg, decDeg, o.lat, lstDeg(new Date(t), o.lon));
      if (p.alt >= 15) { visFrom ??= new Date(t); visTo = new Date(t); }
    }
  }
  // rise/set (horizon) around transit
  let rise: Date | null = null, set: Date | null = null;
  if (minAlt < 0) {
    const H0 = Math.acos(Math.max(-1, Math.min(1, -Math.tan(o.lat * D2R) * Math.tan(decDeg * D2R)))) * R2D; // deg
    const half = (H0 / 15 / 1.0027379) * 3600e3;
    rise = new Date(transit.getTime() - half); set = new Date(transit.getTime() + half);
  }
  return {
    ...base,
    status: minAlt > 0 ? 'circumpolar' : visFrom ? 'tonight' : 'not tonight',
    transit, transitAlt: tz.alt, transitAz: tz.az, rise, set, visibleFrom: visFrom, visibleTo: visTo,
  };
}

// ------------------------------------------------------------------ events calendar
export type AstroEvent = {
  id: string;
  kind: 'moon' | 'conjunction' | 'opposition' | 'elongation' | 'eclipse' | 'season' | 'meteor';
  title: string;
  date: Date;
  detail: string;
  bodies: string[];
  /** can the observer actually see it (when knowable) */
  visibleHere?: boolean;
};

const SHOWERS = [
  { name: 'Quadrantids', m: 0, d: 3, ra: 230, dec: 49, zhr: 110 },
  { name: 'Lyrids', m: 3, d: 22, ra: 271, dec: 34, zhr: 18 },
  { name: 'Eta Aquariids', m: 4, d: 6, ra: 338, dec: -1, zhr: 50 },
  { name: 'Perseids', m: 7, d: 12, ra: 48, dec: 58, zhr: 100 },
  { name: 'Draconids', m: 9, d: 8, ra: 262, dec: 54, zhr: 10 },
  { name: 'Orionids', m: 9, d: 21, ra: 95, dec: 16, zhr: 20 },
  { name: 'Leonids', m: 10, d: 17, ra: 152, dec: 22, zhr: 15 },
  { name: 'Geminids', m: 11, d: 14, ra: 112, dec: 33, zhr: 150 },
  { name: 'Ursids', m: 11, d: 22, ra: 217, dec: 76, zhr: 10 },
];

const QUARTERS = ['New Moon', 'First quarter', 'Full Moon', 'Last quarter'];

export function eventsCalendar(o: Observer, from: Date, days: number): AstroEvent[] {
  const obs = toObs(o);
  const end = new Date(from.getTime() + days * 86400e3);
  const ev: AstroEvent[] = [];
  const push = (e: AstroEvent) => { if (e.date >= from && e.date <= end) ev.push(e); };

  // moon phases
  let q = A.SearchMoonQuarter(from);
  while (q.time.date <= end) {
    push({ id: `moon-${q.time.date.getTime()}`, kind: 'moon', title: QUARTERS[q.quarter], date: q.time.date, bodies: ['moon'],
      detail: q.quarter === 0 ? 'Darkest skies of the month, best for faint stars and the Milky Way.' : q.quarter === 2 ? 'The Moon is up all night and washes out faint objects.' : q.quarter === 1 ? 'Half-lit Moon in the evening; great for viewing craters along the terminator.' : 'Half-lit Moon rising after midnight; evenings stay dark.' });
    q = A.NextMoonQuarter(q);
  }

  // oppositions (outer planets), greatest elongations (inner planets)
  for (const p of PLANETS) {
    if (['mars', 'jupiter', 'saturn', 'uranus', 'neptune'].includes(p.id)) {
      const t = A.SearchRelativeLongitude(p.body, 180, from).date;
      push({ id: `opp-${p.id}-${t.getTime()}`, kind: 'opposition', title: `${p.name} at opposition`, date: t, bodies: [p.id],
        detail: `${p.name} is opposite the Sun, so it is closest, brightest and visible all night.` });
    } else {
      let e = A.SearchMaxElongation(p.body, from);
      for (let i = 0; i < 4 && e.time.date <= end; i++) {
        push({ id: `elong-${p.id}-${e.time.date.getTime()}`, kind: 'elongation', title: `${p.name} at greatest ${e.visibility} elongation`, date: e.time.date, bodies: [p.id],
          detail: `${Math.round(e.elongation)}° from the Sun, the best ${e.visibility === 'evening' ? 'evening (after sunset, in the west)' : 'morning (before sunrise, in the east)'} view.` });
        e = A.SearchMaxElongation(p.body, new Date(e.time.date.getTime() + 10 * 86400e3));
      }
    }
  }

  // conjunctions: Moon–planet (< 5°) and planet–planet (< 3°), 6-hour sampling, local minima
  const naked = PLANETS.filter((p) => p.nakedEye);
  const pairs: [A.Body, A.Body, string, string, number][] = [];
  for (const p of naked) pairs.push([A.Body.Moon, p.body, 'moon', p.id, 5]);
  for (let i = 0; i < naked.length; i++) for (let j = i + 1; j < naked.length; j++) pairs.push([naked[i].body, naked[j].body, naked[i].id, naked[j].id, 3]);
  const STEP = 6 * 3600e3;
  // each body's direction once per step, shared by all the pairs it is in
  const dirs = new Map<A.Body, A.Vector[]>();
  for (const b of [A.Body.Moon, ...naked.map((p) => p.body)]) {
    const v: A.Vector[] = [];
    for (let t = from.getTime(); t <= end.getTime(); t += STEP) v.push(A.GeoVector(b, new Date(t), true));
    dirs.set(b, v);
  }
  for (const [b1, b2, id1, id2, lim] of pairs) {
    let prev2 = Infinity, prev = Infinity, prevT = 0;
    const v1 = dirs.get(b1)!, v2 = dirs.get(b2)!;
    for (let t = from.getTime(), i = 0; i < v1.length; t += STEP, i++) {
      const sep = A.AngleBetween(v1[i], v2[i]);
      if (prev < prev2 && prev <= sep && prev < lim) {
        const n1 = bodyMeta(id1)!.name, n2 = bodyMeta(id2)!.name;
        const elong = A.AngleFromSun(b2, new Date(prevT));
        push({ id: `conj-${id1}-${id2}-${prevT}`, kind: 'conjunction', title: `${n1} meets ${n2}`, date: new Date(prevT), bodies: [id1, id2],
          detail: `${prev.toFixed(1)}° apart${elong < 15 ? ', but very close to the Sun (hard to see)' : ''}. ${prev < 1 ? 'Both fit in one binocular view.' : 'A pretty pairing to the naked eye.'}`,
          visibleHere: elong >= 15 });
      }
      prev2 = prev; prev = sep; prevT = t;
    }
  }

  // eclipses
  try {
    const le = A.SearchLunarEclipse(from);
    const mAlt = bodyAlt(A.Body.Moon, le.peak.date, obs);
    push({ id: `le-${le.peak.date.getTime()}`, kind: 'eclipse', title: `${cap(le.kind)} lunar eclipse`, date: le.peak.date, bodies: ['moon'],
      detail: mAlt > 0 ? `Visible from your location. The Moon is ${Math.round(mAlt)}° up at mid-eclipse.` : 'The Moon is below your horizon at mid-eclipse, so it is not visible from here.', visibleHere: mAlt > 0 });
  } catch { /* none */ }
  try {
    const se = A.SearchLocalSolarEclipse(from, obs);
    push({ id: `se-${se.peak.time.date.getTime()}`, kind: 'eclipse', title: `${cap(se.kind)} solar eclipse (from here)`, date: se.peak.time.date, bodies: ['sun', 'moon'],
      detail: `Up to ${Math.round(se.obscuration * 100)}% of the Sun covered. Use certified eclipse glasses only.`, visibleHere: true });
  } catch { /* none in range */ }

  // seasons
  for (const y of [from.getFullYear(), from.getFullYear() + 1]) {
    const s = A.Seasons(y);
    const north = o.lat >= 0;
    ([
      [s.mar_equinox, north ? 'Spring equinox' : 'Autumn equinox'],
      [s.jun_solstice, north ? 'Summer solstice' : 'Winter solstice'],
      [s.sep_equinox, north ? 'Autumn equinox' : 'Spring equinox'],
      [s.dec_solstice, north ? 'Winter solstice' : 'Summer solstice'],
    ] as const).forEach(([t, name]) => push({ id: `season-${t.date.getTime()}`, kind: 'season', title: name, date: t.date, bodies: ['sun'], detail: name.includes('olstice') ? (name.startsWith('Summer') ? 'Longest day of the year.' : 'Longest night of the year, with the most dark-sky time.') : 'Day and night are about equal.' }));
  }

  // meteor showers
  for (const y of [from.getFullYear(), from.getFullYear() + 1]) {
    for (const s of SHOWERS) {
      const peak = new Date(y, s.m, s.d, 2, 0, 0);
      const illum = A.Illumination(A.Body.Moon, peak).phase_fraction;
      const maxAlt = 90 - Math.abs(o.lat - s.dec);
      const verdict = maxAlt < 10 ? 'Radiant stays too low from your latitude.' : illum > 0.6 ? `A bright Moon (${Math.round(illum * 100)}% lit) will hide fainter meteors.` : illum > 0.3 ? `Moon ${Math.round(illum * 100)}% lit, decent conditions after moonset.` : `Dark skies (Moon ${Math.round(illum * 100)}% lit), an excellent year for it.`;
      push({ id: `met-${s.name}-${y}`, kind: 'meteor', title: `${s.name} meteor shower`, date: peak, bodies: [],
        detail: `Up to ~${s.zhr} meteors/hour under ideal skies. ${verdict} Best after midnight.`, visibleHere: maxAlt >= 10 && illum <= 0.6 });
    }
  }

  return ev.sort((a, b) => a.date.getTime() - b.date.getTime());
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Magnitude in words. */
export function brightnessWord(mag: number) {
  if (mag < -3) return 'dazzling';
  if (mag < -1) return 'very bright';
  if (mag < 1) return 'bright';
  if (mag < 3) return 'easy';
  if (mag < 5) return 'faint';
  if (mag < 6.5) return 'barely visible';
  return 'needs binoculars';
}

/** Rough B–V → RGB star colour. */
export function starColor(bv: number) {
  if (bv < -0.1) return '#AFC6FF';
  if (bv < 0.15) return '#D4E0FF';
  if (bv < 0.45) return '#F4F2FF';
  if (bv < 0.75) return '#FFF3DA';
  if (bv < 1.1) return '#FFDDB0';
  if (bv < 1.5) return '#FFC48A';
  return '#FFAD7A';
}

// ------------------------------------------------------------------ series for charts
export type AltSample = { t: number; alt: number };

export function altitudeSeriesBody(id: BodyId, o: Observer, from: Date, to: Date, stepMin = 15): AltSample[] {
  const meta = bodyMeta(id)!;
  const obs = toObs(o);
  const out: AltSample[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += stepMin * 60e3) out.push({ t, alt: bodyAlt(meta.body, new Date(t), obs) });
  return out;
}

export function altitudeSeriesFixed(ra: number, dec: number, o: Observer, from: Date, to: Date, stepMin = 15): AltSample[] {
  const out: AltSample[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += stepMin * 60e3) out.push({ t, alt: altAz(ra, dec, o.lat, lstDeg(new Date(t), o.lon)).alt });
  return out;
}

/** Next rise / transit / set of a solar-system body after `from`. */
export function riseTransitSet(id: BodyId, o: Observer, from: Date) {
  const meta = bodyMeta(id)!;
  const obs = toObs(o);
  const rise = A.SearchRiseSet(meta.body, obs, +1, from, 2)?.date ?? null;
  const set = A.SearchRiseSet(meta.body, obs, -1, from, 2)?.date ?? null;
  let transit: Date | null = null, transitAlt = 0;
  try { const h = A.SearchHourAngle(meta.body, obs, 0, from); transit = h.time.date; transitAlt = h.hor.altitude; } catch { /* polar edge cases */ }
  return { rise, set, transit, transitAlt };
}

export const constellationById = (id: string) => CONSTELLATIONS.find((k) => k.id === id);
export const starByHip = (hip: number) => STARS.find((s) => s.hip === hip);
export const starsIn = (conId: string) => STARS.filter((s) => s.con === conId && s.name).sort((a, b) => a.mag - b.mag);
