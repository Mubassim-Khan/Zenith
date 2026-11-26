import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass, Squish } from '@/components/glass';
import { tap } from '@/components/ui';
import { F, useTheme } from '@/theme';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
const META: Record<string, { label: string; on: Icon; off: Icon }> = {
  index: { label: 'Tonight', on: 'moon', off: 'moon-outline' },
  sky: { label: 'Sky', on: 'sparkles', off: 'sparkles-outline' },
  camera: { label: 'Look', on: 'scan', off: 'scan' },
  map: { label: 'Map', on: 'globe', off: 'globe-outline' },
  almanac: { label: 'Almanac', on: 'book', off: 'book-outline' },
};

const BAR_H = 64, INSET = 6;
// Liquid lens: the edge moving in the direction of travel is stiffer than the trailing edge,
// so the lens stretches toward the new tab and then settles like a droplet.
const LEAD = { damping: 22, stiffness: 420, mass: 0.7 };
const TRAIL = { damping: 18, stiffness: 160, mass: 0.9 };
const SOFT = { damping: 20, stiffness: 220 };

function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const n = state.routes.length;
  const slot = w / Math.max(1, n);
  const L = useSharedValue(0), R = useSharedValue(0), squash = useSharedValue(1);
  const prev = useRef(state.index);
  const ready = useRef(false);

  const edges = (i: number) => [i * slot + INSET, (i + 1) * slot - INSET] as const;

  // follow the active tab
  useEffect(() => {
    if (!w) return;
    const [l, r] = edges(state.index);
    if (!ready.current) { L.value = l; R.value = r; ready.current = true; prev.current = state.index; return; }
    const right = state.index > prev.current;
    L.value = withSpring(l, right ? TRAIL : LEAD);
    R.value = withSpring(r, right ? LEAD : TRAIL);
    squash.value = withSequence(withSpring(0.86, { damping: 30, stiffness: 600 }), withSpring(1, { damping: 10, stiffness: 220 }));
    prev.current = state.index;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.index, w]);

  /** lean the lens part-way toward a hovered / pressed tab ("smart hover") */
  const lean = (i: number | null) => {
    if (!w) return;
    const [l0, r0] = edges(state.index);
    if (i === null || i === state.index) { L.value = withSpring(l0, SOFT); R.value = withSpring(r0, SOFT); return; }
    const [l1, r1] = edges(i);
    const k = 0.22;
    if (i > state.index) { R.value = withSpring(r0 + (r1 - r0) * k, SOFT); L.value = withSpring(l0 + (l1 - l0) * k * 0.4, SOFT); }
    else { L.value = withSpring(l0 + (l1 - l0) * k, SOFT); R.value = withSpring(r0 + (r1 - r0) * k * 0.4, SOFT); }
  };

  const lensStyle = useAnimatedStyle(() => ({ left: L.value, width: Math.max(0, R.value - L.value), transform: [{ scaleY: squash.value }] }));

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) }]}>
      <Glass strong radius={BAR_H / 2} style={[styles.bar, Platform.OS !== 'android' && styles.shadow]}>
        <View style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)} pointerEvents="none" />
        {w ? (
          <Animated.View pointerEvents="none" style={[styles.lens, lensStyle]}>
            <Glass radius={(BAR_H - INSET * 2) / 2} tint={c.lens} style={StyleSheet.absoluteFill} />
          </Animated.View>
        ) : null}
        {state.routes.map((route, i) => {
          const m = META[route.name];
          if (!m) return null;
          const focused = state.index === i;
          if (route.name === 'camera') {
            return (
              <View key={route.key} style={styles.item}>
                <Squish onPress={() => { tap(); router.push('/ar'); }} scaleTo={0.86} accessibilityLabel="Open camera sky guide"
                  style={[styles.look, { backgroundColor: c.accent, shadowColor: c.accent }]}>
                  <Ionicons name="scan" size={21} color={c.onAccent} />
                </Squish>
              </View>
            );
          }
          return (
            <Pressable key={route.key} style={styles.item}
              onHoverIn={() => lean(i)} onHoverOut={() => lean(null)}
              onPressIn={() => { lean(i); if (focused) squash.value = withSequence(withSpring(0.9, { damping: 30, stiffness: 600 }), withSpring(1, { damping: 9, stiffness: 240 })); }}
              onPressOut={() => { if (focused) lean(null); }}
              onPress={() => { tap(); if (!focused) navigateToTab(route.key); }}>
              <Ionicons name={focused ? m.on : m.off} size={21} color={focused ? c.text : c.text3} />
              <Text style={{ fontFamily: focused ? F.sansSemi : F.sansMedium, fontSize: 10.5, color: focused ? c.text : c.text3 }}>{m.label}</Text>
            </Pressable>
          );
        })}
      </Glass>
    </View>
  );
}

export default function TabsLayout() {
  const { c } = useTheme();
  return (
    <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="sky" />
      <Tabs.Screen name="camera" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="almanac" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 14, right: 14 },
  bar: { height: BAR_H, flexDirection: 'row', alignItems: 'center' },
  shadow: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 22, shadowOffset: { width: 0, height: 10 } },
  lens: { position: 'absolute', top: INSET, height: BAR_H - INSET * 2 },
  item: { flex: 1, height: BAR_H, alignItems: 'center', justifyContent: 'center', gap: 2 },
  look: { width: 48, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
});
