import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { PAGES, SECTIONS, type SectionId } from '@/components/settings/pages';
import { BackBar, Empty, Screen, T } from '@/components/ui';
import { useTheme } from '@/theme';

export default function SettingsSection() {
  const { section } = useLocalSearchParams<{ section: SectionId }>();
  const { c } = useTheme();
  const meta = SECTIONS.flatMap((g) => g.items).find((x) => x.id === section);
  const Page = section ? PAGES[section] : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Settings" />
      <Screen padTop={false}>
        {meta && Page ? (
          <>
            <View style={{ gap: 4 }}>
              <T v="title">{meta.title}</T>
              <T v="small">{meta.blurb}</T>
            </View>
            <Page />
          </>
        ) : <Empty icon="settings-outline" title="Not found" body="Go back to Settings." />}
      </Screen>
    </View>
  );
}
