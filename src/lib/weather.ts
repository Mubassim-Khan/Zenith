/**
 * The hourly forecast that decides whether going outside is a good (and safe) idea, from Open-Meteo (free, no key, non-commercial).
 * The last answer is kept on the phone so the app still knows about the sky when it has no signal (it says how old it is).
 * Everything except cloud cover is optional: a model that lacks a value, or a failed air-quality call, leaves it null and the
 * app simply says less. The helpers below are pure and unit-tested.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchFor, fromServer } from './api';

export type Hour = {
  t: number; cloud: number; low: number;
  /** WMO weather code (95, 96 and 99 are thunderstorms) */
  code: number | null;
  /** energy available to storms, J/kg */
  cape: number | null;
  /** chance of rain, % */
  rain: number | null;
  gustKmh: number | null; visM: number | null; tempC: number | null; dewC: number | null;
  /** aerosol optical depth: how much light haze, smoke and dust take away (0.1 = clean air, 1 = thick) */
  aod: number | null;
};
export type Weather = { hours: Hour[]; fetchedAt: number; lat: number; lon: number; stale?: boolean };

const KEY = 'zenith:weather:v2';
const FRESH_MS = 45 * 60_000;
const NEAR_DEG = 0.25;
const FIELDS = 'cloud_cover,cloud_cover_low,weather_code,cape,precipitation_probability,wind_gusts_10m,visibility,temperature_2m,dew_point_2m';

let memo: Weather | null = null;
const inflight = new Map<string, Promise<Weather | null>>();

const near = (w: Weather, lat: number, lon: number) => Math.abs(w.lat - lat) < NEAR_DEG && Math.abs(w.lon - lon) < NEAR_DEG;

async function saved(): Promise<Weather | null> {
  try { const raw = await AsyncStorage.getItem(KEY); return raw ? (JSON.parse(raw) as Weather) : null; } catch { return null; }
}

