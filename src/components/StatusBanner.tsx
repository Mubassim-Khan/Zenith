import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { useHealth } from '@/hooks/health';
import { alpha, radius, space, useTheme } from '@/theme';
import { Row, T, tap } from './ui';
import { Squish } from './glass';

/** One slim notice for the most important thing that is not working (and the ones behind it, counted). Nothing when all is well. */
export function StatusBanner() {
  const issues = useHealth();
  const { c } = useTheme();
  const top = issues[0];
  if (!top) return null;
  const col = top.level === 'warn' ? c.warn : c.text2;
  return (
    <Animated.View entering={FadeInUp.duration(300)} accessibilityRole="alert" accessibilityLabel={`${top.title}. ${top.body}`}
      style={{ borderRadius: radius.md, borderWidth: 1, borderColor: alpha(col, 0.4), backgroundColor: alpha(col, 0.08), padding: space.md }}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Ionicons name={top.key === 'offline' ? 'cloud-offline-outline' : 'alert-circle-outline'} size={20} color={col} style={{ marginTop: 1 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading" style={{ fontSize: 14.5 }}>{top.title}{issues.length > 1 ? `  ·  +${issues.length - 1} more` : ''}</T>
          <T v="small">{top.body}</T>
        </View>
        {top.retry ? <Squish onPress={() => { tap(); top.retry!(); }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Try again"><T v="label" color={c.accent}>Retry</T></Squish> : null}
      </Row>
    </Animated.View>
  );
}
