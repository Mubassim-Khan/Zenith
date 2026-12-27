import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { launchWhen } from '@/components/SpaceRows';
import { SeenButton } from '@/components/SkyLog';
import { BackBar, Button, Empty, Screen, Section, StatGrid, T, Tag } from '@/components/ui';
import { useConditions } from '@/hooks/conditions';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { fmtCountdown, fmtDist } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { inSight, sightOf, timed } from '@/lib/launches';
import { cancelReminder, remindersSupported, scheduleAt } from '@/lib/reminders';
import { outlookAt } from '@/lib/weather';
import { useLaunches } from '@/store/space';
import { setSettings, useSettings } from '@/store/settings';
import { F, useTheme } from '@/theme';

const STATUS = { go: 'Go for launch', unsure: 'To be confirmed', hold: 'On hold', flying: 'In flight' } as const;

export default function LaunchDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { observer } = useTracker();
  const { weather } = useConditions();
  const s = useSettings();
  const { c } = useTheme();
  const now = useNow();
  const [msg, setMsg] = useState<string | null>(null);
  const l = useLaunches(observer).list.find((x) => x.id === id);
  if (!l) return <View style={{ flex: 1, backgroundColor: c.bg }}><BackBar /><Screen padTop={false}><Empty icon="rocket-outline" title="Launch not found" body="It may have flown already." /></Screen></View>;
  const g = observer ? sightOf(l, observer) : null, may = !!observer && inSight(l, observer);
  const sky = may ? outlookAt(weather, l.t) : null;
  const key = `launch-${l.id}`, set = s.reminders[key];
  const toggle = async () => {
    setMsg(null);
    if (set) { await cancelReminder(set); const r = { ...s.reminders }; delete r[key]; setSettings({ reminders: r }); return; }
    const nid = await scheduleAt(`${l.rocket} launches soon`, `${l.mission || l.place}. ${may && g ? g.text : 'Watch it live online.'}`, new Date(l.t), 20);
    if (nid) setSettings({ reminders: { ...s.reminders, [key]: nid } });
    else setMsg(remindersSupported ? 'Could not schedule this. Allow notifications first, and pick a launch more than 20 minutes away.' : 'Reminders need the iOS or Android app.');
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Tag label={STATUS[l.status]} color={l.status === 'go' || l.status === 'flying' ? c.good : c.warn} />
          <T v="display">{l.rocket}</T>
          <T v="label">{launchWhen(l, s.hour12)}</T>
        </View>
        {l.known === 'minute' && l.status !== 'hold' ? <Text style={{ fontFamily: F.serif, fontSize: 48, color: c.text, fontVariant: ['tabular-nums'] }}>{l.t > now ? fmtCountdown((l.t - now) / 1000) : 'Now'}</Text> : null}
        {g ? (
          <View style={{ gap: 6 }}>
            <T v="heading" color={g.chance === 'no' ? undefined : c.accent}>{!timed(l) ? 'Too early to say if you could see it' : g.chance === 'good' ? 'You have a good chance of seeing it' : g.chance === 'maybe' ? 'You might see it' : 'Not visible from where you are'}</T>
            {timed(l) ? <T v="body">{g.text}{sky && sky.level !== 'clear' ? ` ${sky.text}` : ''}</T> : null}
            {may ? <T v="small">Which way it turns after lift-off is not published here, so this is a guess from the distance and the light.</T> : null}
          </View>
        ) : null}
        <StatGrid items={[
          ...(g ? [{ label: 'From you', value: fmtDist(g.km, s.units) }, { label: 'Direction', value: cardinal(g.dir) }] : []),
          { label: 'Pad', value: l.pad.replace(/^Space Launch Complex /, 'SLC-').replace(/^Launch Complex /, 'LC-') || '—' }, { label: 'Your sky then', value: !timed(l) || !g ? '—' : g.light === 'day' ? 'Daylight' : g.light === 'twilight' ? 'Twilight' : 'Dark' },
        ]} />
        {l.mission || l.what ? <Section label={l.mission || 'Mission'}><View style={{ padding: 16, gap: 6 }}><T v="body">{l.what || 'No details published.'}</T><T v="small">{l.place}</T></View></Section> : null}
        {may && l.t < now && now - l.t < 3 * 3600e3 ? <SeenButton id={`event-launch-${l.id}`} name={`${l.rocket} launch`} spot={g ? { az: g.dir, alt: 10 } : null} /> : null}
        {l.known === 'minute' ? <Button title={set ? 'Reminder set · tap to cancel' : 'Remind me 20 minutes before'} icon={set ? 'notifications' : 'notifications-outline'} kind="secondary" onPress={toggle} /> : null}
        {msg ? <T v="small" color={c.warn}>{msg}</T> : null}
        <T v="small">Launch data from The Space Devs. Launch times often slip, so check again on the day.</T>
      </Screen>
    </View>
  );
}
