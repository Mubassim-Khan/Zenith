import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { F } from '@/theme';

/** The launch orange: the native splash colour, the icon, and the animation all share it so nothing flashes between them. */
export const BRAND = '#F2703B';
const CORE = '#E4572B';

/** Mark geometry inside a 1024 box: a Z drawn as one pass, target ring at the top corner. Shared with scripts/build-brand.mjs. */
const G = { L: 280, R: 744, T: 310, B: 714, w: 60, dotR: 52, coreR: 20, haloR: 88 };
const Z = `M ${G.L} ${G.T} H ${G.R} L ${G.L} ${G.B} H ${G.R}`;
const TOP = G.R - G.L, DIAG = Math.hypot(G.R - G.L, G.B - G.T), LEN = TOP + DIAG + TOP;
const CORNER_AT = TOP / LEN; // trace progress at which the pen reaches the top-right corner
// content box of the mark inside the 1024 square (centred on the screen, same crop as the native splash image)
const VB = '180 210 664 604';
const VB_RATIO = 604 / 664;

/** The mark, static. `ink` draws the Z and target; `core` is the target's centre (omit for a solid dot). */
export function Logo({ size = 64, ink = '#FFFFFF', dot, core }: { size?: number; ink?: string; dot?: string; core?: string }) {
  const hole = core ?? (dot ? undefined : CORE);
  return (
    <Svg width={size} height={size * VB_RATIO} viewBox={VB}>
      <Path d={Z} fill="none" stroke={ink} strokeWidth={G.w} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={G.R} cy={G.T} r={G.haloR} fill="none" stroke={ink} strokeOpacity={0.45} strokeWidth={9} />
      <Circle cx={G.R} cy={G.T} r={G.dotR} fill={dot ?? ink} />
      {hole ? <Circle cx={G.R} cy={G.T} r={G.coreR} fill={hole} /> : null}
    </Svg>
  );
}

/** The wordmark: serif, slightly tracked. */
export function Wordmark({ size = 30, color = '#FFFFFF' }: { size?: number; color?: string }) {
  return <Text style={{ fontFamily: F.serif, fontSize: size, color, letterSpacing: 0.4 }}>Zenith</Text>;
}

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);

/** The animation always plays through once (the Z, the target, the name), never shows for less than this... */
const MIN_MS = 1250;
/** ...and never for longer than this in total, whether or not the data has arrived. */
const MAX_MS = 5000;
const EXIT_MS = 360;

/**
 * Launch animation, all on the UI thread so it stays smooth while the app boots behind it.
 * It starts on exactly what the native splash shows (full orange, one white dot), then:
 *   1. the dot becomes a pen and draws the Z in one stroke
 *   2. as it turns the top corner the zenith target pops in and a ring pulses out, and the name rises in
 *   3. while the data behind it is still loading (`ready` false) the target keeps pulsing
 *   4. once `ready` (and the first pass has played) the screen zooms gently forward and dissolves into the app
 * Hard limit: the dissolve is forced to finish by MAX_MS even if the data is still loading.
 * The overlay extends past the screen edges, so it covers the status and navigation bars too.
 */
