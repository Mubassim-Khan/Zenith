/** Launches and Moon crossings, kept on the phone and shared by the screens, the evening pick, the alerts and the background task. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { fetchFor, fromServer } from '@/lib/api';
import { distanceKm, type Observer } from '@/lib/geo';
import { inSight, parseLaunches, type Launch } from '@/lib/launches';
import type { SatDef } from '@/lib/orbit';
import { findTransits, type Transit } from '@/lib/transit';

const L_KEY = 'zenith:launches:v1', T_KEY = 'zenith:transits:v1';
const HOUR = 3600e3;
// the service can take half a minute to answer; nobody is waiting on a blank screen for it
// asks for the coming month's worth in one go; the free allowance is about 15 requests an hour, shared with the crew list
const URL = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=normal&hide_recent_previous=true';

type Saved = { launches: { at: number; list: Launch[] }; transits: { at: number; lat: number; lon: number; epoch: number; list: Transit[] } };
let state: Saved = { launches: { at: 0, list: [] }, transits: { at: 0, lat: 0, lon: 0, epoch: 0, list: [] } };
const subs = new Set<() => void>();
const set = (p: Partial<Saved>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

let loading: Promise<Saved> | null = null;
/** What is saved, without asking anybody. */
export function savedSpace(): Promise<Saved> {
  loading ??= (async () => {
    try {
      const [l, t] = (await Promise.all([AsyncStorage.getItem(L_KEY), AsyncStorage.getItem(T_KEY)])).map((x) => JSON.parse(x ?? 'null'));
      set({ ...(Array.isArray(l?.list) && !state.launches.at ? { launches: l } : null), ...(Array.isArray(t?.list) && !state.transits.at ? { transits: t } : null) });
    } catch { /* none saved */ }
    return state;
  })();
  return loading.then(() => state);
}

let busy: Promise<void> | null = null, triedAt = 0;
/** Launch times slip, so the list is asked for again every six hours, and every hour on a day when one could be seen from here. */
export function refreshLaunches(o: Observer | null): Promise<void> {
  busy ??= (async () => {
    await savedSpace();
    const now = Date.now(), soon = !!o && state.launches.list.some((l) => l.t > now - HOUR && l.t < now + 24 * HOUR && inSight(l, o));
    if (now - state.launches.at < (soon ? 1 : 6) * HOUR || now - triedAt < 15 * 60e3) return;
    triedAt = now;
    try {
      const r = (await fromServer('/v1/launches', 15_000)) ?? (await fetchFor(URL, 45_000));
      const list = r.ok ? parseLaunches(await r.json()) : null;
      if (list) { const launches = { at: Date.now(), list }; set({ launches }); await AsyncStorage.setItem(L_KEY, JSON.stringify(launches)); }
    } catch { /* offline: the saved list will do */ }
  })().finally(() => { busy = null; });
  return busy;
}

/** Worked out again for a new place, a new orbit, or twice a day. */
export async function refreshTransits(def: SatDef | undefined, o: Observer): Promise<void> {
  if (!def) return;
  await savedSpace();
  const s = state.transits, now = Date.now(), epoch = def.rec.jdsatepoch;
  if (s.epoch === epoch && now - s.at < 12 * HOUR && distanceKm(s.lat, s.lon, o.lat, o.lon) < 0.5) return;
  const transits = { at: now, lat: o.lat, lon: o.lon, epoch, list: findTransits(def, o, now, 7) };
  set({ transits });
  await AsyncStorage.setItem(T_KEY, JSON.stringify(transits)).catch(() => {});
}

const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const get = () => state;
export function useSpace(): Saved {
  useEffect(() => { savedSpace(); }, []);
  return useSyncExternalStore(sub, get, get);
}
/** The same, and asks for newer launches. For screens that show them. */
export function useLaunches(o: Observer | null) {
  useEffect(() => { refreshLaunches(o); }, [o]);
  return useSpace().launches;
}
