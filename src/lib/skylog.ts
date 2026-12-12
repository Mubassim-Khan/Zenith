/**
 * The sky log: things you actually went outside and saw. It is the reason to come back: a streak of nights, a count that grows.
 * Pure helpers (unit-testable); the entries themselves live in settings.
 */
export type Sighting = { id: string; name: string; t: number };

const dayKey = (t: number) => { const d = new Date(t); return d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate(); };
// an evening sighting at 11 pm and one at 1 am belong to the same "night": shift by 6 h so a night is one calendar day
const nightKey = (t: number) => dayKey(t - 6 * 3600e3);

export const hasSeen = (log: Sighting[], id: string) => log.some((s) => s.id === id);

/** Consecutive nights with at least one sighting, counting back from tonight (or last night, so the streak survives until you've had a chance to go out). */
export function streak(log: Sighting[], now: number): number {
  const nights = new Set(log.map((s) => nightKey(s.t)));
  let day = now;
  if (!nights.has(nightKey(day))) day -= 86400e3;
  let n = 0;
  while (nights.has(nightKey(day))) { n++; day -= 86400e3; }
  return n;
}

/** For the last 7 nights (oldest first): did you see something? */
export function lastWeek(log: Sighting[], now: number): boolean[] {
  const nights = new Set(log.map((s) => nightKey(s.t)));
  return Array.from({ length: 7 }, (_, i) => nights.has(nightKey(now - (6 - i) * 86400e3)));
}

export const uniqueSeen = (log: Sighting[]) => new Set(log.map((s) => s.name)).size;

export const MAX_LOG = 400;
export function addSighting(log: Sighting[], s: Sighting): Sighting[] {
  if (log.some((x) => x.id === s.id)) return log;
  return [...log, s].slice(-MAX_LOG);
}
