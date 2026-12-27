/**
 * The sky log: things you actually went outside and saw. It is the reason to come back: a streak of nights, a count that grows.
 * Pure helpers (unit-testable); the entries themselves live in store/log.
 */
export type Sighting = { id: string; name: string; t: number; /** where it was in the sky, [azimuth, height] in degrees: a satellite's path, or one point */ path?: [number, number][] };

/** The evening a moment belongs to, as 2026-12-26: 11 pm and 1 am are the same night, so the day turns over at 6 am. */
export function nightKey(t: number): string {
  const d = new Date(t);
  if (d.getHours() < 6) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** the night `n` nights before this key (by the calendar, so a clock change cannot skip one) */
export function nightBefore(key: string, n = 1): string {
  const [y, m, d] = key.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d - n));
  return x.toISOString().slice(0, 10);
}

export const hasSeen = (log: Sighting[], id: string) => log.some((s) => s.id === id);

const NONE: ReadonlySet<string> = new Set();
/**
 * Nights in a row with at least one sighting, counting back from tonight. Tonight does not end it before you have had a chance to
 * go out, and neither does a night lost to cloud or storms: those are passed over, neither counted nor held against you.
 */
export function streak(log: Sighting[], now: number, lost: ReadonlySet<string> = NONE): number {
  const nights = new Set(log.map((s) => nightKey(s.t)));
  let n = 0;
  for (let key = nightKey(now), first = true; ; key = nightBefore(key), first = false) {
    if (nights.has(key)) n++;
    else if (!first && !lost.has(key)) return n;
  }
}

export type NightMark = 'seen' | 'lost' | 'none';
/** The last 7 nights, oldest first. */
export function lastWeek(log: Sighting[], now: number, lost: ReadonlySet<string> = NONE): NightMark[] {
  const nights = new Set(log.map((s) => nightKey(s.t))), today = nightKey(now);
  return Array.from({ length: 7 }, (_, i) => { const k = nightBefore(today, 6 - i); return nights.has(k) ? 'seen' : lost.has(k) ? 'lost' : 'none'; });
}

export const uniqueSeen = (log: Sighting[]) => new Set(log.map((s) => s.name)).size;

/** years of clear nights, and still small enough for Android's 2 MB limit on one saved item */
export const MAX_LOG = 5000;
export function addSighting(log: Sighting[], s: Sighting): Sighting[] {
  if (log.some((x) => x.id === s.id)) return log;
  return [...log, s].slice(-MAX_LOG);
}
