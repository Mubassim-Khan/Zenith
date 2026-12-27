/**
 * Who is living in space right now, aboard the two stations you can see from the ground. From Launch Library 2 (The Space Devs),
 * asked once a day at most: free use allows only a handful of requests an hour. A crew stays for months, so an old copy is still
 * useful, as long as its date is shown.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { fetchFor, fromServer } from './api';
import { ISS, TIANGONG } from './pick';

export type Astronaut = { name: string; role: string; agency: string; country: string; since: number | null };
export type Crew = { at: number; stations: Record<number, Astronaut[]> };

const KEY = 'zenith:crew:v1';
const DAY = 86400e3, KEEP = 45 * DAY;
const URL = 'https://ll.thespacedevs.com/2.3.0/expeditions/?is_active=true&mode=detailed&limit=10';
const STATION: Record<number, number> = { 4: ISS, 18: TIANGONG }; // their ids -> catalogue numbers

export function parseCrew(j: any): Crew['stations'] | null {
  if (!Array.isArray(j?.results)) return null;
  const out: Crew['stations'] = {};
  for (const x of j.results) {
    const norad = STATION[x?.spacestation?.id];
    if (!norad || !Array.isArray(x.crew)) continue;
    const list = (out[norad] ??= []);
    for (const m of x.crew) {
      const a = m?.astronaut;
      // an expedition keeps listing people who have already flown home
      if (typeof a?.name !== 'string' || a.in_space !== true || list.some((p) => p.name === a.name)) continue;
      const since = Date.parse(a.last_flight ?? '');
      list.push({ name: a.name, role: String(m.role?.role ?? 'Crew'), agency: String(a.agency?.abbrev ?? ''), country: String(a.nationality?.[0]?.name ?? '').replace('United States of America', 'United States'), since: Number.isFinite(since) ? since : null });
    }
  }
  for (const l of Object.values(out)) l.sort((a, b) => Number(b.role === 'Commander') - Number(a.role === 'Commander'));
  return Object.values(out).some((l) => l.length) ? out : null;
}

let memo: Crew | null = null;
let busy: Promise<Crew | null> | null = null;
let triedAt = 0;

/** The saved crew, without asking anybody. */
export async function savedCrew(): Promise<Crew | null> {
  if (!memo) try { memo = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null'); } catch { /* none saved */ }
  return memo && Date.now() - memo.at < KEEP ? memo : null;
}
export function getCrew(): Promise<Crew | null> {
  busy ??= (async () => {
    const old = await savedCrew();
    if ((old && Date.now() - old.at < DAY) || Date.now() - triedAt < 15 * 60e3) return old;
    triedAt = Date.now();
    try {
      const r = (await fromServer('/v1/crew')) ?? (await fetchFor(URL, 12_000));
      const stations = r.ok ? parseCrew(await r.json()) : null;
      if (stations) { memo = { at: Date.now(), stations }; AsyncStorage.setItem(KEY, JSON.stringify(memo)).catch(() => {}); return memo; }
    } catch { /* offline: the saved crew will do */ }
    return old;
  })().finally(() => { busy = null; });
  return busy;
}

export function useCrew(on = true): Crew | null {
  const [crew, setCrew] = useState<Crew | null>(memo);
  useEffect(() => {
    if (!on) return;
    let dead = false;
    getCrew().then((c) => { if (!dead) setCrew(c); });
    return () => { dead = true; };
  }, [on]);
  return crew;
}
