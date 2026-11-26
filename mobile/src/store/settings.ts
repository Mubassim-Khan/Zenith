import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { GroupId } from '@/lib/tle';
import type { Units } from '@/lib/format';

export type Settings = {
  onboarded: boolean;
  theme: 'system' | 'night' | 'day' | 'red';
  layers: { stars: boolean; constellations: boolean; planets: boolean; sats: boolean; planes: boolean; grid: boolean; milkyWay: boolean; deepSky: boolean };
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
    if (raw) { const p = JSON.parse(raw); state = { ...DEFAULTS, ...p, layers: { ...DEFAULTS.layers, ...(p.layers ?? {}) } }; }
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
