/**
 * Motion that makes Tonight feel alive: content that arrives in a stagger, a dot that breathes while something is live,
 * and a "window" onto the sky outside whose colour follows the real Sun.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, useReducedMotion, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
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
  useEffect(() => { if (!calm) k.value = withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.quad) }), -1, false); }, [k, calm]);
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
  useEffect(() => { if (!calm) k.value = withRepeat(withSequence(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })), -1, false); }, [k, calm]);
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
  return { x: r(1), y: r(2) * 0.8, size: 1 + r(3) * 1.8, delay: r(4) * 2600, period: 1400 + r(5) * 1800 };
});

function Star({ x, y, size, delay, period, dark }: (typeof STARS)[number] & { dark: number }) {
  const k = useSharedValue(0);
  const calm = useReducedMotion();
  useEffect(() => {
    if (calm) { k.value = 0.8; return; }
    k.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), withTiming(0.25, { duration: period, easing: Easing.inOut(Easing.sin) })), -1, false));
  }, [k, delay, period, calm]);
  const style = useAnimatedStyle(() => ({ opacity: k.value * dark }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: size, height: size, borderRadius: size, backgroundColor: '#FFF6E6' }, style]} />;
}

/**
 * A little window onto the sky outside: gradient and stars follow the real Sun, and a Sun or Moon sits at its real height.
 * `orb` is the altitude of whichever body is up (Sun by day, Moon by night, null if neither).
 */
export function SkyWindow({ phase, orb, orbKind, title, line, height = 168 }: {
  phase: Phase; orb: number | null; orbKind: 'sun' | 'moon'; title: string; line: string; height?: number;
}) {
  const { mode } = useTheme();
  const red = mode === 'red'; // keep eyes dark-adapted: no blue, no bright sky
  const colors: [string, string] = red ? ['#080201', '#1C0705'] : phase.colors;
  const rise = useSharedValue(orb ?? -20);
  useEffect(() => { rise.value = withTiming(orb ?? -20, { duration: 1400, easing: Easing.out(Easing.cubic) }); }, [orb, rise]);
  const orbStyle = useAnimatedStyle(() => ({ bottom: 14 + Math.max(0, Math.min(rise.value, 70)) * 0.9 - (rise.value < 0 ? 30 : 0), opacity: rise.value < -2 ? 0 : 1 }));
  const orbColor = red ? '#E8574A' : orbKind === 'sun' ? '#FFD479' : '#EFEBDD';
  const stars = useMemo(() => STARS, []);
  return (
    <View accessible accessibilityLabel={`${title}. ${phase.label}. ${line}`} style={{ height, borderRadius: 20, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' }}>
      <LinearGradient colors={colors} style={StyleSheet.absoluteFill} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} />
      {stars.map((s, i) => <Star key={i} {...s} dark={red ? 0.6 : phase.dark} />)}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: 26, width: 34, height: 34, borderRadius: 17, backgroundColor: orbColor, shadowColor: orbColor, shadowOpacity: 0.9, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } }, orbStyle]} />
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.55)']} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16, gap: 3 }}>
        <T v="label" color="rgba(255,255,255,0.7)">{phase.label}</T>
        <T v="serif" color="#FFF8EC" style={{ fontSize: 27, lineHeight: 31 }}>{title}</T>
        <T v="small" color="rgba(255,248,236,0.78)" style={{ fontFamily: F.sans }}>{line}</T>
      </View>
    </View>
  );
}
