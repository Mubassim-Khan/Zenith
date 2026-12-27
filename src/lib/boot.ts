/**
 * What the launch animation waits for besides the tracker's data: the heavy tabs being genuinely ready behind it.
 * The Sky tab is built up front (not on first visit) and reports in here when it can draw its first frame; the intro only
 * dissolves once it has, so switching to it never stalls. Earth and Almanac are built when they are first opened.
 * See LaunchIntro for the hard limit.
 */
import { useSyncExternalStore } from 'react';

type Flags = { sky: boolean; introDone: boolean };
let flags: Flags = { sky: false, introDone: false };
const listeners = new Set<() => void>();

export const markReady = (k: keyof Flags) => {
  if (flags[k]) return;
  flags = { ...flags, [k]: true };
  listeners.forEach((l) => l());
};

/** the launch animation is still covering the screen: nobody can tap anything yet */
export const isBooting = () => !flags.introDone;

export const useBoot = () => useSyncExternalStore(
  (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
  () => flags,
  () => flags,
);
