/**
 * Zenith design system.
 * Warm neutrals (graphite at night, paper by day), one clay accent, hairline structure.
 * Type: Instrument Serif for display, Geist for UI, Geist Mono for data and labels.
 * A third "red" mode keeps your eyes dark-adapted while observing.
 */
import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import { PALETTES, type Mode, type Palette } from '@/palettes';
import { useSettings } from '@/store/settings';

export { PALETTES };
export type { Mode, Palette };

export const F = {
  serif: 'InstrumentSerif_400Regular',
  serifItalic: 'InstrumentSerif_400Regular_Italic',
  sans: 'Geist_400Regular',
  sansMedium: 'Geist_500Medium',
  sansSemi: 'Geist_600SemiBold',
  mono: 'GeistMono_400Regular',
  monoMedium: 'GeistMono_500Medium',
};

export const radius = { xs: 6, sm: 10, md: 14, lg: 20, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 36 };

/** hex (#RRGGBB) + alpha → rgba() */
export function alpha(hex: string, a: number) {
  if (!hex.startsWith('#') || hex.length !== 7) return hex;
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

type Theme = { c: Palette; mode: Mode; dark: boolean };
const Ctx = createContext<Theme>({ c: PALETTES.night, mode: 'night', dark: true });

// "Red after dark": the theme sits above the astronomy in the tree, so whoever knows where the Sun is tells it here
let darkOutside = false;
const darkSubs = new Set<() => void>();
export function setDarkOutside(v: boolean) { if (v !== darkOutside) { darkOutside = v; darkSubs.forEach((f) => f()); } }
const useDarkOutside = () => useSyncExternalStore((f) => { darkSubs.add(f); return () => { darkSubs.delete(f); }; }, () => darkOutside, () => false);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const s = useSettings();
  const scheme = useColorScheme();
  const dark = useDarkOutside();
  const mode: Mode = s.redAfterDark && dark ? 'red' : s.theme === 'system' ? (scheme === 'light' ? 'day' : 'night') : s.theme;
  const value = useMemo(() => ({ c: PALETTES[mode], mode, dark: mode !== 'day' }), [mode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

/** Object-kind colours (satellites cool, aircraft warm). */
export const kindColor = (c: Palette, k: string) => (k === 'sat' ? c.sat : k === 'air' ? c.plane : c.accent);

/** Renders its children in one fixed theme whatever the user chose (the observing screen is always red, to keep eyes dark-adapted). */
export function ForceTheme({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  const value = useMemo(() => ({ c: PALETTES[mode], mode, dark: mode !== 'day' }), [mode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
