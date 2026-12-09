import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing, runOnJS, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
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
// The launch animation draws on a padded canvas: its pulse rings grow to 2.2x the halo around the top-right target, which
// reaches past the mark's own box. With the tight box above, the SVG's rectangle cut the rings off (a visible square).
const PAD = 240;
const VB_PAD = `${180 - PAD} ${210 - PAD} ${664 + 2 * PAD} ${604 + 2 * PAD}`;
// the target's centre as a fraction of the (unpadded) mark box: the exit zoom dives into it
const ORIGIN = `${(((G.R - 180) / 664) * 100).toFixed(2)}% ${(((G.T - 210) / 604) * 100).toFixed(2)}%`;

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
const MAX_MS = 9000;
/** the loading line appears only if the data takes longer than the animation itself */
const LOADING_AFTER_MS = 1300;
/** while waiting: one light-hearted line at a time, swapped every couple of seconds */
const QUIPS = [
  'Setting up the telescope…', 'Polishing the lens…', 'Counting the stars…', 'Finding north…', 'Waking the satellites…',
  'Asking the Moon where it is…', 'Tuning in to air traffic…', 'Lining up the horizon…', 'Plotting orbits…', 'Waiting for the clouds to part…',
];
const QUIP_MS = 1700;

/** What the app is actually doing right now during launch, shown under the light-hearted line. */
export type LaunchStage = { label: string; progress?: number };

/** exit: a short anticipation squeeze, then a dive into the target's core until it fills the screen, then a dissolve */
const ANTICIPATE_MS = 150;
const DIVE_MS = 680;
const EXIT_MS = ANTICIPATE_MS + DIVE_MS;
const A = 0.15; // fraction of `exit` spent anticipating
const DIVE_SCALE = 110; // the core is ~6 px across at launch size; this makes it cover any phone screen

/**
 * Launch animation, all on the UI thread so it stays smooth while the app boots behind it.
 * It starts on exactly what the native splash shows (full orange, one white dot), then:
 *   1. the dot becomes a pen and draws the Z in one stroke
 *   2. as it turns the top corner the zenith target pops in and a ring pulses out, and the name rises in
 *   3. while the data behind it is still loading (`ready` false) the target keeps pulsing
 *   4. once `ready` (and the first pass has played) the mark draws back for a beat, then the view dives into the zenith
 *      target until its core fills the screen, and the orange dissolves into the app
 * Hard limit: the dissolve is forced to finish by MAX_MS even if the data is still loading.
 * The overlay extends past the screen edges, so it covers the status and navigation bars too.
 */
