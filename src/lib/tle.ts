import AsyncStorage from '@react-native-async-storage/async-storage';
import * as sat from 'satellite.js';
import { fetchFor, fromServer } from './api';
import type { SatDef } from './orbit';

export type GroupId = 'stations' | 'visual' | 'weather' | 'gps-ops' | 'amateur' | 'science';

export const GROUPS: { id: GroupId; label: string; blurb: string }[] = [
  { id: 'stations', label: 'Space stations', blurb: 'ISS, Tiangong and visiting craft' },
  { id: 'visual', label: 'Brightest', blurb: '~150 satellites easiest to see by eye' },
  { id: 'science', label: 'Science', blurb: 'Hubble and other observatories' },
  { id: 'weather', label: 'Weather', blurb: 'NOAA, GOES, Meteor and friends' },
  { id: 'amateur', label: 'Amateur radio', blurb: 'Cubesats and ham radio sats' },
  { id: 'gps-ops', label: 'GPS', blurb: 'Navigation constellation (high orbit)' },
];

const MAX_AGE_MS = 12 * 3600_000; // CelesTrak updates a few times per day
const url = (g: string) => `https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=tle`;

export type GroupData = {
  sats: SatDef[];
  fetchedAt: number;
  /** median age of the orbital elements, in hours */
  epochAgeH: number;
  source: 'network' | 'cache';
};

export function parseTle(text: string, group: string): SatDef[] {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
  const out: SatDef[] = [];
  for (let i = 0; i + 2 < lines.length; i += 3) {
    const [name, l1, l2] = [lines[i], lines[i + 1], lines[i + 2]];
    if (!l1.startsWith('1 ') || !l2.startsWith('2 ')) { i -= 2; continue; } // resync on malformed input
    try {
      const rec = sat.twoline2satrec(l1, l2);
      if (rec.error !== 0) continue;
      out.push({ norad: parseInt(l2.slice(2, 7), 10), name: name.trim(), rec, group });
    } catch { /* skip bad element set */ }
  }
  return out;
}

function epochAgeH(sats: SatDef[]) {
  if (!sats.length) return 0;
  const nowJd = sat.jday(new Date());
  const ages = sats.map((s) => (nowJd - s.rec.jdsatepoch) * 24).sort((a, b) => a - b);
  return ages[Math.floor(ages.length / 2)];
}

// Parsed groups stay in memory: toggling a group off and on again (or adding one) must not re-read and re-parse every other
// group's element sets, which is what made the Settings chips stutter.
const memory = new Map<GroupId, GroupData>();

export async function loadGroup(group: GroupId, force = false): Promise<GroupData> {
  const hot = memory.get(group);
  if (hot && !force && Date.now() - hot.fetchedAt < MAX_AGE_MS) return hot;
  const r = await loadGroupUncached(group, force);
  memory.set(group, r);
  return r;
}

async function loadGroupUncached(group: GroupId, force: boolean): Promise<GroupData> {
  const key = `tle:${group}`;
  let cached: { text: string; t: number } | null = null;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) cached = JSON.parse(raw);
  } catch { /* ignore */ }

  if (cached && !force && Date.now() - cached.t < MAX_AGE_MS) {
    const sats = parseTle(cached.text, group);
    return { sats, fetchedAt: cached.t, epochAgeH: epochAgeH(sats), source: 'cache' };
  }
  try {
    const res = (await fromServer(`/v1/tle/${group}`)) ?? (await fetchFor(url(group), 20_000));
    if (!res.ok) throw new Error(`CelesTrak responded ${res.status}`);
    const text = await res.text();
    const sats = parseTle(text, group);
    if (!sats.length) throw new Error('No satellites in response');
    const t = Date.now();
    AsyncStorage.setItem(key, JSON.stringify({ text, t })).catch(() => {});
    return { sats, fetchedAt: t, epochAgeH: epochAgeH(sats), source: 'network' };
  } catch (e) {
    if (cached) {
      const sats = parseTle(cached.text, group);
      return { sats, fetchedAt: cached.t, epochAgeH: epochAgeH(sats), source: 'cache' };
    }
    throw e;
  }
}
