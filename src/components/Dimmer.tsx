import { usePathname } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { setSettings, useSettings } from '@/store/settings';
import { useTheme } from '@/theme';
import { Chip, Row } from './ui';

/** A dark veil over red and observing screens: phones at their lowest brightness are still far too bright at a dark site. */
export function Dimmer() {
  const { dim, observeTheme } = useSettings();
  const { mode } = useTheme();
  const path = usePathname();
  if (!dim || !(mode === 'red' || (path === '/observe' && observeTheme !== 'app'))) return null;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: dim, pointerEvents: 'none' }]} />;
}

const LEVELS = [{ v: 0, label: 'Off' }, { v: 0.35, label: 'Dim' }, { v: 0.6, label: 'Dimmer' }, { v: 0.75, label: 'Dimmest' }];
export function DimChips() {
  const { dim } = useSettings();
  return <Row gap={8} style={{ flexWrap: 'wrap' }}>{LEVELS.map((l) => <Chip key={l.v} label={l.label} active={dim === l.v} onPress={() => setSettings({ dim: l.v })} />)}</Row>;
}
