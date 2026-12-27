/**
 * Motion that makes Tonight feel alive: content that arrives in a stagger, a dot that breathes while something is live,
 * and a "window" onto the sky outside whose colour follows the real Sun.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, useReducedMotion, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { useLoop } from '@/hooks/useLoop';
import { F, useTheme } from '@/theme';
import { T } from './ui';

/** Fades and rises into place; `i` staggers siblings so a screen assembles instead of appearing. */
export function Reveal({ i = 0, children, style }: { i?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const calm = useReducedMotion();
  if (calm) return <View style={style}>{children}</View>;
  return <Animated.View entering={FadeInDown.delay(Math.min(i, 8) * 70).duration(480).easing(Easing.out(Easing.cubic))} style={style}>{children}</Animated.View>;
}

/** A dot with a ring that spreads and fades: "this is happening right now". */
export function LiveDot({ color, size = 9 }: { color: string; size?: number }) {
  const k = useSharedValue(0);
  const calm = useReducedMotion();
  useLoop(k, calm ? null : () => { k.set(0); return withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }), -1, false); }, [calm]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - k.value), transform: [{ scale: 1 + k.value * 2.2 }] }));
  return (
    <View style={{ width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

/** Slow "breathing" glow behind a card. */
export function Breathe({ color, children, style }: { color: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const k = useSharedValue(0);
  const calm = useReducedMotion();
  useLoop(k, calm ? null : () => withRepeat(withSequence(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })), -1, false), [calm]);
  const glow = useAnimatedStyle(() => ({ shadowOpacity: 0.12 + 0.28 * k.value, shadowRadius: 10 + 14 * k.value }));
  return <Animated.View style={[{ shadowColor: color, shadowOffset: { width: 0, height: 0 }, elevation: 0 }, glow, style]}>{children}</Animated.View>;
}

// ------------------------------------------------------------------ the sky window
export type Phase = { key: string; label: string; colors: [string, string]; dark: number };

/** How the sky outside looks for a given Sun altitude. `dark` 0 (full day) .. 1 (full night) fades the stars in. */
export function phaseFor(sunAlt: number, morning: boolean): Phase {
  if (sunAlt > 10) return { key: 'day', label: 'Daylight', colors: ['#2F5F8F', '#8DB7DD'], dark: 0 };
  if (sunAlt > 2) return { key: 'golden', label: morning ? 'Morning light' : 'Golden hour', colors: ['#3A5683', '#F0B070'], dark: 0.05 };
  if (sunAlt > -6) return { key: 'civil', label: morning ? 'First light' : 'Sunset', colors: ['#27305F', '#D4725E'], dark: 0.25 };
  if (sunAlt > -12) return { key: 'nautical', label: 'Twilight', colors: ['#141B45', '#4A4585'], dark: 0.6 };
  if (sunAlt > -18) return { key: 'astro', label: 'Almost dark', colors: ['#080C24', '#1F2757'], dark: 0.85 };
  return { key: 'night', label: 'Full night', colors: ['#03050E', '#0C1430'], dark: 1 };
}

// a fixed scatter of stars (deterministic, so the window does not reshuffle on every render)
const STARS = Array.from({ length: 26 }, (_, i) => {
  const r = (k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { x: r(1), y: r(2) * 0.8, size: 1 + r(3) * 1.8 };
});
// they twinkle in four groups, each to its own rhythm: it looks as random as 26 separate animations and costs four
const RHYTHMS = [{ delay: 0, period: 1500 }, { delay: 700, period: 2100 }, { delay: 1500, period: 2700 }, { delay: 2300, period: 3200 }];

function Stars({ stars, delay, period, dark }: { stars: typeof STARS; delay: number; period: number; dark: number }) {
  const k = useSharedValue(0.6);
  const calm = useReducedMotion() || dark <= 0; // by day there is nothing to twinkle
  useLoop(k, calm ? null : () => withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), withTiming(0.25, { duration: period, easing: Easing.inOut(Easing.sin) })), -1, false)), [calm, delay, period]);
  const style = useAnimatedStyle(() => ({ opacity: k.value * dark }), [dark]);
  if (!stars.length || dark <= 0) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {stars.map((s, i) => <View key={i} style={{ position: 'absolute', left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: s.size, height: s.size, borderRadius: s.size, backgroundColor: '#FFF6E6' }} />)}
    </Animated.View>
  );
}

// clouds as soft ellipses; the first ones sit high so a partly cloudy sky leaves the horizon (and the words) clear
const CLOUDS = [[20, 34, 26, 15], [72, 22, 30, 13], [46, 56, 34, 15], [92, 52, 26, 16], [4, 62, 28, 14], [58, 8, 34, 12], [28, 84, 40, 16], [84, 88, 40, 16]];

