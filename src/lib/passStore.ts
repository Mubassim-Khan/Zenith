/**
 * Predicted passes, kept between launches. Orbits only change a few times a day, so a pass worked out this morning is still right
 * this evening: the next launch shows them at once and only the new hours at the end of the day need computing.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { predictPasses, type Pass, type SatDef } from './orbit';
import type { Observer } from './geo';

const KEY = 'zenith:passes:v1';
export const DAY_MS = 24 * 3600e3;
/** an hour's slack before the window is topped up, so this is not done on every launch */
const SLACK_MS = 3600e3;

/** one satellite: the orbit it was worked out from (epoch), how far ahead it reaches, and its passes */
export type Entry = { e: number; to: number; p: Pass[] };
export type Store = { key: string; by: Map<number, Entry> };

export const storeKey = (o: Observer, minElev: number) => `${o.lat.toFixed(1)},${o.lon.toFixed(1)}|${minElev}`;

export async function loadPasses(key: string): Promise<Store> {
  try {
    const d = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    if (d?.key === key && Array.isArray(d.by)) return { key, by: new Map(d.by) };
  } catch { /* unreadable: start again */ }
  return { key, by: new Map() };
}
export const savePasses = (s: Store) => AsyncStorage.setItem(KEY, JSON.stringify({ key: s.key, by: [...s.by] })).catch(() => {});

/** Does this satellite need any work, now? */
export const isFresh = (s: Store, d: SatDef, now: number) => {
  const c = s.by.get(d.norad);
  return !!c && c.e === d.rec.jdsatepoch && c.to >= now + DAY_MS - SLACK_MS && c.to <= now + DAY_MS + SLACK_MS;
};

/** Bring one satellite up to date: keep what is still true, compute only the hours not covered yet. */
export function topUp(s: Store, d: SatDef, o: Observer, minElev: number, now: number): Pass[] {
  const c = s.by.get(d.norad), to = now + DAY_MS;
  // a different orbit, a phone that has been off for a day, or a clock that jumped back: from scratch
  const usable = c && c.e === d.rec.jdsatepoch && c.to > now && c.to <= to + SLACK_MS;
  const keep = usable ? c.p.filter((p) => p.setT > now) : [];
  // start after the last known pass if that one is still up at the join, or it would be found twice
  const from = usable ? Math.max(c.to, ...keep.map((p) => p.setT + 1000)) : now;
  let more: Pass[] = [];
  if (to > from) { try { more = predictPasses(d, o, from, (to - from) / 3600e3, minElev); } catch { /* a decayed or broken orbit has no passes */ } }
  const p = [...keep, ...more];
  s.by.set(d.norad, { e: d.rec.jdsatepoch, to: Math.max(to, from), p });
  return p;
}
