/**
 * Rocket launches: what goes up next, and whether you might see it from where you are. The list comes from Launch Library 2
 * (The Space Devs), which is never told where you are; the rest is worked out here.
 */
import { bearing, cardinal8, distanceKm, type Observer } from './geo';
import { sunAltAz } from './orbit';

export type Launch = {
  id: string; rocket: string; mission: string; what: string;
  /** planned lift-off */
  t: number;
  /** how well the time is known: to the minute, to the hour, only the day, or only the month (or worse) */
  known: 'minute' | 'hour' | 'day' | 'month';
  status: 'go' | 'unsure' | 'hold' | 'flying';
  pad: string; place: string; lat: number; lon: number;
};
export type Sight = { km: number; dir: number; chance: 'good' | 'maybe' | 'no'; light: 'night' | 'twilight' | 'day'; text: string };

const STATUS: Record<number, Launch['status']> = { 1: 'go', 2: 'unsure', 5: 'hold', 6: 'flying', 8: 'unsure' };

export function parseLaunches(j: any): Launch[] | null {
  if (!Array.isArray(j?.results)) return null;
  const out: Launch[] = [];
  for (const x of j.results) {
    const t = Date.parse(x?.net ?? ''), lat = Number(x?.pad?.latitude), lon = Number(x?.pad?.longitude), status = STATUS[x?.status?.id];
    if (!Number.isFinite(t) || !Number.isFinite(lat) || !Number.isFinite(lon) || !status || typeof x.id !== 'string') continue;
    const p = Number(x.net_precision?.id ?? 9), [head, tail] = String(x.name ?? '').split(' | ');
    out.push({
      id: x.id, t, status, known: p <= 1 ? 'minute' : p === 2 ? 'hour' : p <= 5 ? 'day' : 'month', lat, lon,
      rocket: String(x.rocket?.configuration?.name ?? head ?? 'Rocket'), mission: String(x.mission?.name ?? tail ?? '').replace(/\?$/, ''),
      what: String(x.mission?.description ?? '').slice(0, 400), pad: String(x.pad?.name ?? ''), place: String(x.pad?.location?.name ?? '').replace(/, People's Republic of China$/, ', China'),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/**
 * Could you see it? By then a rocket is 100 to 200 km up, which clears the horizon about 1,000 km away. Its flame shows in the
 * dark; around twilight its exhaust is still in sunlight and can light up a dark sky much further out. Which way it turns after
 * lift-off is not in the data, so nothing here is ever certain.
 */
export function sightOf(l: Launch, o: Observer): Sight {
  const km = distanceKm(o.lat, o.lon, l.lat, l.lon), dir = bearing(o.lat, o.lon, l.lat, l.lon);
  const sun = sunAltAz(new Date(l.t + 180e3), o).el, light = sun > -5 ? 'day' : sun > -14 ? 'twilight' : 'night';
  const s = (chance: Sight['chance'], text: string): Sight => ({ km, dir, light, chance, text });
  const look = DIRS[cardinal8(dir)];
  if (km <= 60) return s('good', `Close enough to see it leave the ground, and to hear it a few minutes later. Look ${look}.`);
  if (light === 'day') return km <= 200 ? s('maybe', `In daylight, look ${look} for a bright spark on a white trail, a minute or two after lift-off.`) : s('no', 'It goes up in daylight here, and it is too far away to see against a bright sky.');
  if (light === 'twilight' && km <= 1200) return s(km <= 700 ? 'good' : 'maybe', `Look low in the ${look}, two to eight minutes after lift-off. It is dark here while the rocket is still in sunlight, so its exhaust can glow and spread across the sky.`);
  if (km <= 1000) return s(km <= 400 ? 'good' : 'maybe', `Look low in the ${look}, two to eight minutes after lift-off, for a bright orange light that climbs and moves sideways.`);
  return s('no', 'It is below your horizon the whole way up.');
}
const DIRS: Record<string, string> = { N: 'north', NE: 'north-east', E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west' };

/** worth telling somebody about: likely to happen at that time, and perhaps in view */
export const timed = (l: Launch) => l.known === 'minute' || l.known === 'hour';
export const inSight = (l: Launch, o: Observer) => timed(l) && l.status !== 'hold' && sightOf(l, o).chance !== 'no';
