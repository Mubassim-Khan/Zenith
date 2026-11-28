/**
 * What the launch animation waits for besides the tracker's data: the heavy tabs being genuinely ready behind it.
 * The tabs are mounted up front (not on first visit), each reports in here when it can draw its first frame, and the intro
 * only dissolves once they have, so switching to Sky or Map never stalls. See LaunchIntro for the 5 s hard limit.
 */
import { useSyncExternalStore } from 'react';

type Flags = { sky: boolean; map: boolean; introDone: boolean };
let flags: Flags = { sky: false, map: false, introDone: false };
const listeners = new Set<() => void>();

export const markReady = (k: keyof Flags) => {
  if (flags[k]) return;
  flags = { ...flags, [k]: true };
  listeners.forEach((l) => l());
};

export const useBoot = () => useSyncExternalStore(
  (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
  () => flags,
  () => flags,
);
