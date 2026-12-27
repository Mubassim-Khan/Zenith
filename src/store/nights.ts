/** Nights the weather took (see lostToWeather), so that they do not end a streak. Written ahead from the forecast, and corrected by each newer one. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

const KEY = 'zenith:lostnights:v1';
const KEEP = 400;
let lost: ReadonlySet<string> = new Set();
let ready: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const hydrateNights = () => (ready ??= (async () => {
  try { const l = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); if (Array.isArray(l) && l.length) { lost = new Set(l.filter((x) => typeof x === 'string')); emit(); } } catch { /* none saved */ }
})());

/** @param marks night -> was it lost? Nights the forecast cannot speak for are left out, and stay as they were. */
export async function markNights(marks: Record<string, boolean>) {
  await hydrateNights();
  const next = new Set(lost);
  for (const [k, v] of Object.entries(marks)) { if (v) next.add(k); else next.delete(k); }
  if (next.size === lost.size && [...next].every((k) => lost.has(k))) return;
  lost = new Set([...next].sort().slice(-KEEP));
  emit();
  await AsyncStorage.setItem(KEY, JSON.stringify([...lost])).catch(() => {});
}
export const getLostNights = () => lost;
export const useLostNights = () => useSyncExternalStore((cb) => { listeners.add(cb); hydrateNights(); return () => { listeners.delete(cb); }; }, getLostNights, getLostNights);
