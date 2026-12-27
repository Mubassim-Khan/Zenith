/**
 * Crash and speed reports, only for people who turn them on (Settings > Data). A report says what broke and in which version; it
 * never says who or where: no location, no identifier, and anything that looks like a coordinate is blanked out of the text.
 * Without a server (EXPO_PUBLIC_API_URL) nothing is sent: reports stay on the phone and can be shared by hand.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import { getSettings } from '@/store/settings';
import { API, fetchFor } from './api';

const KEY = 'zenith:reports:v1';
const MAX = 20;
const startedAt = Date.now();

export type Report = { kind: 'crash' | 'error' | 'speed'; at: string; app: string; os: string; name: string; ms?: number; text?: string; where?: string };

/** Blank out coordinates, web address details and long numbers. Exported for tests. */
export const scrub = (s: string) => s
  .replace(/(https?:\/\/[^\s?#)"']+)[?#][^\s)"']*/g, '$1')
  .replace(/-?\d+\.\d+/g, '#')
  .replace(/\d{6,}/g, '#')
  .slice(0, 1500);

const base = () => ({
  at: new Date().toISOString().slice(0, 13) + 'h', // the hour is enough
  app: `${Application.nativeApplicationVersion ?? 'dev'} (${Application.nativeBuildVersion ?? '0'})`,
  os: `${Platform.OS} ${String(Platform.Version ?? '').slice(0, 12)}`,
});

let writing: Promise<unknown> = Promise.resolve();
const read = async (): Promise<Report[]> => { try { const v = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const change = (f: (r: Report[]) => Report[]) => (writing = writing.then(async () => AsyncStorage.setItem(KEY, JSON.stringify(f(await read()).slice(-MAX)))).catch(() => {}));

export function reportError(e: unknown, kind: 'crash' | 'error' = 'error') {
  if (!getSettings().reports) return Promise.resolve();
  const x = e instanceof Error ? e : new Error(String(e));
  return change((r) => [...r, { kind, ...base(), name: scrub(x.name), text: scrub(x.message).slice(0, 300), where: scrub((x.stack ?? '').split('\n').slice(1, 9).join('\n')) }]);
}

/** How long something took. Only the latest of each name is kept. */
export function reportSpeed(name: string, ms: number = Date.now() - startedAt) {
  if (!getSettings().reports) return;
  change((r) => [...r.filter((x) => x.kind !== 'speed' || x.name !== name), { kind: 'speed', ...base(), name, ms: Math.round(ms) }]);
}

export const savedReports = () => writing.then(read);
export const clearReports = () => (writing = writing.then(() => AsyncStorage.removeItem(KEY)).catch(() => {}));

/** Send what has collected, if there is somewhere to send it. Kept for next time when it fails. */
export async function sendReports() {
  if (!API || !getSettings().reports) return;
  const list = await savedReports();
  if (!list.length) return;
  try {
    const r = await fetchFor(`${API}/v1/report`, 8000, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(list) });
    if (r.ok) await change((now) => now.slice(list.length));
  } catch { /* offline: next launch */ }
}

let watching = false;
/** Catch what nothing else caught. The app still fails the way it would have; the reason is just written down first. */
export function watchForCrashes() {
  if (watching) return;
  watching = true;
  if (Platform.OS === 'web') {
    window.addEventListener('error', (e) => { reportError(e.error ?? e.message, 'crash'); });
    return;
  }
  const EU = (globalThis as any).ErrorUtils;
  const prev = EU?.getGlobalHandler?.();
  EU?.setGlobalHandler?.((e: unknown, fatal?: boolean) => {
    const go = () => prev?.(e, fatal);
    if (!fatal || !getSettings().reports) { reportError(e); go(); return; }
    // a fatal error ends the app: hold it for the moment the note takes to save, never longer
    Promise.race([reportError(e, 'crash'), new Promise((r) => setTimeout(r, 600))]).then(go, go);
  });
}