async function json(url: string, ms: number): Promise<any> {
  const r = await fetchFor(url, ms);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** The forecast for `lat, lon`: fresh from the network when it can be, the saved copy (marked `stale`) when it cannot, null if neither. */
export function getWeather(lat: number, lon: number, force = false): Promise<Weather | null> {
  if (!force && memo && near(memo, lat, lon) && Date.now() - memo.fetchedAt < FRESH_MS) return Promise.resolve(memo);
  // one request at a time per place: every screen asks, one answer serves them all
  const key = `${lat.toFixed(1)},${lon.toFixed(1)}`;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    const old = memo && near(memo, lat, lon) ? memo : await saved();
    const keep = old && near(old, lat, lon) ? old : null;
    if (!force && keep && Date.now() - keep.fetchedAt < FRESH_MS) { memo = keep; return keep; }
    try {
      // two decimals (about 1 km) is finer than any weather model, and does not hand out an exact address
      const q = `latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&forecast_days=3&timeformat=unixtime&timezone=GMT`;
      const both = await fromServer(`/v1/weather?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`, 10_000).then((r) => r?.json()).catch(() => null);
      const [wx, air] = both?.wx ? [both.wx, both.air] : await Promise.all([
        json(`https://api.open-meteo.com/v1/forecast?${q}&hourly=${FIELDS}`, 9000),
        json(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&hourly=aerosol_optical_depth`, 6000).catch(() => null),
      ]);
      const hours = parseHours(wx, air);
      if (!hours.length) throw new Error('empty');
      memo = { hours, fetchedAt: Date.now(), lat, lon };
      AsyncStorage.setItem(KEY, JSON.stringify(memo)).catch(() => {});
      return memo;
    } catch {
      if (keep) { memo = { ...keep, stale: true }; return memo; }
      return null;
    }
  })().finally(() => { inflight.delete(key); });
  inflight.set(key, job);
  return job;
}

export function parseHours(j: any, air?: any): Hour[] {
  const h = j?.hourly;
  if (!h || !Array.isArray(h.time)) return [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const aod = new Map<number, number | null>();
  const at: unknown[] = Array.isArray(air?.hourly?.time) ? air.hourly.time : [];
  at.forEach((t, i) => { if (typeof t === 'number') aod.set(t, num(air.hourly.aerosol_optical_depth?.[i])); });
  const out: Hour[] = [];
  for (let i = 0; i < h.time.length; i++) {
    const cloud = num(h.cloud_cover?.[i]);
    if (typeof h.time[i] !== 'number' || cloud == null) continue;
    out.push({
      t: h.time[i] * 1000, cloud, low: num(h.cloud_cover_low?.[i]) ?? cloud,
      code: num(h.weather_code?.[i]), cape: num(h.cape?.[i]), rain: num(h.precipitation_probability?.[i]),
      gustKmh: num(h.wind_gusts_10m?.[i]), visM: num(h.visibility?.[i]), tempC: num(h.temperature_2m?.[i]), dewC: num(h.dew_point_2m?.[i]),
      aod: aod.get(h.time[i]) ?? null,
    });
  }
  return out;
}

export const HOUR = 3600e3;

export function hourAt(w: Weather | null, t: number): Hour | null {
  return w?.hours.find((x) => t >= x.t && t < x.t + HOUR) ?? null;
}
export function hoursBetween(w: Weather | null, a: number, b: number): Hour[] {
  return w && b > a ? w.hours.filter((x) => x.t + HOUR > a && x.t < b) : [];
}

/** Cloud % at a moment (the hour it falls in); null when the forecast does not cover it. */
export const cloudAt = (w: Weather | null, t: number): number | null => hourAt(w, t)?.cloud ?? null;

/** Average cloud % between two moments, or null with no data. */
export function cloudBetween(w: Weather | null, a: number, b: number): number | null {
  const hs = hoursBetween(w, a, b);
  return hs.length ? Math.round(hs.reduce((s, x) => s + x.cloud, 0) / hs.length) : null;
}

/** First hour at or after `from` (and before `to`) when the sky is mostly clear, as the start of the first clear spell. */
export function nextClear(w: Weather | null, from: number, to: number, limit = 40): number | null {
  const h = hoursBetween(w, from, to).find((x) => x.cloud <= limit && stormRisk(x) === 'none');
  return h ? Math.max(h.t, from) : null;
}

export const skyWord = (cloud: number) => (cloud < 20 ? 'Clear' : cloud < 50 ? 'Partly cloudy' : cloud < 80 ? 'Mostly cloudy' : 'Overcast');

/** How much of an object's brightness gets through: 1 clear .. 0.2 overcast. Used to rank what is worth going out for. */
export const clarity = (cloud: number | null) => (cloud == null ? 1 : Math.max(0.2, 1 - (cloud / 100) * 0.8));

// ------------------------------------------------------------------ hazards
export type Risk = 'none' | 'possible' | 'likely';

/** Lightning risk in one forecast hour. This is a forecast, never a detection: the app must not say "no lightning nearby". */
export function stormRisk(h: Hour): Risk {
  if (h.code != null && h.code >= 95) return 'likely';
  if ((h.cape ?? 0) >= 1000 && (h.rain ?? 0) >= 35) return 'possible';
  return 'none';
}

export type Storm = { risk: 'possible' | 'likely'; from: number; to: number };

/** The first stretch of storm hours between two moments; a likely storm wins over an earlier merely possible one. */
export function stormBetween(w: Weather | null, a: number, b: number): Storm | null {
  const runs: Storm[] = [];
  for (const h of hoursBetween(w, a, b)) {
    const risk = stormRisk(h);
    if (risk === 'none') continue;
    const last = runs[runs.length - 1];
    if (last && last.to === h.t) { last.to = h.t + HOUR; if (risk === 'likely') last.risk = 'likely'; } else runs.push({ risk, from: Math.max(h.t, a), to: h.t + HOUR });
  }
  return runs.find((r) => r.risk === 'likely') ?? runs[0] ?? null;
}

export type Spell = { from: number; to: number; cloud: number };

/** The best stretch to be outside: the longest run of clear, dry, storm-free hours between two moments. */
export function bestSpell(w: Weather | null, a: number, b: number): Spell | null {
  let best: Spell | null = null, cur: (Spell & { n: number }) | null = null;
  for (const h of hoursBetween(w, a, b)) {
    const ok = h.cloud <= 45 && stormRisk(h) === 'none' && (h.rain ?? 0) < 45 && (h.visM ?? 1e5) >= 1000;
    if (!ok) { cur = null; continue; }
    const from = Math.max(h.t, a), to = Math.min(h.t + HOUR, b);
    if (cur && cur.to === h.t) { cur = { from: cur.from, to, cloud: (cur.cloud * cur.n + h.cloud) / (cur.n + 1), n: cur.n + 1 }; } else cur = { from, to, cloud: h.cloud, n: 1 };
    if (!best || cur.to - cur.from > best.to - best.from) best = { from: cur.from, to: cur.to, cloud: Math.round(cur.cloud) };
  }
  return best;
}

export type Advice = { key: 'rain' | 'fog' | 'haze' | 'wind' | 'dew' | 'cold'; text: string };

/** Practical notes for the hours you would be out, most important first. Quiet when conditions are ordinary. */
export function nightAdvice(w: Weather | null, a: number, b: number, fmt: { clock: (t: number) => string; imperial: boolean; now?: number }): Advice[] {
  const hs = hoursBetween(w, a, b);
  if (!hs.length) return [];
  const out: Advice[] = [];
  const at = (h: Hour) => (h.t > a ? `from ${fmt.clock(h.t)}` : fmt.now != null && fmt.now < a - 5 * 60e3 ? `from ${fmt.clock(a)}` : 'now');
  const max = (f: (h: Hour) => number | null) => hs.reduce<number | null>((m, h) => { const v = f(h); return v != null && (m == null || v > m) ? v : m; }, null);
  const rain = hs.find((h) => (h.rain ?? 0) >= 50);
  if (rain) out.push({ key: 'rain', text: `Rain likely ${at(rain)} (${Math.round(rain.rain!)}% chance).` });
  const fog = hs.find((h) => h.visM != null && h.visM < 1000);
  if (fog) out.push({ key: 'fog', text: `Fog ${at(fog)}, so even bright stars may vanish.` });
  const aod = max((h) => h.aod);
  if (aod != null && aod >= 0.4) out.push({ key: 'haze', text: aod >= 0.8 ? 'Thick haze or dust, so only bright things will show, and low ones will look orange.' : 'Hazy air, so faint stars will be washed out near the horizon.' });
  const gust = max((h) => h.gustKmh);
  if (gust != null && gust >= 40) out.push({ key: 'wind', text: `Gusts to ${fmt.imperial ? `${Math.round(gust / 1.609)} mph` : `${Math.round(gust)} km/h`}, ${gust >= 60 ? 'stay clear of trees and leave the telescope inside' : 'too windy to hold a telescope steady'}.` });
  const dew = hs.find((h) => h.tempC != null && h.dewC != null && h.tempC - h.dewC <= 2);
  if (dew && !fog) out.push({ key: 'dew', text: `Dew likely ${at(dew)}. Lenses may fog, so keep them capped or warm.` });
  const low = max((h) => (h.tempC == null ? null : -h.tempC));
  if (low != null && -low <= 5) out.push({ key: 'cold', text: `Down to ${fmt.imperial ? `${Math.round(-low * 1.8 + 32)}°F` : `${Math.round(-low)}°C`}, so dress warmer than you think.` });
  return out;
}

/** What the weather does to one moment, such as a satellite pass. Null when there is no forecast for it. */
export type Outlook = { level: 'clear' | 'patchy' | 'hidden' | 'storm'; text: string };
export function outlookAt(w: Weather | null, t: number): Outlook | null {
  const h = hourAt(w, t);
  if (!h) return null;
  if (stormRisk(h) === 'likely') return { level: 'storm', text: 'Thunderstorms are forecast then, so stay indoors.' };
  if (h.visM != null && h.visM < 1000) return { level: 'hidden', text: 'Fog is forecast then, so it will probably be hidden.' };
  if (h.cloud >= 80) return { level: 'hidden', text: `Probably clouded out, ${h.cloud}% cloud is forecast.` };
  if (stormRisk(h) === 'possible') return { level: 'patchy', text: 'Storms are possible then, so check the sky before you go out.' };
  if (h.cloud >= 45) return { level: 'patchy', text: `Patchy. ${h.cloud}% cloud is forecast, so you may only catch part of it.` };
  return { level: 'clear', text: `${skyWord(h.cloud)} sky forecast (${h.cloud}% cloud).` };
}
