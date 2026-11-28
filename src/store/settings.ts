import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { GroupId } from '@/lib/tle';
import type { Units } from '@/lib/format';

export type SkyOptions = {
  atmosphere: boolean; // daylight sky glow; off = pure black space even at noon, so stars show all day
  ground: boolean; // opaque landscape below the horizon
  labels: boolean; // names of stars, planets, constellations
  cardinals: boolean; // N / NE / E ... markers on the horizon
  eqGrid: boolean; // equatorial (RA/Dec) grid
  starDensity: number; // -2 .. +2 magnitudes added to the faintest star drawn
  bortle: number; // light pollution, 1 (pristine) .. 9 (inner city); 0 = ignore
};
export const DEFAULT_SKY: SkyOptions = { atmosphere: true, ground: true, labels: true, cardinals: true, eqGrid: false, starDensity: 0, bortle: 0 };

export type Settings = {
  onboarded: boolean;
  theme: 'system' | 'night' | 'day' | 'red';
  layers: { stars: boolean; constellations: boolean; planets: boolean; sats: boolean; planes: boolean; grid: boolean; milkyWay: boolean; deepSky: boolean };
  /** Stellarium-style viewing options for the Sky tab */
  sky: SkyOptions;
  units: Units;
  hour12: boolean;
  minElev: number; // satellites count as "in range" above this
  groups: GroupId[];
  planesOn: boolean;
  planeRadiusNm: number;
  compassOffset: number; // deg, added to the heading in AR
  fov: number; // camera horizontal field of view, deg
  manualLocation: { lat: number; lon: number } | null;
  reminderMinutes: number;
  reminders: Record<string, string>; // pass id -> notification id
};

export const DEFAULTS: Settings = {
  onboarded: false,
  theme: 'night',
  layers: { stars: true, constellations: true, planets: true, sats: true, planes: true, grid: false, milkyWay: true, deepSky: false },
  sky: DEFAULT_SKY,
  units: 'metric',
  hour12: true,
  minElev: 10,
  groups: ['stations', 'visual'],
  planesOn: true,
  planeRadiusNm: 120,
  compassOffset: 0,
  fov: 63,
  manualLocation: null,
  reminderMinutes: 10,
  reminders: {},
};

const KEY = 'zenith:settings:v1';
let state: Settings = DEFAULTS;
let hydrated = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export async function hydrateSettings() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) { const p = JSON.parse(raw); state = { ...DEFAULTS, ...p, layers: { ...DEFAULTS.layers, ...(p.layers ?? {}) }, sky: { ...DEFAULT_SKY, ...(p.sky ?? {}) } }; }
  } catch { /* first run */ }
  hydrated = true;
  emit();
}

export const isHydrated = () => hydrated;

export function setSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch };
  AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  emit();
}

export const getSettings = () => state;

export function useSettings() {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => state,
    () => state,
  );
}
