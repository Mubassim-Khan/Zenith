/**
 * Tonight's one thing: of everything up tonight, the one worth stepping outside for, and the rest in a line. The Tonight screen,
 * the dusk notification and the widget all ask this file, so they name the same thing. Pure.
 */
import { altitudeSeriesBody, bodyMeta, bodyPositions, BODIES, constellationById, eventsCalendar, nightFor, pointAltAz, visibilityWindows, type AstroEvent, type BodyId, type Night, type Window } from './astro';
import { fmtClock } from './format';
import { cardinal8, type Observer } from './geo';
import type { Pass } from './orbit';
import { bestSpell, cloudBetween, hoursBetween, outlookAt, stormBetween, stormRisk, type Outlook, type Weather } from './weather';

/** As much of a visible pass as this needs; small enough to keep on disk for the background refresh. */
export type PassLite = { id: string; norad: number; name: string; t: number; end: number; az: number; el: number };
export type Pick = {
  key: string; kind: 'pass' | 'body' | 'event' | 'launch' | 'transit';
  /** where a tap leads: the id of the pass, body, event, launch or crossing */
  id: string; name: string;
  /** when to look; null = any time tonight */
  t: number | null; end: number; az: number | null; alt: number | null;
  /** how special it is, whatever the weather */
  base: number;
  score: number; sky: Outlook | null; why: string; norad?: number;
};
/** something worth going out for that this file does not work out itself (see happenings.ts) */
export type Extra = Omit<Pick, 'score' | 'sky'>;
export type Plan = {
  from: number; to: number;
  main: Pick | null; also: Pick[];
  /** visible passes not named above */
  passes: number;
  /** why there is no main */
  reason: 'storm' | 'cloud' | 'quiet' | null;
};

export const ISS = 25544, TIANGONG = 48274, HUBBLE = 20580;
export const LONG_RANGE = [ISS, TIANGONG, HUBBLE];
/** what people call it, rather than its catalogue name */
export const commonName = (norad: number, name: string) => (norad === ISS ? 'ISS' : norad === TIANGONG ? 'Tiangong' : norad === HUBBLE ? 'Hubble' : name);

const WORDS: Record<string, string> = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' };
export const compassWord = (az: number) => WORDS[cardinal8(az)];

export const toLite = (p: Pass): PassLite => ({ id: p.id, norad: p.norad, name: p.name, t: p.visFrom ?? p.riseT, end: p.visTo ?? p.setT, az: Math.round(p.riseAz), el: Math.round(p.peakEl) });
export const worthSeeing = (p: Pass) => p.visibility === 'visible' && p.peakEl >= 25;

/** Craft docked to a station fly with it: one light in the sky, so one pass in the list. */
function undock(list: PassLite[]): PassLite[] {
  const stations = list.filter((p) => LONG_RANGE.includes(p.norad));
  return list.filter((p) => LONG_RANGE.includes(p.norad) || !stations.some((s) => Math.abs(s.t - p.t) < 90e3 && Math.abs(s.el - p.el) <= 3));
}

/** Most people go out in the evening: a planet at 3 am is no reason to. */
function convenience(t: number) {
  const d = new Date(t), h = d.getHours() + d.getMinutes() / 60;
  return h >= 15 && h < 23 ? 1 : h >= 23 ? 0.85 : h < 4.5 && h >= 1 ? 0.45 : 0.5;
}
function weatherFactor(w: Weather | null, t: number) {
  if (hoursBetween(w, t - 3600e3, t + 3600e3).some((h) => stormRisk(h) === 'likely')) return 0;
  const o = outlookAt(w, t);
  return !o || o.level === 'clear' ? 1 : o.level === 'patchy' ? 0.6 : 0.12;
}
/** below this, nothing is worth a "go outside" */
const ENOUGH = 14;

const PLANET: Partial<Record<BodyId, number>> = { venus: 46, jupiter: 44, saturn: 40, mars: 36, mercury: 42 };
/** figures bright and plain enough to find from a city, and how to know them */
const FIGURES: Record<string, string> = {
  Ori: 'Three stars in a short straight row are the belt.', UMa: 'Seven bright stars in the shape of a ladle.', Cas: 'Five stars in a crooked W.', Leo: 'A backwards question mark, with a bright star at its foot.',
  Sco: 'A long hook of stars around a red one, Antares.', Cyg: 'A big cross, flying along the Milky Way.', Lyr: 'Look for Vega, one of the brightest stars of all.', Tau: 'Orange Aldebaran, and the little cluster of the Pleiades close by.',
  Gem: 'Two bright stars side by side, Castor and Pollux.', Peg: 'A huge, almost empty square of four stars.', Cru: 'A small, bright cross.', Cen: 'Two brilliant stars pointing at the Southern Cross.', CMa: 'Sirius, the brightest star in the night sky.', Boo: 'Orange Arcturus. Follow the curve of the ladle’s handle.', Sgr: 'A teapot, with the Milky Way for steam.',
};
/** these lean on fainter stars, which a city hides */
const NOT_IN_CITY = ['Tau', 'Peg', 'Sgr'];
const NAKED = BODIES.filter((b) => b.nakedEye && b.id !== 'sun').map((b) => b.id);

