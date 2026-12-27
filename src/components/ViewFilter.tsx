import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { getSettings, setSettings, useSettings, type Settings } from '@/store/settings';
import { F, PALETTES } from '@/theme';
import { Glass, Squish } from './glass';

type Group = 'sky' | 'sats' | 'planes';
type Layers = Settings['layers'];

export const groupOn = (l: Layers, g: Group) => (g === 'sky' ? l.stars || l.planets : g === 'sats' ? l.sats : l.planes);

/** Toggle one of the three groups; any combination is allowed except all off. */
export function toggleGroup(l: Layers, g: Group): Layers | null {
  const on = groupOn(l, g);
  const others = (['sky', 'sats', 'planes'] as Group[]).filter((x) => x !== g).some((x) => groupOn(l, x));
  if (on && !others) return null; // keep at least one thing on screen
  if (g === 'sky') return { ...l, stars: !on, constellations: !on, planets: !on, milkyWay: !on, deepSky: on ? false : l.deepSky };
  if (g === 'sats') return { ...l, sats: !on };
  return { ...l, planes: !on };
}

const ITEMS: { g: Group; label: string; icon: React.ComponentProps<typeof Ionicons>['name']; color: keyof typeof PALETTES.night }[] = [
  { g: 'sky', label: 'Sky', icon: 'sparkles', color: 'star' },
  { g: 'sats', label: 'Satellites', icon: 'planet', color: 'sat' },
  { g: 'planes', label: 'Aircraft', icon: 'airplane', color: 'plane' },
];

function Segment({ on, label, icon, color, count, onPress }: { on: boolean; label: string; icon: any; color: string; count?: number; onPress: () => void }) {
  // a plain fade: no scale or spring, so toggling never jumps or bounces
  const lens = useAnimatedStyle(() => ({ opacity: withTiming(on ? 1 : 0, { duration: 140, easing: Easing.out(Easing.quad) }) }));
  return (
    <Squish onPress={onPress} scaleTo={0.92} style={styles.seg} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={`Show ${label}`}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.lens, lens]} />
      <Ionicons name={icon} size={14} color={on ? color : 'rgba(242,238,230,0.45)'} />
      <Text style={[styles.label, { color: on ? '#F2EEE6' : 'rgba(242,238,230,0.5)' }]}>{label}</Text>
      {count != null ? <Text style={[styles.count, { color: on ? 'rgba(242,238,230,0.75)' : 'rgba(242,238,230,0.35)' }]}>{count}</Text> : null}
    </Squish>
  );
}

/** Quick "what to show" filter: Sky / Satellites / Aircraft, any combination of 1–3. */
export function ViewFilter({ counts, red }: { counts?: Partial<Record<Group, number>>; red?: boolean }) {
  const s = useSettings();
  const p = red ? PALETTES.red : PALETTES.night;
  const press = (g: Group) => {
    const next = toggleGroup(getSettings().layers, g);
    if (!next) { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); return; }
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    setSettings({ layers: next });
  };
  return (
    <Glass scheme="dark" strong radius={22} style={styles.bar}>
      <View style={styles.row}>
        {ITEMS.map((it) => (
          <Segment key={it.g} on={groupOn(s.layers, it.g)} label={it.label} icon={it.icon} color={p[it.color] as string} count={counts?.[it.g]} onPress={() => press(it.g)} />
        ))}
      </View>
    </Glass>
  );
}

const styles = StyleSheet.create({
  bar: { alignSelf: 'center' },
  row: { flexDirection: 'row', padding: 4, gap: 2 },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 36, borderRadius: 18 },
  lens: { borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.13)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)' },
  label: { fontFamily: F.sansSemi, fontSize: 12.5 },
  count: { fontFamily: F.mono, fontSize: 11 },
});
