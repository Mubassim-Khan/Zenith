/**
 * Could the northern or southern lights show from here tonight? NOAA's 3-hourly Kp forecast against your magnetic latitude.
 * Most people live where the answer is always no, and the app then says nothing at all (and does not even ask NOAA).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchFor, fromServer } from './api';

export type KpSlot = { t: number; kp: number };
export type Aurora = { chance: 'low on the horizon' | 'overhead'; kp: number; at: number; toward: 'north' | 'south' };

const KEY = 'zenith:kp:v1';
const FRESH_MS = 3 * 3600e3;
const SLOT = 3 * 3600e3;
const D = Math.PI / 180;

/**
 * Magnetic latitude, from the Earth's dipole (pole at 80.8 N, 72.7 W in 2025). The real field departs from a dipole most over
 * western Europe, where the lights reach about 5 degrees less far south than it says (London, Edinburgh), so that is taken off.
 */
export function magneticLat(lat: number, lon: number): number {
  const pl = 80.8 * D, po = -72.7 * D, a = lat * D, o = lon * D;
  const dipole = Math.asin(Math.sin(a) * Math.sin(pl) + Math.cos(a) * Math.cos(pl) * Math.cos(o - po)) / D;
  const europe = lat > 35 ? 5 * Math.exp(-((lon / 20) ** 2)) * Math.max(0, Math.min(1, (66 - lat) / 8)) : 0;
  return dipole - europe;
}

/** The aurora's edge moves about 2 degrees towards the equator per Kp step, and can be seen some 5 degrees beyond it, low down. */
const edge = (kp: number) => 66.5 - 2.05 * kp;
const REACH = 5;

/** Can it ever happen here, even in the strongest storm? */
export const auroraPossible = (lat: number, lon: number) => Math.abs(magneticLat(lat, lon)) >= edge(9) - REACH;

export function auroraChance(slots: KpSlot[], lat: number, lon: number, from: number, to: number): Aurora | null {
  const m = Math.abs(magneticLat(lat, lon));
  const top = slots.filter((s) => s.t + SLOT > from && s.t < to).sort((a, b) => b.kp - a.kp || a.t - b.t)[0];
  if (!top || m < edge(top.kp) - REACH) return null;
  return { chance: m >= edge(top.kp) ? 'overhead' : 'low on the horizon', kp: top.kp, at: Math.max(top.t, from), toward: lat >= 0 ? 'north' : 'south' };
}

/** NOAA's times are UTC but carry no zone. */
export function parseKp(j: any): KpSlot[] {
  if (!Array.isArray(j)) return [];
  return j.map((r) => ({ t: Date.parse(`${r?.time_tag}Z`), kp: Number(r?.kp) })).filter((s) => Number.isFinite(s.t) && Number.isFinite(s.kp));
}

let memo: { at: number; slots: KpSlot[] } | null = null;
export async function getKp(): Promise<KpSlot[]> {
  if (!memo) try { memo = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null'); } catch { /* none saved */ }
  if (memo && Date.now() - memo.at < FRESH_MS) return memo.slots;
  try {
    const r = (await fromServer('/v1/kp')) ?? (await fetchFor('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', 9000));
    const slots = r.ok ? parseKp(await r.json()) : [];
    if (slots.length) { memo = { at: Date.now(), slots }; AsyncStorage.setItem(KEY, JSON.stringify(memo)).catch(() => {}); }
  } catch { /* offline: the saved forecast still covers the next days */ }
  return memo?.slots ?? [];
}