/** the first one that will do, starting at `n` and going round */
function firstFrom(list: string[], n: number, ok: (x: string) => boolean): string | undefined {
  for (let k = 0; k < list.length; k++) { const x = list[(n + k) % list.length]; if (ok(x)) return x; }
}

export function planNight(night: Night, i: {
  observer: Observer; windows: Partial<Record<BodyId, Window[]>>; events: AstroEvent[]; passes: PassLite[]; weather: Weather | null; now: number; bortle?: number | null; extra?: Extra[];
}): Plan | null {
  if (!night.sunset || !night.sunrise) return null;
  const { weather: w, observer: o } = i;
  const from = Math.max(night.sunset.getTime(), i.now), to = night.sunrise.getTime();
  if (to <= i.now) return null;
  const all: Pick[] = [];
  const add = (p: Omit<Pick, 'score' | 'sky'>, at: number) => all.push({ ...p, score: p.base * convenience(at) * weatherFactor(w, at), sky: outlookAt(w, at) });

  // ---- the Moon and planets, each at its best moment that people are awake for
  const spots = new Map<string, { t: number; alt: number; end: number }>();
  for (const id of NAKED) {
    const win = i.windows[id]?.find((x) => x.end.getTime() > from && x.start.getTime() < to);
    if (!win) continue;
    const a = Math.ceil(Math.max(win.start.getTime(), from) / 600e3) * 600e3, b = win.end.getTime();
    let best: { t: number; alt: number; v: number } | null = null;
    for (const s of altitudeSeriesBody(id, o, new Date(a), new Date(Math.max(a, b)), 30)) {
      const v = convenience(s.t) * weatherFactor(w, s.t) * Math.min(1, Math.max(0, s.alt) / 30);
      if (!best || v > best.v + 1e-6) best = { t: s.t, alt: s.alt, v };
    }
    if (best) spots.set(id, { t: best.t, alt: best.alt, end: b });
  }
  // the same planets are up for months: take turns, so the pick is not Jupiter every night until spring
  const day = Math.floor((night.sunset.getTime() - new Date(night.sunset).getTimezoneOffset() * 60e3) / 86400e3);
  // the turn goes round a fixed order and skips what is not up before midnight, so it does not change as the evening goes on
  const midnight = new Date(night.sunset).setHours(24, 0, 0, 0);
  const turn = firstFrom(['venus', 'jupiter', 'figure', 'saturn', 'mars', 'mercury', 'figure'], day, (id) => id === 'figure' || !!i.windows[id as BodyId]?.some((x) => x.start.getTime() < midnight && x.end.getTime() > from));
  const azOf = (id: string, t: number) => bodyPositions(new Date(t), o).find((b) => b.id === id)!.az;
  for (const [id, s] of spots) {
    const meta = bodyMeta(id)!;
    const special = i.events.find((e) => (e.kind === 'opposition' || e.kind === 'elongation') && e.bodies[0] === id && Math.abs(e.date.getTime() - s.t) < 36 * 3600e3);
    const lit = night.moonIllum;
    const base = id === 'moon' ? (lit > 0.97 ? 34 : lit < 0.12 ? 38 : 26) : PLANET[id as BodyId]! + (turn === id ? 14 : 0) + (special ? 25 : 0);
    add({ key: id, kind: 'body', id, name: id === 'moon' ? 'The Moon' : meta.name, t: s.t, end: s.end, az: azOf(id, s.t), alt: Math.round(s.alt), base,
      why: special ? special.detail : id === 'moon' ? `${night.moonName}, ${Math.round(lit * 100)}% lit.` : meta.blurb }, s.t);
  }

  // ---- a constellation to learn, when its turn comes
  const dark = night.nauticalDusk?.getTime(), first = (dark ?? from) + 1800e3, look = Math.ceil(Math.max(from, first) / 600e3) * 600e3;
  if (dark && look < to) {
    const up = (id: string, t: number) => { const k = constellationById(id)!; return { k, ...pointAltAz(k.ra / 15, k.dec, new Date(t), o) }; };
    // chosen by where things stand when it gets dark, whatever the time is now
    const ids = Object.keys(FIGURES).filter((x) => ((i.bortle ?? 0) < 8 || !NOT_IN_CITY.includes(x)) && up(x, first).alt >= 25);
    const f = ids.length ? up(ids[day % ids.length], look) : null;
    if (f && f.alt >= 15) add({ key: `con-${f.k.id}`, kind: 'body', id: `con-${f.k.id}`, name: f.k.name, t: look, end: Math.min(to, look + 3 * 3600e3), az: f.az, alt: Math.round(f.alt), base: 30 + (turn === 'figure' ? 22 : 0), why: FIGURES[f.k.id] }, look);
  }

  // ---- passes
  const passes = undock(i.passes.filter((p) => p.end > from && p.t < to));
  for (const p of passes) {
    const base = p.norad === ISS ? 62 + p.el / 4.5 : p.norad === TIANGONG ? 54 + p.el / 6 : p.norad === HUBBLE ? 40 + p.el / 9 : 18 + p.el / 9;
    add({ key: p.id, kind: 'pass', id: p.id, norad: p.norad, name: commonName(p.norad, p.name), t: Math.max(p.t, i.now), end: p.end, az: p.az, alt: p.el, base,
      why: 'A steady light gliding across, with no blinking.' }, p.t);
  }

  // ---- things that only happen now and then. Solar eclipses are not for the night, nor for bare eyes: the calendar has them.
  for (const e of i.events) {
    const t = e.date.getTime();
    if (e.visibleHere === false) continue;
    if (e.kind === 'eclipse' && e.bodies[0] === 'moon' && t > from && t < to) {
      add({ key: e.id, kind: 'event', id: e.id, name: e.title, t, end: t + 3600e3, az: azOf('moon', t), alt: null, base: /penumbral/i.test(e.title) ? 45 : 130, why: e.detail }, t);
    } else if (e.kind === 'meteor' && t > night.sunset.getTime() && t < to) {
      const zhr = Number(/~(\d+)/.exec(e.detail)?.[1] ?? 0), at = Math.max(from, new Date(night.sunset).setHours(22, 30, 0, 0));
      if (at < to) add({ key: e.id, kind: 'event', id: e.id, name: e.title.replace(/ meteor shower$/, ''), t: null, end: to, az: null, alt: null, base: zhr >= 50 ? 95 : 38, why: 'Lie back and look up, away from lights. It gets better after midnight.' }, at);
    } else if (e.kind === 'conjunction' && t > from - 12 * 3600e3 && t < to + 6 * 3600e3) {
      const s = spots.get(e.bodies[1]), both = e.bodies[0] === 'moon' ? s : s && spots.get(e.bodies[0]) && s;
      if (both) add({ key: e.id, kind: 'event', id: e.id, name: e.title, t: both.t, end: both.end, az: azOf(e.bodies[1], both.t), alt: Math.round(both.alt), base: 72, why: e.detail }, both.t);
    }
  }

  for (const x of i.extra ?? []) if (x.t != null && x.end > from && x.t < to) add(x, x.t);

  all.sort((x, y) => y.score - x.score);
  const main = all[0]?.score >= ENOUGH ? all[0] : null;
  const good = all.filter((p) => p !== main && p.score >= ENOUGH);
  // a meeting of two planets already names them both
  const inMain = main?.kind === 'event' ? i.events.find((e) => e.id === main.id)?.bodies ?? [] : [];
  const also: Pick[] = [];
  for (const p of good) {
    if (inMain.includes(p.id) || also.some((x) => x.name === p.name) || p.name === main?.name) continue;
    if (p.kind === 'pass' && !LONG_RANGE.includes(p.norad!)) continue;
    also.push(p);
    if (also.length === 3) break;
  }
  const named = [main, ...also].filter((p) => p?.kind === 'pass').length;
  const count = good.filter((p) => p.kind === 'pass').length + (main?.kind === 'pass' ? 1 : 0);
  return {
    from, to, main, also, passes: Math.max(0, count - named),
    reason: main ? null : stormBetween(w, from, to)?.risk === 'likely' ? 'storm' : (cloudBetween(w, from, to) ?? 0) >= 45 ? 'cloud' : 'quiet',
  };
}

