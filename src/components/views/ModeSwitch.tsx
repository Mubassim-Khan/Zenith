import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Squish } from '@/components/glass';
import { tap } from '@/components/ui';
import { setSettings, useSettings } from '@/store/settings';
import { F, radius } from '@/theme';

const INK = '#EDE9E1', DIM = 'rgba(237,233,225,0.55)';
const SPRING = { damping: 22, stiffness: 260, mass: 0.7 };
const OPTIONS = [
  { id: 'map', label: 'Live map', icon: 'radio-outline' },
  { id: 'earth', label: 'Imagery', icon: 'earth' },
] as const;

/** The Earth tab's two views: what is flying over you right now, and satellite photos of the ground. */
export function ModeSwitch() {
  const s = useSettings();
  const [w, setW] = useState(0);
  const half = w / 2;
  const i = s.exploreMode === 'map' ? 0 : 1;
  const x = useSharedValue(0);
  useEffect(() => { x.set(withSpring(i * half, SPRING)); }, [i, half, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={styles.wrap} onLayout={(e) => setW(e.nativeEvent.layout.width - 6)} accessibilityRole="tablist">
      {w ? <Animated.View pointerEvents="none" style={[styles.pill, { width: half }, pill]} /> : null}
      {OPTIONS.map((o) => {
        const on = s.exploreMode === o.id;
        return (
          <Pressable key={o.id} style={styles.opt} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onPress={() => { if (!on) { tap(); setSettings({ exploreMode: o.id }); } }}>
            <Ionicons name={o.icon} size={13} color={on ? INK : DIM} />
            <Text numberOfLines={1} style={{ fontFamily: on ? F.sansSemi : F.sansMedium, fontSize: 13, color: on ? INK : DIM }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Folds the top panel down to its first row, so more of the map shows. */
export function FoldButton() {
  const s = useSettings();
  return (
    <Squish onPress={() => { tap(); setSettings({ topPanel: !s.topPanel }); }} hitSlop={8} scaleTo={0.85} style={styles.fold}
      accessibilityRole="button" accessibilityLabel={s.topPanel ? 'Hide the controls' : 'Show the controls'}>
      <Ionicons name={s.topPanel ? 'chevron-up' : 'chevron-down'} size={16} color={INK} />
    </Squish>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, flexDirection: 'row', padding: 3, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.28)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(237,233,225,0.14)' },
  pill: { position: 'absolute', top: 3, bottom: 3, left: 3, borderRadius: radius.pill, backgroundColor: 'rgba(237,233,225,0.18)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(237,233,225,0.4)' },
  opt: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 7 },
  fold: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(237,233,225,0.1)' },
});
