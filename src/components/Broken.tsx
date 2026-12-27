import type { ErrorBoundaryProps } from 'expo-router';
import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { reportError } from '@/lib/report';
import { PALETTES } from '@/palettes';

/** Shown instead of a blank screen when a screen fails to draw. It stands outside the theme, which may be what failed. */
export function Broken({ error, retry }: ErrorBoundaryProps) {
  const c = PALETTES.night;
  useEffect(() => { reportError(error); }, [error]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center', padding: 28, gap: 14 }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 28 }}>Something went wrong here</Text>
      <Text style={{ color: c.text2, fontSize: 16, lineHeight: 23 }}>Your sky log and settings are safe. Try again, and if it keeps happening, close the app and open it once more.</Text>
      <Pressable onPress={() => { retry(); }} accessibilityRole="button" style={{ alignSelf: 'flex-start', backgroundColor: c.accent, borderRadius: 14, paddingHorizontal: 22, paddingVertical: 14, marginTop: 8 }}>
        <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '600' }}>Try again</Text>
      </Pressable>
    </View>
  );
}
