import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, Squish } from '@/components/glass';
import { useBoot } from '@/lib/boot';
import { tap } from '@/components/ui';
import { F, useTheme } from '@/theme';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
const META: Record<string, { label: string; on: Icon; off: Icon }> = {
  index: { label: 'Tonight', on: 'moon', off: 'moon-outline' },
  sky: { label: 'Sky', on: 'sparkles', off: 'sparkles-outline' },
  camera: { label: 'Look', on: 'camera', off: 'camera' },
  earth: { label: 'Earth', on: 'earth', off: 'earth-outline' },
  almanac: { label: 'Almanac', on: 'book', off: 'book-outline' },
};

const BAR_H = 64, INSET = 4;
// Liquid lens: the edge moving in the direction of travel is stiffer than the trailing edge, so the lens stretches
// toward the new tab and then settles. Both are close to critically damped: it flows, it does not bounce.
const LEAD = { damping: 34, stiffness: 380, mass: 0.7 };
const TRAIL = { damping: 26, stiffness: 170, mass: 0.9 };
const GRAB = { damping: 24, stiffness: 420, mass: 0.6 };

/**
 * One tab. Its filled/coloured look is a second layer whose opacity follows how close the lens is, so the icon and the
 * glass are driven by the same shared values and always move as one gesture (no separate "icon first, glass later").
 */
function TabItem({ i, slot, L, R, meta, c, onGrab, onPress }: {
  i: number; slot: number; L: SharedValue<number>; R: SharedValue<number>; meta: { label: string; on: Icon; off: Icon };
  c: ReturnType<typeof useTheme>['c']; onGrab: (down: boolean) => void; onPress: () => void;
}) {
  const near = useDerivedValue(() => Math.max(0, 1 - Math.abs((L.value + R.value) / 2 - (i + 0.5) * slot) / Math.max(1, slot)));
  const onStyle = useAnimatedStyle(() => ({ opacity: near.value, transform: [{ translateY: -1.5 * near.value }, { scale: 0.94 + 0.08 * near.value }] }));
  const offStyle = useAnimatedStyle(() => ({ opacity: 1 - near.value }));
  return (
    <Pressable style={styles.item} onPressIn={() => onGrab(true)} onPressOut={() => onGrab(false)} onPress={onPress} accessibilityRole="tab" accessibilityLabel={meta.label}>
      <Animated.View pointerEvents="none" style={[styles.layer, offStyle]}>
        <Ionicons name={meta.off} size={21} color={c.text3} />
        <Text style={{ fontFamily: F.sansMedium, fontSize: 10.5, color: c.text3 }} numberOfLines={1}>{meta.label}</Text>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.layer, onStyle]}>
        <Ionicons name={meta.on} size={21} color={c.text} />
        <Text style={{ fontFamily: F.sansSemi, fontSize: 10.5, color: c.text }} numberOfLines={1}>{meta.label}</Text>
      </Animated.View>
    </Pressable>
  );
}

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const n = state.routes.length;
  const slot = w / Math.max(1, n);
  const L = useSharedValue(0), R = useSharedValue(0), grab = useSharedValue(0);
  const at = useRef(state.index); // the tab the lens is heading for
  const ready = useRef(false);
  const lastW = useRef(0);

  const edges = (i: number) => [i * slot + INSET, (i + 1) * slot - INSET] as const;

  const moveLens = (index: number) => {
    const [l, r] = edges(index);
    const right = index > at.current;
    L.value = withSpring(l, right ? TRAIL : LEAD);
    R.value = withSpring(r, right ? LEAD : TRAIL);
    at.current = index;
  };

  // follow route changes that did not come from a tap (deep links, router.navigate, back)
  useEffect(() => {
    if (!w) return;
    if (ready.current && lastW.current === w) { if (at.current !== state.index) moveLens(state.index); return; }
    // first layout, or the bar was resized (rotation, window change): snap the lens onto its tab
    lastW.current = w;
    const [l, r] = edges(state.index); L.value = l; R.value = r; ready.current = true; at.current = state.index;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index, w]);

  const lensStyle = useAnimatedStyle(() => ({
    left: L.value, width: Math.max(0, R.value - L.value),
    transform: [{ scale: 1 + grab.value * 0.05 }],
  }));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) }]}>
      <Glass strong vivid radius={BAR_H / 2} style={[styles.bar, Platform.OS !== 'android' && styles.shadow]}>
        <View style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)} pointerEvents="none" />
        {w ? (
          <Animated.View pointerEvents="none" style={[styles.lens, lensStyle]}>
            <Glass radius={(BAR_H - INSET * 2) / 2} tint={c.lens} style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}
        {state.routes.map((route, i) => {
          const m = META[route.name];
          if (!m) return null;
          if (route.name === 'camera') {
            return (
              <View key={route.key} style={styles.item}>
                <Squish onPress={() => { tap(); router.push('/ar'); }} scaleTo={0.86} accessibilityLabel="Open camera sky guide"
                  style={[styles.look, { backgroundColor: c.accent, shadowColor: c.accent }]}>
                  <Ionicons name="camera" size={22} color={c.onAccent} />
                </Squish>
              </View>
            );
          }
          return (
            <TabItem key={route.key} i={i} slot={slot} L={L} R={R} meta={m} c={c}
              // pressing the tab you are already on lets the lens "swell" under the finger
              onGrab={(down) => { if (state.index === i) grab.value = down ? withTiming(1, { duration: 90 }) : withSpring(0, GRAB); }}
              onPress={() => {
                tap();
                if (state.index === i) return;
                // start the lens now, then switch screens on the next frame: mounting a heavy screen (sky canvas, map)
                // blocks the JS thread, and the lens spring must already be running on the UI thread by then
                moveLens(i);
                requestAnimationFrame(() => navigateToTab(route.key));
              }} />
          );
        })}
      </Glass>
    </View>
  );
}

export default function TabsLayout() {
  const { c } = useTheme();
  const { introDone } = useBoot();
  return (
    // Sky is mounted at launch (behind the intro animation) so the first visit is instant. Earth (a whole web page with a map in
    // it) and Almanac wait for their first visit: most launches never open them. freezeOnBlur stops hidden tabs re-rendering; it
    // is switched on only once the intro is done, because a tab frozen at mount would not render at all.
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, lazy: true, freezeOnBlur: introDone, sceneStyle: { backgroundColor: c.bg } }}>
      {/* five slots, camera exactly in the middle. Map and imagery share the Earth tab; Settings is the gear on Tonight and Almanac */}
      <Tabs.Screen name="index" />
      <Tabs.Screen name="sky" options={{ lazy: false }} />
      <Tabs.Screen name="camera" />
      <Tabs.Screen name="earth" />
      <Tabs.Screen name="almanac" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 18, right: 18, alignItems: 'center' },
  bar: { height: BAR_H, flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 560 },
  shadow: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 10 } },
  lens: { position: 'absolute', top: INSET, height: BAR_H - INSET * 2 },
  item: { flex: 1, height: BAR_H, alignItems: 'center', justifyContent: 'center', gap: 2 },
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2 },
  look: { width: 52, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
});