export type Day = { night: Night; plan: Plan };
/** The coming nights, worked out from nothing but a place, a forecast and the saved passes (the app may be closed). */
export function planDays(o: Observer, weather: Weather | null, passes: PassLite[], now: number, count: number, bortle: number | null = null, extra: Extra[] = []): Day[] {
  const first = new Date(now - (new Date(now).getHours() < 6 ? 86400e3 : 0));
  const windows: Partial<Record<BodyId, Window[]>> = {};
  for (const id of NAKED) windows[id] = visibilityWindows(id, o, first, count);
  const events = eventsCalendar(o, new Date(now - 86400e3), count + 2);
  const out: Day[] = [];
  for (let k = 0; k < count; k++) {
    const d = new Date(first); d.setDate(d.getDate() + k);
    const night = nightFor(d, o), plan = planNight(night, { observer: o, windows, events, passes, weather, now, bortle, extra });
    if (plan) out.push({ night, plan });
  }
  return out;
}

/** The first later night that the forecast says is good. */
export const nextGood = (days: Day[], after: number): Pick | null => days.find((d) => d.plan.from > after && d.plan.main?.sky)?.plan.main ?? null;

/** A night nobody could have used: solid cloud or storms, from a forecast that covers it. null = cannot say. */
export function lostToWeather(n: Night, w: Weather | null): boolean | null {
  const a = (n.nauticalDusk ?? n.sunset)?.getTime(), b = (n.nauticalDawn ?? n.sunrise)?.getTime();
  if (!a || !b) return null;
  if (hoursBetween(w, a, b).length * 3600e3 < (b - a) * 0.7) return null;
  const spell = bestSpell(w, a, b);
  if (spell && spell.to - spell.from >= 3600e3) return false;
  return stormBetween(w, a, b)?.risk === 'likely' || cloudBetween(w, a, b)! >= 75;
}

