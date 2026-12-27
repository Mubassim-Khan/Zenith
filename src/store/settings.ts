import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { GroupId } from '@/lib/tle';
import type { Units } from '@/lib/format';
import { hydrateLog, unsavedLog } from './log';

export type SkyOptions = {
  atmosphere: boolean; // daylight sky glow; off = pure black space even at noon, so stars show all day
  ground: boolean; // opaque landscape below the horizon
  labels: boolean; // names of stars, planets, constellations
  cardinals: boolean; // N / NE / E ... markers on the horizon
  eqGrid: boolean; // equatorial (RA/Dec) grid
  starDensity: number; // -2 .. +2 magnitudes added to the faintest star drawn
  bortle: number; // light pollution, 1 (pristine) .. 9 (inner city); 0 = estimate it from the location
  real: boolean; // true = only the stars you could really see from here now; false = a perfect dark sky
};
export const DEFAULT_SKY: SkyOptions = { atmosphere: true, ground: true, labels: true, cardinals: true, eqGrid: false, starDensity: 0, bortle: 0, real: true };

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
  /** how hard phone-pointing mode smooths the sensors */
  gyroSmoothing: 'responsive' | 'balanced' | 'steady';
  /** Map tab: every satellite on Earth, only those above your horizon, or the buildings around you */
  mapScope: 'world' | 'nearby' | 'street';
  /** Map tab: the world as a globe rather than a flat map */
  mapGlobe: boolean;
  mapFilter: 'air' | 'sat' | 'all';
  mapStyle: 'minimal' | 'satellite' | 'light';
  /** Map tab: which satellite families to draw (empty = all) */
  mapSatTypes: string[];
  /** NORAD ids of satellites to be notified about on every pass */
  watch: number[];
  /** automatic pass alerts: anything passing nearly overhead, and any pass you can see with your eyes */
  alerts: { overhead: boolean; visible: boolean; /** no "visible pass" alert when the forecast hides it */ skipCloudy: boolean; /** a rocket launch that could be seen from here */ launches: boolean; /** the ISS crossing the Moon, at home or a short drive away */ transits: boolean };
  /** Earth tab: imagery layer and place-name labels */
  earthLayer: 'detail' | 'today' | 'live' | 'infrared' | 'night';
  earthLabels: boolean;
  /** Earth tab: show the "when was this taken" card (false = a small pill that opens it) */
  earthCard: boolean;
  /** Earth tab: the live map of what is overhead, or satellite photos of the ground */
  exploreMode: 'map' | 'earth';
  /** Earth tab: the top panel (filters, layers, search) is open; folded it is one slim row */
  topPanel: boolean;
  /** a sunset notification on each of the next evenings: what tonight's sky has to offer */
  digest: boolean;
  /** the evening notification: only tonight's one pick and a short line, or everything worth seeing */
  digestStyle: 'one' | 'full';
  /** the last month (2026-12) whose look back was opened or put away on Tonight */
  recapSeen: string;
  /** the "get a nudge at dusk" card on Tonight was dismissed */
  digestDismissed: boolean;
  /** the look of the "Go out" screen: red (keeps night vision), the dark theme, or whatever the app is using */
  observeTheme: 'red' | 'night' | 'app';
  /** switch the whole app to red while it is dark outside */
  redAfterDark: boolean;
  /** extra dimming (0 .. 0.75) on red and observing screens, for when the phone's lowest brightness is still too bright */
  dim: number;
  /** "tell me when it clears" is on */
  clearAlert: boolean;
  /** crash and speed reports (never where you are); off until asked for */
  reports: boolean;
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
  gyroSmoothing: 'balanced',
  mapScope: 'world',
  mapGlobe: true,
  mapFilter: 'all',
  mapStyle: 'minimal',
  mapSatTypes: [],
  watch: [],
  alerts: { overhead: false, visible: false, skipCloudy: true, launches: false, transits: false },
  earthLayer: 'today',
  earthLabels: true,
  earthCard: true,
  exploreMode: 'earth',
  topPanel: true,
  digest: false,
  digestStyle: 'one',
  recapSeen: '',
  digestDismissed: false,
  observeTheme: 'red',
  redAfterDark: false,
  dim: 0,
  clearAlert: false,
  reports: false,
};

const KEY = 'zenith:settings:v1';
let state: Settings = DEFAULTS;
let hydrated = false;
let hydrating: Promise<void> | null = null;
let dirty = false; // a change was made before the stored copy finished loading
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Saved values win over defaults; unknown/invalid saved values are dropped so a bad write can't brick the app. */
function merge(p: any): Settings {
  if (!p || typeof p !== 'object') return DEFAULTS;
  const out: any = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
    const v = p[k];
    if (v === undefined) continue;
    const d = DEFAULTS[k] as unknown;
    if (d !== null && typeof d === 'object' && !Array.isArray(d)) out[k] = v && typeof v === 'object' ? { ...(d as object), ...v } : d;
    else if (d === null || typeof d === typeof v || (Array.isArray(d) && Array.isArray(v))) out[k] = v;
  }
  return out;
}

/** Loads the saved settings once (later calls share the same promise, so a second call can never roll back a change). */
export function hydrateSettings() {
  if (!hydrating) {
    hydrating = (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        // anything changed during the load is applied on top of what was saved, not thrown away
        const old = raw ? JSON.parse(raw) : null;
        // the sky log used to be part of this: moved to its own place before anything here is saved without it
        await hydrateLog(old?.log);
        if (old) state = dirty ? { ...merge(old), ...pending } : merge(old);
      } catch { /* first run or unreadable: keep defaults */ }
      await hydrateLog(); // already done above unless the settings could not be read
      hydrated = true;
      if (dirty) persist(true);
      emit();
    })();
  }
  return hydrating;
}

export const isHydrated = () => hydrated;

// Writes are coalesced (a burst of taps is one write) and flushed when the app goes to the background, so nothing is lost
// when Android kills the process. Before hydration nothing is written: that would overwrite the saved copy with defaults.
let pending: Partial<Settings> = {};
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();
function persist(now = false) {
  if (!hydrated) return;
  if (timer) { clearTimeout(timer); timer = null; }
  const write = () => {
    timer = null;
    const log = unsavedLog();
    const json = JSON.stringify(log ? { ...state, log } : state);
    writing = writing.then(() => AsyncStorage.setItem(KEY, json)).catch(() => {});
  };
  if (now) write(); else timer = setTimeout(write, 250);
}
AppState.addEventListener('change', (s) => { if (s !== 'active' && timer) persist(true); });

export function setSettings(patch: Partial<Settings>) {
  state = { ...state, ...patch };
  if (!hydrated) { dirty = true; pending = { ...pending, ...patch }; }
  persist();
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