/** The real cloud cover, drifting slowly. Storm clouds are darker; nothing flashes (a flashing screen can trigger seizures). */
function Clouds({ cover, storm, dark, red }: { cover: number; storm: boolean; dark: number; red: boolean }) {
  const k = useSharedValue(0);
  const calm = useReducedMotion();
  useLoop(k, calm ? null : () => withRepeat(withSequence(withTiming(1, { duration: 26000, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 26000, easing: Easing.inOut(Easing.sin) })), -1, false), [calm]);
  const drift = useAnimatedStyle(() => ({ transform: [{ translateX: -10 + 20 * k.value }] }));
  const color = red ? '#5A1A14' : storm ? '#39404F' : dark > 0.5 ? '#5B6684' : '#EDF1F6';
  const n = Math.round((cover / 100) * CLOUDS.length);
  return (
    <>
      {cover >= 60 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: ((cover - 55) / 45) * 0.45 }]} /> : null}
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: -12, right: -12 }, drift]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs><RadialGradient id="cloud" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={color} stopOpacity={0.85} /><Stop offset="0.6" stopColor={color} stopOpacity={0.45} /><Stop offset="1" stopColor={color} stopOpacity={0} /></RadialGradient></Defs>
          {CLOUDS.slice(0, n).map(([x, y, rx, ry], i) => <Ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill="url(#cloud)" />)}
        </Svg>
      </Animated.View>
    </>
  );
}

/**
 * A little window onto the sky outside: gradient and stars follow the real Sun, and a Sun or Moon sits at its real height.
 * `orb` is the altitude of whichever body is up (Sun by day, Moon by night, null if neither).
 */
export function SkyWindow({ phase, orb, orbKind, title, line, height = 184, cloud = null, haze = null, storm = false, bortle = null, faintest = null }: {
  phase: Phase; orb: number | null; orbKind: 'sun' | 'moon'; title: string; line: string; height?: number;
  /** what the forecast says for this hour, and how bright the sky is here */
  cloud?: number | null; haze?: number | null; storm?: boolean; bortle?: number | null; faintest?: number | null;
}) {
  const { mode } = useTheme();
  const red = mode === 'red'; // keep eyes dark-adapted: no blue, no bright sky
  const colors: [string, string] = red ? ['#080201', '#1C0705'] : phase.colors;
  const rise = useSharedValue(orb ?? -20);
  useEffect(() => { rise.value = withTiming(orb ?? -20, { duration: 1400, easing: Easing.out(Easing.cubic) }); }, [orb, rise]);
  const orbStyle = useAnimatedStyle(() => ({ bottom: 14 + Math.max(0, Math.min(rise.value, 70)) * 0.9 - (rise.value < 0 ? 30 : 0), opacity: rise.value < -2 ? 0 : 1 }));
  const orbColor = red ? '#E8574A' : orbKind === 'sun' ? '#FFD479' : '#EFEBDD';
  // as many stars as you could really see: a city or a full Moon leaves a handful
  const stars = useMemo(() => STARS.slice(0, faintest == null ? STARS.length : Math.round(STARS.length * Math.max(0.12, Math.min(1, (faintest - 1) / 5)))), [faintest]);
  const glow = bortle && bortle >= 5 ? ((bortle - 4) / 5) * phase.dark * 0.5 : 0;
  const words = [cloud == null ? null : cloud < 20 ? 'clear' : cloud < 50 ? 'partly cloudy' : cloud < 80 ? 'mostly cloudy' : 'overcast', haze != null && haze >= 0.4 ? 'hazy' : null, storm ? 'storm risk' : null].filter(Boolean).join(', ');
  return (
    <View accessible accessibilityLabel={`${title}. ${phase.label}${words ? `, ${words}` : ''}. ${line}`} style={{ height, borderRadius: 20, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: red ? 'rgba(255,90,70,0.2)' : 'rgba(255,255,255,0.12)' }}>
      <LinearGradient colors={colors} style={StyleSheet.absoluteFill} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} />
      {RHYTHMS.map((r, g) => <Stars key={g} {...r} stars={stars.filter((_, i) => i % RHYTHMS.length === g)} dark={(red ? 0.6 : phase.dark) * (1 - (cloud ?? 0) / 130)} />)}
      {glow && !red ? <LinearGradient colors={['transparent', '#D98A4A']} locations={[0.35, 1]} style={[StyleSheet.absoluteFill, { opacity: glow }]} /> : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: 26, width: 34, height: 34, borderRadius: 17, backgroundColor: orbColor, shadowColor: orbColor, shadowOpacity: 0.9, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } }, orbStyle]} />
      {haze != null && haze >= 0.4 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: red ? '#2A0D0A' : '#B9A78C', opacity: Math.min(0.35, haze * 0.25) }]} /> : null}
      {cloud ? <Clouds cover={cloud} storm={storm} dark={phase.dark} red={red} /> : null}
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.62)']} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16, gap: 3 }}>
        <T v="label" color={red ? '#E25C4F' : 'rgba(255,255,255,0.8)'}>{[phase.label, words].filter(Boolean).join(' · ')}</T>
        <T v="serif" color={red ? '#FF7A6C' : '#FFF8EC'} style={{ fontSize: 27, lineHeight: 31 }}>{title}</T>
        <T v="small" color={red ? '#E25C4F' : 'rgba(255,248,236,0.85)'} style={{ fontFamily: F.sans }}>{line}</T>
      </View>
    </View>
  );
}
