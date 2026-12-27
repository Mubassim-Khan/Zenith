import { NavigationContext } from 'expo-router/react-navigation';
import { useContext, useEffect } from 'react';
import { cancelAnimation, type SharedValue } from 'react-native-reanimated';

/**
 * Runs an endless animation only while its screen is the one you are looking at. A hidden tab, or a screen with another on top
 * of it, would otherwise keep the phone drawing 60 times a second for nobody. `make` must be stable or listed in `deps`.
 */
export function useLoop(k: SharedValue<number>, make: (() => number) | null, deps: unknown[]) {
  const nav = useContext(NavigationContext);
  useEffect(() => {
    if (!make) return;
    // straight from the navigation events, not a re-render: a hidden tab is frozen and would never get round to stopping
    const start = () => { k.set(make()); };
    const stop = () => cancelAnimation(k);
    if (!nav || nav.isFocused()) start();
    const f = nav?.addListener('focus', start), b = nav?.addListener('blur', stop);
    return () => { f?.(); b?.(); stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, nav, ...deps]);
}
