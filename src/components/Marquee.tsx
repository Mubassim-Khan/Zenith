import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useLoop } from '@/hooks/useLoop';

const SPEED = 32; // px per second: slow enough to read
const HOLD = 1600; // ms the start and the end stay still

/**
 * One line of text that never wraps or cuts off: when it is wider than its space it slides along to show the rest, pauses
 * at the end, and slides back. When it fits, it is plain text.
 */
export function Marquee({ children, style, containerStyle }: { children: string; style?: StyleProp<TextStyle>; containerStyle?: StyleProp<ViewStyle> }) {
  const [box, setBox] = useState(0);
  const [w, setW] = useState(0);
  const x = useSharedValue(0);
  const over = w > box + 1 && box > 0 ? w - box : 0;

  useEffect(() => { cancelAnimation(x); x.set(0); }, [over, children, x]);
  const run = (over / SPEED) * 1000;
  useLoop(x, over ? () => {
    x.set(0);
    return withRepeat(withSequence(
      withDelay(HOLD, withTiming(-over, { duration: run, easing: Easing.linear })),
      withDelay(HOLD, withTiming(0, { duration: Math.min(900, run / 2), easing: Easing.inOut(Easing.cubic) })),
    ), -1);
  } : null, [over, children]);

  const anim = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={[styles.box, containerStyle]} onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      {/* measures the full, unwrapped width */}
      <View style={styles.measure} pointerEvents="none">
        <Text style={style} numberOfLines={1} onLayout={(e) => setW(e.nativeEvent.layout.width)}>{children}</Text>
      </View>
      <Animated.View style={[styles.row, anim]}>
        <Text style={style} numberOfLines={1}>{children}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', flexShrink: 1, minWidth: 0 },
  measure: { position: 'absolute', opacity: 0, left: 0, top: 0, width: 4000, flexDirection: 'row', alignItems: 'flex-start' },
  row: { flexDirection: 'row', width: 4000 },
});