export function LaunchIntro({ ready, onDone, stage }: { ready: boolean; onDone: () => void; stage?: LaunchStage }) {
  const { width: W } = useWindowDimensions();
  const trace = useSharedValue(0); // the pen, 0..1 along the Z
  const target = useSharedValue(0); // zenith target pop, 0..1
  const ring = useSharedValue(0); // first pulse ring, 0..1
  const wait = useSharedValue(0); // repeating pulse while waiting for data, 0..1
  const words = useSharedValue(0); // wordmark + lift, 0..1
  const exit = useSharedValue(0); // dissolve, 0..1
  const loading = useSharedValue(0); // the loading line at the bottom, 0..1
  const [quip, setQuip] = useState(() => Math.floor(Math.random() * QUIPS.length));
  const started = useRef(Date.now());
  const leaving = useRef(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leave = React.useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    loading.set(withTiming(0, { duration: 160 }));
    // safety net if frames stall and the dissolve callback never fires; counted from now, so the dive always gets to finish
    setTimeout(onDone, EXIT_MS + 1500);
    exit.value = withSequence(
      withTiming(A, { duration: ANTICIPATE_MS, easing: Easing.out(Easing.quad) }),
      withTiming(1, { duration: DIVE_MS, easing: Easing.in(Easing.cubic) }, (done) => { if (done) runOnJS(onDone)(); }),
    );
  }, [exit, loading, onDone]);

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
    const show = setTimeout(() => { if (!leaving.current) loading.set(withTiming(1, { duration: 360, easing: out })); }, LOADING_AFTER_MS);
    const swap = setInterval(() => setQuip((q) => (q + 1 + Math.floor(Math.random() * (QUIPS.length - 1))) % QUIPS.length), QUIP_MS);
    return () => { clearTimeout(cap); clearTimeout(show); clearInterval(swap); };
  }, [trace, target, ring, wait, words, loading, leave]);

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

  const content = useAnimatedStyle(() => ({ transform: [{ translateY: -38 * words.value }] }));
  // anticipation: shrink to 0.9; dive: grow (cubic, so it accelerates "towards your face") into the target's core
  const mark = useAnimatedStyle(() => {
    const e = exit.value;
    const scale = e <= A ? 1 - 0.1 * (e / A) : 0.9 + DIVE_SCALE * Math.pow((e - A) / (1 - A), 3);
    return { transform: [{ scale }] };
  });
  // the orange holds while the core sweeps over the screen, then dissolves to reveal the app
  const overlay = useAnimatedStyle(() => ({ opacity: exit.value < 0.6 ? 1 : 1 - Math.pow((exit.value - 0.6) / 0.4, 1.4) }));
  // the name steps aside first, so only the mark makes the dive
  const wordStyle = useAnimatedStyle(() => ({
    opacity: words.value * (1 - Math.min(1, exit.value / A)),
    transform: [{ translateY: 16 * (1 - words.value) + 10 * Math.min(1, exit.value / A) }],
  }));

  const loadStyle = useAnimatedStyle(() => ({ opacity: loading.value, transform: [{ translateY: 8 * (1 - loading.value) }] }));
  const pct = stage?.progress != null ? Math.max(0.04, Math.min(1, stage.progress)) : null;

  const size = Math.min(200, W * 0.56); // 200 matches the native splash image width in app.json
  return (
    <Animated.View pointerEvents="none" style={[styles.overlay, overlay]}>
      <Animated.View style={[styles.center, content]}>
        <Animated.View style={[{ width: size, height: size * VB_RATIO, transformOrigin: ORIGIN }, mark]}>
        <Svg width={size * (664 + 2 * PAD) / 664} height={size * (604 + 2 * PAD) / 664} viewBox={VB_PAD}
          style={{ marginLeft: -size * PAD / 664, marginTop: -size * PAD / 664 }}>
          <Circle cx={G.L} cy={G.T} r={G.w / 2} fill="#FFFFFF" />
          <APath d={Z} fill="none" stroke="#FFFFFF" strokeWidth={G.w} strokeLinecap="round" strokeLinejoin="round" animatedProps={pathProps} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" strokeWidth={9} animatedProps={haloProps} r={G.haloR} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" animatedProps={ringProps} />
          <ACircle cx={G.R} cy={G.T} fill="none" stroke="#FFFFFF" animatedProps={waitProps} />
          <ACircle cx={G.R} cy={G.T} fill="#FFFFFF" animatedProps={discProps} />
          <ACircle cx={G.R} cy={G.T} fill={CORE} animatedProps={coreProps} />
        </Svg>
        </Animated.View>
        <Animated.View style={[styles.words, wordStyle]}>
          <Text style={styles.name}>Zenith</Text>
          <Text style={styles.tag}>EVERYTHING ABOVE YOU</Text>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.loading, loadStyle]}>
        <Text key={quip} style={styles.quip}>{QUIPS[quip]}</Text>
        {stage ? <Text style={styles.stage} numberOfLines={1}>{stage.label.toUpperCase()}</Text> : null}
        <View style={styles.track}>
          {pct != null ? <View style={[styles.fill, { width: `${pct * 100}%` }]} /> : <Indeterminate />}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/** A short bar sweeping across the track when there is no percentage to show. */
function Indeterminate() {
  const x = useSharedValue(0);
  useEffect(() => { x.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), -1, true)); }, [x]);
  const st = useAnimatedStyle(() => ({ left: `${x.value * 70}%` }));
  return <Animated.View style={[styles.fill, { position: 'absolute', width: '30%' }, st]} />;
}

const styles = StyleSheet.create({
  // bleeds 160 px past every edge so it also covers the status bar, navigation bar and any display cut-out
  overlay: { position: 'absolute', top: -160, bottom: -160, left: -160, right: -160, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  center: { alignItems: 'center', justifyContent: 'center' },
  words: { position: 'absolute', top: '100%', marginTop: 20, alignItems: 'center', width: 320 },
  name: { fontFamily: F.serif, fontSize: 46, color: '#FFFFFF', letterSpacing: 0.4 },
  // the overlay bleeds 160 px past the screen, so this sits ~64 px above the real bottom edge
  loading: { position: 'absolute', bottom: 160 + 64, left: 160 + 40, right: 160 + 40, alignItems: 'center' },
  quip: { fontFamily: F.serif, fontSize: 17, color: '#FFFFFF' },
  stage: { fontFamily: F.monoMedium, fontSize: 9.5, letterSpacing: 1.8, color: 'rgba(255,255,255,0.72)', marginTop: 6 },
  track: { width: 140, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 12, overflow: 'hidden' },
  fill: { height: 2, borderRadius: 1, backgroundColor: '#FFFFFF' },
  tag: { fontFamily: F.monoMedium, fontSize: 10.5, letterSpacing: 2.6, color: 'rgba(255,255,255,0.85)', marginTop: 4 },
});