// ------------------------------------------------------------------ words
export const shortClock = (t: number, hour12: boolean) => { const s = fmtClock(t, hour12); return hour12 ? s.replace(/^0/, '') : s; };

/** "ISS at 7:42 pm" */
export function pickName(p: Pick, hour12: boolean) {
  if (p.t == null) return `${p.name} peak tonight`;
  return `${p.name} ${p.kind === 'body' ? 'around' : 'at'} ${shortClock(p.t, hour12)}`;
}
/** "ISS at 7:42 pm, look west" */
export const pickTitle = (p: Pick, hour12: boolean) => pickName(p, hour12) + (p.az != null ? `, look ${compassWord(p.az)}` : '');

export function alsoLine(plan: Plan): string {
  const n = plan.passes, more = n > 9 ? 'plenty of satellites' : n ? `${n} ${plan.main?.kind === 'pass' || plan.also.some((p) => p.kind === 'pass') ? 'more ' : ''}satellite pass${n > 1 ? 'es' : ''}` : null;
  const l = [...plan.also.map((p) => p.name.replace(/^The Moon$/, 'the Moon')), more].filter(Boolean);
  return l.length ? `You can also see ${l.join(', ')}.` : '';
}

/** "Next good chance: Tuesday, ISS at 6:50 pm" */
export function nextLine(p: Pick | null, hour12: boolean, now: number): string {
  if (!p) return '';
  const at = p.t ?? p.end, days = Math.round((new Date(at).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / 86400e3);
  return `The next good chance is ${days === 0 ? 'later tonight' : days === 1 ? 'tomorrow' : new Date(at).toLocaleDateString([], { weekday: 'long' })}, ${pickName(p, hour12).replace(/ tonight$/, '')}.`;
}

export const NO_PICK = { storm: 'Storms tonight, stay in', cloud: 'Cloudy tonight', quiet: 'A quiet sky tonight' } as const;

/** The dusk notification for one night. */
export function briefing(d: Day, o: { hour12: boolean; full: boolean; next: Pick | null; aboard?: number | null; now: number }): { title: string; body: string } {
  const { plan, night } = d, m = plan.main;
  const storm = plan.reason === 'storm' ? 'Stay indoors if you hear thunder.' : '';
  if (!m) return { title: NO_PICK[plan.reason ?? 'quiet'], body: [storm, nextLine(o.next, o.hour12, o.now) || (plan.reason === 'quiet' ? 'Nothing stands out, so it is a good night for just looking up.' : 'Nothing to miss out there.')].filter(Boolean).join(' ') };
  const people = m.norad === ISS && o.aboard ? `${o.aboard} people are aboard. ` : '';
  const how = m.kind === 'pass' ? `Climbs to ${m.alt}°. ` : m.alt != null && m.kind === 'body' ? `${m.alt}° up. ` : '';
  const sky = m.sky ? (m.sky.level === 'clear' ? 'Clear sky forecast. ' : 'Some cloud, so be patient. ') : '';
  if (!o.full) {
    const big = plan.also.find((p) => p.base >= 70);
    return { title: pickTitle(m, o.hour12), body: `${big ? `A big night, with ${pickName(big, o.hour12)} too. ` : ''}${how}${people}${sky}${alsoLine(plan)}`.trim() };
  }
  const list = [...plan.also].sort((a, b) => (a.t ?? a.end) - (b.t ?? b.end)).map((p) => pickTitle(p, o.hour12));
  const moon = `${night.moonName}, ${Math.round(night.moonIllum * 100)}% lit.${night.astroDusk ? ` Fully dark at ${shortClock(night.astroDusk.getTime(), o.hour12)}.` : ''}`;
  return { title: pickTitle(m, o.hour12), body: [`${how}${people}${sky}`.trim(), ...list, plan.passes ? `${plan.passes} more satellite pass${plan.passes > 1 ? 'es' : ''}` : '', moon].filter(Boolean).join('\n') };
}
