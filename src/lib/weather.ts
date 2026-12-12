/**
 * Cloud cover for tonight, from Open-Meteo (free, no key). The last answer is kept on the phone so the app still knows
 * about the clouds when it has no signal (it says how old the forecast is). The helpers below are pure and unit-tested.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Hour = { t: number; cloud: number; low: number };
export type Weather = { hours: Hour[]; fetchedAt: number; lat: number; lon: number; stale?: boolean };

const KEY = 'zenith:weather:v1';
const FRESH_MS = 45 * 60_000;
const NEAR_DEG = 0.25;

let memo: Weather | null = null;
let inflight: Promise<Weather | null> | null = null;

const near = (w: Weather, lat: number, lon: number) => Math.abs(w.lat - lat) < NEAR_DEG && Math.abs(w.lon - lon) < NEAR_DEG;

async function saved(): Promise<Weather | null> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Weather) : null; } catch { return null; }
}

/** The forecast for `lat, lon`: fresh from the network when it can be, the saved copy (marked `stale`) when it cannot, null if neither. */
export function getWeather(lat: number, lon: number, force = false): Promise<Weather | null> {
  if (!force && memo && near(memo, lat, lon) && Date.now() - memo.fetchedAt < FRESH_MS) return Promise.resolve(memo);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const old = memo && near(memo, lat, lon) ? memo : await saved();
      const keep = old && near(old, lat, lon) ? old : null;
      if (!force && keep && Date.now() - keep.fetchedAt < FRESH_MS) { memo = keep; return keep; }
      try {
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 9000);
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=cloud_cover,cloud_cover_low&forecast_days=3&timeformat=unixtime&timezone=GMT`, { signal: ctl.signal });
        clearTimeout(timer);
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json();
        const hours = parseHours(j);
        if (!hours.length) throw new Error('empty');
        memo = { hours, fetchedAt: Date.now(), lat, lon };
        AsyncStorage.setItem(KEY, JSON.stringify(memo)).catch(() => {});
        return memo;
      } catch {
        if (keep) { memo = { ...keep, stale: true }; return memo; }
        return null;
      }
    } finally { inflight = null; }
  })();
  return inflight;
}

export function parseHours(j: any): Hour[] {
  const h = j?.hourly;
  if (!h || !Array.isArray(h.time)) return [];
  const out: Hour[] = [];
  for (let i = 0; i < h.time.length; i++) {
    const cloud = h.cloud_cover?.[i], low = h.cloud_cover_low?.[i];
    if (typeof h.time[i] !== 'number' || typeof cloud !== 'number') continue;
    out.push({ t: h.time[i] * 1000, cloud, low: typeof low === 'number' ? low : cloud });
  }
  return out;
}

const HOUR = 3600e3;

/** Cloud % at a moment (the hour it falls in); null when the forecast does not cover it. */
export function cloudAt(w: Weather | null, t: number): number | null {
  if (!w) return null;
  const h = w.hours.find((x) => t >= x.t && t < x.t + HOUR);
  return h ? h.cloud : null;
}

/** Average cloud % between two moments, or null with no data. */
export function cloudBetween(w: Weather | null, a: number, b: number): number | null {
  if (!w || b <= a) return null;
  const hs = w.hours.filter((x) => x.t + HOUR > a && x.t < b);
  return hs.length ? Math.round(hs.reduce((s, x) => s + x.cloud, 0) / hs.length) : null;
}

/** First hour at or after `from` (and before `to`) when the sky is mostly clear, as the start of the first clear spell. */
export function nextClear(w: Weather | null, from: number, to: number, limit = 40): number | null {
  if (!w) return null;
  for (const h of w.hours) {
    if (h.t + HOUR <= from || h.t >= to) continue;
    if (h.cloud <= limit) return Math.max(h.t, from);
  }
  return null;
}

export const skyWord = (cloud: number) => (cloud < 20 ? 'Clear' : cloud < 50 ? 'Partly cloudy' : cloud < 80 ? 'Mostly cloudy' : 'Overcast');

/** How much of an object's brightness gets through: 1 clear .. 0.2 overcast. Used to rank what is worth going out for. */
export const clarity = (cloud: number | null) => (cloud == null ? 1 : Math.max(0.2, 1 - (cloud / 100) * 0.8));