export function LaunchIntro({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { width: W } = useWindowDimensions();
  const trace = useSharedValue(0); // the pen, 0..1 along the Z
  const target = useSharedValue(0); // zenith target pop, 0..1
  const ring = useSharedValue(0); // first pulse ring, 0..1
  const wait = useSharedValue(0); // repeating pulse while waiting for data, 0..1
  const words = useSharedValue(0); // wordmark + lift, 0..1
  const exit = useSharedValue(0); // dissolve, 0..1
  const started = useRef(Date.now());
  const leaving = useRef(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leave = React.useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    exit.value = withTiming(1, { duration: EXIT_MS, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(onDone)(); });
  }, [exit, onDone]);

  useEffect(() => {
    const out = Easing.out(Easing.cubic);
    trace.value = withTiming(1, { duration: 680, easing: Easing.bezier(0.45, 0, 0.25, 1) });
    target.value = withDelay(220, withTiming(1, { duration: 300, easing: Easing.out(Easing.back(2)) }));
    ring.value = withDelay(300, withTiming(1, { duration: 620, easing: out }));
    words.value = withDelay(620, withTiming(1, { duration: 420, easing: out }));
    // waiting pulse: a ring leaves the target about once a second, starting after the first one has finished
    wait.value = withDelay(1000, withRepeat(withTiming(1, { duration: 1000, easing: out }), -1, false));
    // hard limit: start dissolving early enough that the whole thing is gone by MAX_MS
    const cap = setTimeout(leave, MAX_MS - EXIT_MS);
    const hardStop = setTimeout(onDone, MAX_MS + 100); // if frames stall and the dissolve callback never fires
    return () => { clearTimeout(cap); clearTimeout(hardStop); };
  }, [trace, target, ring, wait, words, leave, onDone]);

  // leave as soon as the data is in, but not before the first pass of the animation has played
  useEffect(() => {
    if (!ready || leaving.current) return;
    const left = MIN_MS - (Date.now() - started.current);
    if (left <= 0) { leave(); return; }
    timer.current = setTimeout(() => { if (readyRef.current) leave(); }, left);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [ready, leave]);

  const pathProps = useAnimatedProps(() => ({ strokeDasharray: [LEN * trace.value, LEN] as unknown as string }));
  const discProps = useAnimatedProps(() => ({ r: G.dotR * target.value }));
  const coreProps = useAnimatedProps(() => ({ r: G.coreR * target.value }));
  const ringProps = useAnimatedProps(() => ({
    r: G.dotR + (G.haloR * 2.2 - G.dotR) * ring.value, strokeOpacity: 0.75 * (1 - ring.value) * Math.min(1, ring.value * 12), strokeWidth: 9 * (1 - 0.6 * ring.value),
  }));
  const waitProps = useAnimatedProps(() => ({
    r: G.dotR + (G.haloR * 2.2 - G.dotR) * wait.value, strokeOpacity: 0.55 * (1 - wait.value) * Math.min(1, wait.value * 12), strokeWidth: 8 * (1 - 0.6 * wait.value),
  }));
  const haloProps = useAnimatedProps(() => ({ strokeOpacity: 0.45 * Math.min(1, Math.max(0, (ring.value - 0.4) / 0.6)) }));

  const content = useAnimatedStyle(() => ({
    transform: [{ translateY: -38 * words.value }, { scale: 1 + 0.2 * exit.value }],
    opacity: 1 - exit.value,
  }));
  const overlay = useAnimatedStyle(() => ({ opacity: 1 - exit.value * exit.value }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: words.value, transform: [{ translateY: 16 * (1 - words.value) }] }));

  const size = Math.min(200, W * 0.56); // 200 matches the native splash image width in app.json
  return (
    <Animated.View pointerEvents="none" style={[styles.overlay, overlay]}>
      <Animated.View style={[styles.center, content]}>
        <Svg width={size} height={size * VB_RATIO} viewBox={VB}>
          <Circle cx={G.L} cy={G.T} r={G.w / 2} fill="#FFFFFF" />
          <APath d={Z} fill="none" stroke="#FFFFFF" strokeWidth={G.w} strokeLinecap="round" strokeLinejoin="round" animatedProps={pathProps} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" strokeWidth={9} animatedProps={haloProps} r={G.haloR} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" animatedProps={ringProps} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" animatedProps={waitProps} />
          <ACircle cx={G.R} cy={G.T} fill="#FFFFFF" animatedProps={discProps} />
          <ACircle cx={G.R} cy={G.T} fill={CORE} animatedProps={coreProps} />
        </Svg>
        <Animated.View style={[styles.words, wordStyle]}>
          <Text style={styles.name}>Zenith</Text>
          <Text style={styles.tag}>EVERYTHING ABOVE YOU</Text>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // bleeds 160 px past every edge so it also covers the status bar, navigation bar and any display cut-out
  overlay: { position: 'absolute', top: -160, bottom: -160, left: -160, right: -160, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  center: { alignItems: 'center', justifyContent: 'center' },
  words: { position: 'absolute', top: '100%', marginTop: 20, alignItems: 'center', width: 320 },
  name: { fontFamily: F.serif, fontSize: 46, color: '#FFFFFF', letterSpacing: 0.4 },
  tag: { fontFamily: F.monoMedium, fontSize: 10.5, letterSpacing: 2.6, color: 'rgba(255,255,255,0.85)', marginTop: 4 },
});
