import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Logo, Wordmark } from '@/components/Logo';
import { SECTIONS, type SectionId } from '@/components/settings/pages';
import { BackBar, Header, Item, Screen, Section, T } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { GROUPS } from '@/lib/tle';
import { CURRENT_BUILD, CURRENT_VERSION } from '@/lib/updater';
import { useSettings, type Settings } from '@/store/settings';
import { space, useTheme } from '@/theme';

const open = (section: SectionId) => router.push({ pathname: '/settings/[section]', params: { section } });

/** One line under each category, so you can see the current choices without opening it. */
function summary(id: SectionId, s: Settings, t: ReturnType<typeof useTracker>): string {
  switch (id) {
    case 'appearance': return { system: 'Automatic', night: 'Night', day: 'Day', red: 'Red (night vision)' }[s.theme];
    case 'location': return s.manualLocation ? `Manual · ${s.manualLocation.lat.toFixed(2)}, ${s.manualLocation.lon.toFixed(2)}` : 'From GPS';
    case 'satellites': return `${s.groups.map((g) => GROUPS.find((x) => x.id === g)?.label).filter(Boolean).join(', ')} · above ${s.minElev}°`;
    case 'map': return `${s.mapScope === 'world' ? 'Satellites and aircraft worldwide' : s.mapScope === 'street' ? 'Your streets in 3D' : 'Only near me'}${s.mapSatTypes.length ? ` · ${s.mapSatTypes.length} types` : ''}`;
    case 'aircraft': return s.planesOn ? `On · ${s.planeRadiusNm} nm${t.planeSource ? ` · ${t.planeSource}` : ''}` : 'Off';
    case 'notifications': {
      const n = s.watch.length + Object.keys(s.reminders).length;
      const auto = [s.alerts.overhead && 'overhead', s.alerts.visible && 'visible'].filter(Boolean).join(' + ');
      return [n ? `${s.watch.length} watched` : 'No satellites watched', auto ? `${auto} automatic` : null, `${s.reminderMinutes} min ahead`].filter(Boolean).join(' · ');
    }
    case 'camera': return `${{ responsive: 'Quick', balanced: 'Balanced', steady: 'Steady' }[s.gyroSmoothing]} smoothing · ${s.fov}° field`;
    case 'units': return `${s.units === 'metric' ? 'Kilometres' : 'Miles'} · ${s.hour12 ? '12-hour' : '24-hour'}`;
    case 'data': return CURRENT_BUILD > 0 ? `Version ${CURRENT_VERSION}` : 'Development build';
  }
}

export default function SettingsHome() {
  const s = useSettings();
  const t = useTracker();
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <Header eyebrow="Zenith" title="Settings" />
        {SECTIONS.map((g) => (
          <Section key={g.label} label={g.label}>
            {g.items.map((it) => (
              <Item key={it.id} icon={it.icon} iconColor={it.tint?.(c)} title={it.title} sub={summary(it.id, s, t)} onPress={() => open(it.id)} />
            ))}
          </Section>
        ))}
        <View style={{ alignItems: 'center', gap: 6, paddingTop: space.lg }}>
          <Logo size={56} ink={c.text} dot={c.accent} />
          <Wordmark size={22} color={c.text} />
          <T v="small" style={{ textAlign: 'center' }}>{CURRENT_BUILD > 0 ? `Version ${CURRENT_VERSION}` : 'Development build'}</T>
        </View>
      </Screen>
    </View>
  );
}
