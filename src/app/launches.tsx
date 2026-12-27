import React from 'react';
import { View } from 'react-native';
import { LaunchRow } from '@/components/SpaceRows';
import { BackBar, Empty, Item, Screen, Section, T, Toggle } from '@/components/ui';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { inSight } from '@/lib/launches';
import { useLaunches } from '@/store/space';
import { getSettings, setSettings, useSettings } from '@/store/settings';
import { useTheme } from '@/theme';

/** Every rocket launch on the list, those you might see from home first. */
export default function Launches() {
  const { observer } = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const now = useNow(60_000);
  const { list, at } = useLaunches(observer);
  const next = list.filter((l) => l.t > now - 600e3);
  const seen = observer ? next.filter((l) => inSight(l, observer)) : [];
  const dated = next.filter((l) => !seen.includes(l) && l.known !== 'month'), later = next.filter((l) => !seen.includes(l) && l.known === 'month');
  const old = Math.round((now - at) / 3600e3);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 6 }}>
          <T v="display">Rocket launches</T>
          {next.length ? <T v="body">{!observer ? 'Set your location to see which of these you might catch from home.' : seen.length ? `${seen.length} of the next ${next.length} might be in view from where you are.` : 'None of these pass close enough to see from where you are. A launch shows up to about 1,000 km away.'}</T> : null}
        </View>
        {!next.length ? <Empty icon="rocket-outline" title="No list yet" body="It loads the next time you are online." /> : null}
        {seen.length ? <Section label="From where you are">{seen.map((l) => <LaunchRow key={l.id} l={l} o={observer} />)}</Section> : null}
        <Section>
          <Item title="Tell me 20 minutes before" sub="Only for launches I might see" trailing={<Toggle label="Launch alerts" value={s.alerts.launches} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, launches: v } })} />} />
        </Section>
        {dated.length ? <Section label={seen.length ? 'Elsewhere' : 'Next up'}>{dated.map((l) => <LaunchRow key={l.id} l={l} o={observer} />)}</Section> : null}
        {later.length ? <Section label="No date yet">{later.map((l) => <LaunchRow key={l.id} l={l} o={observer} />)}</Section> : null}
        {next.length ? <T v="small">Launch data from The Space Devs, Launch Library 2{old >= 12 ? `, ${old} h ago` : ''}. Launch times often slip.</T> : null}
      </Screen>
    </View>
  );
}
