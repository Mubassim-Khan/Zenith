/**
 * Theme change as a small event: a shooting star in the new theme's colour streaks across the screen and crashes where you
 * tapped; the impact flashes, throws a few sparks and spreads as a disc of the new theme until it covers everything. The
 * theme switches underneath while it is covered, then the disc dissolves to reveal the app in its new colours.
 * Everything runs on the UI thread (reanimated), so it stays smooth while the app re-renders behind it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Appearance, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { getSettings, setSettings, type Settings } from '@/store/settings';
import { PALETTES, type Mode } from '@/theme';

type Theme = Settings['theme'];
type Change = (theme: Theme, at?: { x: number; y: number }) => void;

const Ctx = createContext<Change>((theme) => setSettings({ theme }));
/** Switch the theme with the shooting-star transition. `at` is the screen point the star crashes into (default: centre). */
export const useThemeChange = () => useContext(Ctx);

const FLY_MS = 560; // the star's flight
const SPREAD_MS = 520; // impact disc growing over the screen
const FADE_MS = 380; // dissolve after the switch
const TAIL = 190;
const SPARKS = 9;

const modeOf = (t: Theme): Mode => (t === 'system' ? (Appearance.getColorScheme() === 'light' ? 'day' : 'night') : t);

export function ThemeTransitionProvider({ children }: { children: React.ReactNode }) {
  const { width: W, height: H } = useWindowDimensions();
  const [run, setRun] = useState<{ key: number; mode: Mode; theme: Theme; x: number; y: number; sx: number; sy: number } | null>(null);
  const busy = useRef(false);
  const fly = useSharedValue(0); // 0..1 star flight
  const spread = useSharedValue(0); // 0..1 disc
  const fade = useSharedValue(0); // 0..1 dissolve
  const spark = useSharedValue(0); // 0..1 sparks

  const finish = useCallback(() => { busy.current = false; setRun(null); }, []);
  const apply = useCallback((theme: Theme) => {
    setSettings({ theme });
    // give the app one frame to repaint in the new colours before the cover lifts
    requestAnimationFrame(() => requestAnimationFrame(() => {
      fade.set(withTiming(1, { duration: FADE_MS, easing: Easing.out(Easing.quad) }, (done) => { if (done) runOnJS(finish)(); }));
    }));
  }, [fade, finish]);

  const change = useCallback<Change>((theme, at) => {
    if (busy.current || getSettings().theme === theme) { if (!busy.current) setSettings({ theme }); return; }
    const from = modeOf(getSettings().theme), to = modeOf(theme);
    if (from === to) { setSettings({ theme }); return; } // e.g. Auto → Night at night: nothing visible changes
    busy.current = true;
    const x = at?.x ?? W / 2, y = at?.y ?? H / 2;
    // the star enters from beyond the top edge, on the side away from the impact, at a shallow angle
    const sx = x < W / 2 ? x + W * 0.75 : x - W * 0.75, sy = -TAIL;
    fly.set(0); spread.set(0); fade.set(0); spark.set(0);
    setRun({ key: Date.now(), mode: to, theme, x, y, sx, sy });
    fly.set(withTiming(1, { duration: FLY_MS, easing: Easing.in(Easing.quad) }));
    spark.set(withDelay(FLY_MS - 20, withTiming(1, { duration: 620, easing: Easing.out(Easing.cubic) })));
    spread.set(withDelay(FLY_MS - 40,
      withTiming(1, { duration: SPREAD_MS, easing: Easing.inOut(Easing.cubic) }, (done) => { if (done) runOnJS(apply)(theme); }),
    ));
  }, [W, H, fly, spread, fade, spark, apply]);

  return (
    <Ctx.Provider value={change}>
      {children}
      {run ? <Show key={run.key} run={run} W={W} H={H} fly={fly} spread={spread} fade={fade} spark={spark} /> : null}
    </Ctx.Provider>
  );
}

function Show({ run, W, H, fly, spread, fade, spark }: {
  run: { mode: Mode; x: number; y: number; sx: number; sy: number }; W: number; H: number;
  fly: SharedValue<number>; spread: SharedValue<number>; fade: SharedValue<number>; spark: SharedValue<number>;
}) {
  const p = PALETTES[run.mode];
  const star = run.mode === 'day' ? p.accent : run.mode === 'red' ? '#FF5A47' : '#FFE7C2';
  const dx = run.x - run.sx, dy = run.y - run.sy;
  const angle = Math.atan2(dy, dx); // radians, direction of travel
  const R = Math.hypot(Math.max(run.x, W - run.x), Math.max(run.y, H - run.y)) + 40; // disc radius that covers the screen

  // the star: a head at the front of a gradient tail, travelling along the line, stretching as it speeds up
  const starStyle = useAnimatedStyle(() => {
    const f = fly.value;
    const hx = run.sx + dx * f, hy = run.sy + dy * f;
    return {
      opacity: f >= 1 ? Math.max(0, 1 - spark.value * 4) : 1,
      transform: [{ translateX: hx }, { translateY: hy }, { rotate: `${angle}rad` }, { scaleX: 0.6 + 0.8 * f }],
    };
  });
  const flash = useAnimatedStyle(() => {
    const s = spark.value;
    return { opacity: s <= 0 ? 0 : (1 - s) * 0.95, transform: [{ scale: 0.3 + 2.4 * s }] };
  });
  const disc = useAnimatedStyle(() => ({ transform: [{ scale: Math.max(0.0001, spread.value) }], opacity: 1 - fade.value }));

  return (
    <View pointerEvents="auto" style={StyleSheet.absoluteFill}>
      {/* the impact disc in the new theme's background, with a rim of its accent */}
      <Animated.View style={[{
        position: 'absolute', left: run.x - R, top: run.y - R, width: R * 2, height: R * 2, borderRadius: R,
        backgroundColor: p.bg, borderWidth: 3, borderColor: p.accent,
      }, disc]} />
      {/* sparks */}
      {Array.from({ length: SPARKS }, (_, i) => <Spark key={i} i={i} x={run.x} y={run.y} color={star} spark={spark} base={angle + Math.PI} />)}
      <Animated.View style={[{ position: 'absolute', left: run.x - 40, top: run.y - 40, width: 80, height: 80, borderRadius: 40, backgroundColor: star }, flash]} />
      {/* the shooting star: anchored at its head, tail trailing behind (to the left before rotation) */}
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, starStyle]}>
        <View style={{ position: 'absolute', left: -TAIL, top: -2, width: TAIL, height: 4, borderRadius: 2, overflow: 'hidden' }}>
          <LinearGradient colors={['transparent', star]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        </View>
        <View style={{ position: 'absolute', left: -9, top: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: star, opacity: 0.35 }} />
        <View style={{ position: 'absolute', left: -4, top: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' }} />
      </Animated.View>
    </View>
  );
}

function Spark({ i, x, y, color, spark, base }: { i: number; x: number; y: number; color: string; spark: SharedValue<number>; base: number }) {
  // fan the sparks back towards where the star came from, like debris thrown up by the impact
  const a = base + (i / (SPARKS - 1) - 0.5) * 2.6;
  const dist = 70 + ((i * 37) % 5) * 18;
  const st = useAnimatedStyle(() => {
    const s = spark.value;
    return {
      opacity: s <= 0 ? 0 : 1 - s,
      transform: [{ translateX: Math.cos(a) * dist * s }, { translateY: Math.sin(a) * dist * s + 40 * s * s }, { scale: 1 - 0.6 * s }],
    };
  });
  return <Animated.View style={[{ position: 'absolute', left: x - 2.5, top: y - 2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: color }, st]} />;
}
