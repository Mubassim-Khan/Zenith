/**
 * One clock for the whole app. It only ticks while something on screen is listening, and a screen that is covered or on another
 * tab stops listening by itself. `step` is how often the caller needs to know: a countdown wants a second, a forecast a minute.
 */
import { NavigationContext } from 'expo-router/react-navigation';
import { useCallback, useContext, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

let now = Date.now();
let id: ReturnType<typeof setInterval> | null = null;
const subs = new Set<() => void>();
const beat = () => {
  if (AppState.currentState === 'background') return;
  now = Date.now();
  subs.forEach((f) => f());
};

function listen(cb: () => void) {
  if (!id) { now = Date.now(); id = setInterval(beat, 1000); }
  subs.add(cb);
  return () => {
    subs.delete(cb);
    if (!subs.size && id) { clearInterval(id); id = null; }
  };
}

/** Time in ms, rounded down to `step`. `on: false` pauses it (a hidden panel). */
export function useNow(step = 1000, on = true): number {
  // undefined outside a screen (the providers at the root), which therefore always listen
  const nav = useContext(NavigationContext);
  const subscribe = useCallback((cb: () => void) => {
    if (!on) return () => {};
    if (!nav) return listen(cb);
    let off: (() => void) | null = null;
    const stop = () => { off?.(); off = null; };
    // checked on every beat as well: a tab built in the background can take itself for the focused one at first
    const start = () => { off ??= listen(() => { if (nav.isFocused()) cb(); else stop(); }); };
    if (nav.isFocused()) start();
    const f = nav.addListener('focus', () => { start(); cb(); });
    const b = nav.addListener('blur', stop);
    return () => { f(); b(); stop(); };
  }, [nav, on]);
  const get = () => (step <= 1000 ? now : Math.floor(now / step) * step);
  return useSyncExternalStore(subscribe, get, get);
}
