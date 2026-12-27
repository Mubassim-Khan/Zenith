/**
 * The sky log on disk, on its own. It used to live inside the settings, which meant every settings change rewrote it, "Reset all
 * settings" erased it, and it had to stay short. Entries from that time are moved over once, before settings are next saved.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { addSighting, type Sighting } from '@/lib/skylog';

const KEY = 'zenith:log:v1';
let log: Sighting[] = [];
/** null until the saved copy is known; nothing is written before that */
let ready: Promise<void> | null = null;
/** false while what is in memory has not reached the disk */
let safe = true;
const listeners = new Set<() => void>();

const valid = (x: any): x is Sighting => !!x && typeof x.id === 'string' && typeof x.name === 'string' && Number.isFinite(x.t);
const clean = (x: unknown): Sighting[] => (Array.isArray(x) ? x.filter(valid) : []);

let writing: Promise<void> = Promise.resolve();
function save() {
  const json = JSON.stringify(log);
  safe = false;
  writing = writing.then(() => AsyncStorage.setItem(KEY, json)).then(() => { safe = true; }, () => {});
  return writing;
}

/** Loads the log. `old` is what an earlier version kept in the settings. */
export function hydrateLog(old?: unknown): Promise<void> {
  ready ??= (async () => {
    let saved: Sighting[] = [], damaged = false;
    try { saved = clean(JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]')); } catch { damaged = true; }
    const all = [...saved, ...clean(old), ...log];
    const byId = new Map(all.map((s) => [s.id, s]));
    log = [...byId.values()].sort((a, b) => a.t - b.t);
    listeners.forEach((l) => l());
    if (log.length !== saved.length || (damaged && log.length)) await save();
  })();
  return ready;
}

/** Entries that could not be written yet: the settings carry them until they are (see persist in store/settings). */
export const unsavedLog = () => (safe ? null : log);

export function logSighting(id: string, name: string, t = Date.now(), path?: Sighting['path']) {
  const next = addSighting(log, path?.length ? { id, name, t, path } : { id, name, t });
  if (next === log) return;
  log = next;
  listeners.forEach((l) => l());
  // before the saved copy has been read, hydrateLog merges and writes this one too
  (ready ?? hydrateLog()).then(save);
}

export const getLog = () => log;
export const useLog = () => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, getLog, getLog);
