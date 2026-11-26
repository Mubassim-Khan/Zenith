import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { F } from '@/theme';

/** Geometry shared with scripts/build-brand.mjs (1024 box). */
function geometry() {
  const cx = 600, cy = 722, r = 400, w = 34;
  const p = (deg: number) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)] as const;
  return { cx, cy, r, w, p, x1: 150, x2: 870, dotR: 46, start: 180, now: 78, end: 44 };
}
const G = geometry();
const [AX, AY] = G.p(G.start), [NX, NY] = G.p(G.now), [EX, EY] = G.p(G.end);
const ARC = `M ${AX} ${AY} A ${G.r} ${G.r} 0 0 1 ${NX} ${NY}`;
const TAIL = `M ${NX} ${NY} A ${G.r} ${G.r} 0 0 1 ${EX} ${EY}`;
// visible content box of the mark inside the 1024 square (keeps it optically centred when cropped)
const VB = '120 270 800 480';

export function Logo({ size = 64, ink = '#EDE7DB', dot = '#D97757' }: { size?: number; ink?: string; dot?: string }) {
  return (
    <Svg width={size} height={size * 0.6} viewBox={VB}>
      <Line x1={G.x1} y1={G.cy} x2={G.x2} y2={G.cy} stroke={ink} strokeWidth={G.w} strokeLinecap="round" />
      <Path d={ARC} fill="none" stroke={ink} strokeWidth={G.w} strokeLinecap="round" />
      <Path d={TAIL} fill="none" stroke={ink} strokeOpacity={0.38} strokeWidth={G.w * 0.62} strokeLinecap="round" strokeDasharray="2 58" />
      <Circle cx={NX} cy={NY} r={G.dotR} fill={dot} />
    </Svg>
  );
}

/** The wordmark: serif, slightly tracked. */
export function Wordmark({ size = 30, color = '#EDE7DB' }: { size?: number; color?: string }) {
  return <Text style={{ fontFamily: F.serif, fontSize: size, color, letterSpacing: 0.4 }}>Zenith</Text>;
}

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);
const ARC_LEN = G.r * Math.PI * ((G.start - G.now) / 180);

/**
 * Launch animation (~2.2 s). Starts on the same mark the native splash shows, so the hand-off is seamless:
 * the pass re-traces itself from the horizon, the "now" point lands, the predicted path flows,
 * then the mark lifts, the wordmark and tagline rise in, and everything dissolves into the app.
 */
export function LaunchIntro({ onDone, bg = '#0E0D0B', ink = '#EDE7DB', dot = '#D97757', sub = '#8E887F' }: {
  onDone: () => void; bg?: string; ink?: string; dot?: string; sub?: string;
}) {
  const draw = useRef(new Animated.Value(0)).current; // arc trace 0..1
  const pop = useRef(new Animated.Value(0)).current; // dot scale
  const flow = useRef(new Animated.Value(0)).current; // tail dash offset
  const lift = useRef(new Animated.Value(0)).current; // mark moves up, words appear
  const out = useRef(new Animated.Value(1)).current; // overlay opacity

  useEffect(() => {
    const loop = Animated.loop(Animated.timing(flow, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    Animated.sequence([
      Animated.timing(draw, { toValue: 1, duration: 750, easing: Easing.bezier(0.65, 0, 0.35, 1), useNativeDriver: false }),
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 140, useNativeDriver: false }),
      Animated.timing(lift, { toValue: 1, duration: 650, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }),
      Animated.delay(380),
      Animated.timing(out, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]).start(() => { loop.stop(); onDone(); });
    return () => loop.stop();
  }, [draw, pop, flow, lift, out, onDone]);

  const size = 150;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wrap, { backgroundColor: bg, opacity: out }]}>
      <Animated.View style={{ transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -22] }) }, { scale: lift.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] }) }] }}>
        <Svg width={size} height={size * 0.6} viewBox={VB}>
          <Line x1={G.x1} y1={G.cy} x2={G.x2} y2={G.cy} stroke={ink} strokeWidth={G.w} strokeLinecap="round" />
          <APath d={ARC} fill="none" stroke={ink} strokeWidth={G.w} strokeLinecap="round"
            strokeDasharray={`${ARC_LEN} ${ARC_LEN}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [ARC_LEN, 0] })} />
          <APath d={TAIL} fill="none" stroke={ink} strokeOpacity={pop.interpolate({ inputRange: [0, 1], outputRange: [0, 0.38] })} strokeWidth={G.w * 0.62} strokeLinecap="round"
            strokeDasharray="2 58" strokeDashoffset={flow.interpolate({ inputRange: [0, 1], outputRange: [60, 0] })} />
          <ACircle cx={NX} cy={NY} r={pop.interpolate({ inputRange: [0, 1], outputRange: [0, G.dotR] })} fill={dot} />
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top: '50%', marginTop: 44, alignItems: 'center', opacity: lift, transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [14, -8] }) }] }}>
        <Wordmark size={40} color={ink} />
        <Text style={{ fontFamily: F.monoMedium, fontSize: 10.5, letterSpacing: 2.2, color: sub, marginTop: 6, textTransform: 'uppercase' }}>Everything above you</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ wrap: { alignItems: 'center', justifyContent: 'center', zIndex: 100 } });
