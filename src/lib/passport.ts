/** The sky passport and the monthly look back: both are only ways of reading the sky log. Pure. */
import { BODIES, CONSTELLATIONS } from './astro';
import { HUBBLE, ISS, TIANGONG } from './pick';
import { nightKey, streak, type Sighting } from './skylog';

export type Stamp = { id: string; name: string; hint: string; /** page to open */ to: string | null };
export type Page = { id: 'worlds' | 'craft' | 'nights' | 'constellations'; title: string; stamps: Stamp[] };

const WORLDS: Stamp[] = BODIES.filter((b) => b.id !== 'sun').map((b) => ({ id: `body-${b.id}`, name: b.name, hint: b.nakedEye ? 'Eyes' : 'Binoculars', to: `/body/${b.id}` }));
const CRAFT: Stamp[] = [
  { id: `sat-${ISS}`, name: 'ISS', hint: 'Space station', to: `/object/sat-${ISS}` },
  { id: `sat-${TIANGONG}`, name: 'Tiangong', hint: 'Space station', to: `/object/sat-${TIANGONG}` },
  { id: `sat-${HUBBLE}`, name: 'Hubble', hint: 'Telescope', to: `/object/sat-${HUBBLE}` },
  { id: 'sat-any', name: 'Satellite', hint: 'Any other', to: null },
];
const REACH: Record<string, number> = { [`sat-${ISS}`]: 65, [`sat-${TIANGONG}`]: 55, [`sat-${HUBBLE}`]: 43 };
const NIGHTS: Stamp[] = [
  { id: 'meteor', name: 'Meteor shower', hint: 'On its peak night', to: null },
  { id: 'conjunction', name: 'Conjunction', hint: 'Two worlds close together', to: null },
  { id: 'eclipse', name: 'Eclipse', hint: 'Moon or Sun', to: null },
  { id: 'transit', name: 'ISS on the Moon', hint: 'A one-second crossing', to: null },
  { id: 'launch', name: 'Rocket launch', hint: 'Seen going up', to: null },
];

/** Which stamp a log entry earns. The same constellation or planet on another night is a new entry but the same stamp. */
export function stampOf(s: Sighting): string | null {
  const id = s.id.split('@')[0];
  if (/^(body|con)-/.test(id)) return id;
  if (id.startsWith('event-')) return id.startsWith('event-met-') ? 'meteor' : id.startsWith('event-conj-') ? 'conjunction' : /^event-[ls]e-/.test(id) ? 'eclipse' : id.startsWith('event-transit-') ? 'transit' : id.startsWith('event-launch-') ? 'launch' : null;
  const norad = /^(?:sat-)?(\d+)(?:-|$)/.exec(id);
  if (!norad) return null; // aircraft and stars are in the log, but are not collected
  const n = Number(norad[1]);
  return n === ISS || /\bISS\b/.test(s.name) ? `sat-${ISS}` : n === TIANGONG || /\bCSS\b|TIANGONG/i.test(s.name) ? `sat-${TIANGONG}` : n === HUBBLE ? `sat-${HUBBLE}` : 'sat-any';
}

/** The pages for a latitude: constellations that never climb 15 degrees there are left out, so the book can be finished. */
export function passportPages(lat: number | null): Page[] {
  // Serpens is drawn in two halves but is one constellation; spacecraft are only ever seen a little beyond the tilt of their orbit
  const cons = CONSTELLATIONS.filter((k, i) => CONSTELLATIONS.findIndex((x) => x.id === k.id) === i).filter((k) => lat == null || 90 - Math.abs(lat - k.dec) >= 15).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return [
    { id: 'worlds', title: 'Moon and planets', stamps: WORLDS },
    { id: 'craft', title: 'Spacecraft', stamps: CRAFT.filter((s) => lat == null || Math.abs(lat) <= (REACH[s.id] ?? 90)) },
    { id: 'nights', title: 'Special nights', stamps: NIGHTS },
    { id: 'constellations', title: 'Constellations', stamps: cons.map((k) => ({ id: `con-${k.id}`, name: k.name, hint: '', to: `/body/con-${k.id}` })) },
  ];
}

/** stamp -> when it was first earned */
export function earned(log: Sighting[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of log) { const k = stampOf(s); if (k && s.t < (out.get(k) ?? Infinity)) out.set(k, s.t); }
  return out;
}
export const progress = (pages: Page[], got: Map<string, number>) => {
  const all = pages.flatMap((p) => p.stamps);
  return { got: all.filter((s) => got.has(s.id)).length, of: all.length };
};

// ------------------------------------------------------------------ a month
export type Recap = { month: string; nights: number; sightings: number; fresh: string[]; best: Sighting | null; run: number; lost: number; top: { name: string; n: number } | null };
export const monthOf = (t: number) => nightKey(t).slice(0, 7);
export function shiftMonth(m: string, by: number) { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k - 1 + by, 1)).toISOString().slice(0, 7); }

/** how much a sighting is worth remembering */
const RANK: Record<string, number> = { transit: 11, eclipse: 10, launch: 9, meteor: 9, conjunction: 8, [`sat-${ISS}`]: 6, [`sat-${TIANGONG}`]: 6, [`sat-${HUBBLE}`]: 7, 'body-neptune': 9, 'body-uranus': 8, 'body-mercury': 7, 'body-saturn': 5, 'body-jupiter': 4, 'body-venus': 4, 'body-mars': 4 };

/** The stamp's proper name: the log keeps catalogue names such as "ISS (ZARYA)". */
export const stampName = (id: string): string | null => [...WORLDS, ...CRAFT, ...NIGHTS].find((s) => s.id === id)?.name ?? CONSTELLATIONS.find((k) => `con-${k.id}` === id)?.name ?? null;

export function recap(log: Sighting[], month: string, lost: ReadonlySet<string>): Recap {
  const mine = log.filter((s) => monthOf(s.t) === month), first = earned(log);
  const fresh = [...first].filter(([, t]) => monthOf(t) === month).sort((a, b) => a[1] - b[1]).map(([id]) => stampName(id)).filter((x): x is string => !!x);
  const score = (s: Sighting) => { const k = stampOf(s); return (RANK[k ?? ''] ?? (k?.startsWith('con-') ? 3 : 1)) + (k && first.get(k) === s.t ? 4 : 0) + Math.max(0, ...(s.path ?? []).map((p) => p[1])) / 90; };
  const counts = new Map<string, number>();
  for (const s of mine) { const k = stampOf(s), n = (k && k !== 'sat-any' && stampName(k)) || s.name; counts.set(n, (counts.get(n) ?? 0) + 1); }
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return {
    month, nights: new Set(mine.map((s) => nightKey(s.t))).size, sightings: mine.length, fresh,
    best: mine.length ? mine.reduce((a, b) => (score(b) > score(a) ? b : a)) : null,
    run: mine.reduce((m, s) => Math.max(m, streak(mine.filter((x) => x.t <= s.t), s.t, lost)), 0),
    lost: [...lost].filter((k) => k.startsWith(month)).length,
    top: top && top[1] > 1 ? { name: top[0], n: top[1] } : null,
  };
}
