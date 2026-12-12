import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { openAR, openObject } from '@/components/kit';
import { SeenButton } from '@/components/SkyLog';
import { SatFacts } from '@/components/SatFacts';
import { SkyChart } from '@/components/SkyChart';
import { BackBar, Button, Empty, Item, Row, Screen, Section, StatGrid, T, Tag } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { cardinal } from '@/lib/geo';
import { fmtClock, fmtCountdown, fmtDay, fmtDuration } from '@/lib/format';
import { passQuality, trajectory, visibilityLabel } from '@/lib/orbit';
import { cancelReminder, remindersSupported, scheduleReminder } from '@/lib/reminders';
import { classify, typeMeta } from '@/lib/satinfo';
import type { IconName } from '@/components/ui';
import { setSettings, useSettings } from '@/store/settings';
import { F, space, useTheme } from '@/theme';

export default function PassDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const [msg, setMsg] = useState<string | null>(null);
  const p = t.passes.find((x) => x.id === id);
  const def = p ? t.satDefs.get(p.norad) : undefined;
  const path = useMemo(() => (p && def && t.observer ? trajectory(def, p.riseT, (p.setT - p.riseT) / 1000, 10, t.observer) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p?.id, def, t.observer?.lat, t.observer?.lon]);

  if (!p) return <View style={{ flex: 1, backgroundColor: c.bg }}><BackBar /><Screen padTop={false}><Empty icon="time-outline" title="Pass has ended" body="Open the Almanac for a fresh list." /></Screen></View>;

  const type = def ? typeMeta(classify(def.name, def.group)) : null;
  const tone = { visible: c.good, daylight: c.warn, eclipsed: c.text3 }[p.visibility];
  const reminderId = s.reminders[p.id];
  const start = p.visFrom ?? p.riseT;
  const live = p.riseT <= t.now && p.setT >= t.now;
  const visSecs = p.visFrom != null && p.visTo != null ? (p.visTo - p.visFrom) / 1000 : 0;
  const verdictText = p.visibility === 'visible'
    ? visSecs < 30
      ? `Only briefly visible around ${fmtClock(p.visFrom!, s.hour12, true)}: for most of this pass it is in Earth’s shadow or too low.`
      : `Clearly visible ${fmtClock(p.visFrom!, s.hour12, true)}–${fmtClock(p.visTo!, s.hour12, true)} (${fmtDuration(visSecs)}): sunlit against a dark sky.`
    : p.visibility === 'daylight' ? 'This pass is in daylight: it’s up there, but the bright sky hides it.'
      : 'It passes after dark but inside Earth’s shadow, so it can’t reflect any sunlight.';

  const toggle = async () => {
    setMsg(null);
    if (reminderId) { await cancelReminder(reminderId); const n = { ...s.reminders }; delete n[p.id]; setSettings({ reminders: n }); return; }
    const nid = await scheduleReminder(p, s.reminderMinutes);
    if (nid) setSettings({ reminders: { ...s.reminders, [p.id]: nid } });
    else setMsg(remindersSupported ? 'Couldn’t schedule: allow notifications, and the pass must be a few minutes away.' : 'Reminders need the iOS or Android app.');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}><Tag label={visibilityLabel[p.visibility]} color={tone} solid={p.visibility === 'visible'} />{type ? <Tag label={type.one} icon={type.icon as IconName} color={c.sat} /> : null}<T v="label">{'★'.repeat(passQuality(p))}{'☆'.repeat(5 - passQuality(p))}</T></Row>
          <T v="display" numberOfLines={1} adjustsFontSizeToFit>{p.name}</T>
          <T v="label">{fmtDay(p.riseT)}</T>
        </View>
        <Text style={{ fontFamily: F.serif, fontSize: 52, color: live ? c.good : c.text, fontVariant: ['tabular-nums'] }}>{live ? 'Now' : fmtCountdown((start - t.now) / 1000)}</Text>
        <T v="body">{verdictText}</T>

        <View style={{ alignItems: 'center' }}>
          <SkyChart size={Math.min(width - space.lg * 2, 380)} objects={[]} trail={path} minEl={s.minElev} />
          <T v="small" style={{ marginTop: 6 }}>Path across your sky; the arrow shows its direction of travel</T>
        </View>

        <Section label="Timeline">
          <Item title="Rises" sub={`${cardinal(p.riseAz)} · ${Math.round(p.riseAz)}°`} trailing={<T v="mono">{fmtClock(p.riseT, s.hour12, true)}</T>} />
          <Item title="Highest" sub={`${Math.round(p.peakEl)}° up in the ${cardinal(p.peakAz)}`} trailing={<T v="mono">{fmtClock(p.peakT, s.hour12, true)}</T>} />
          <Item title="Sets" sub={`${cardinal(p.setAz)} · ${Math.round(p.setAz)}°`} trailing={<T v="mono">{fmtClock(p.setT, s.hour12, true)}</T>} />
        </Section>
        <StatGrid items={[{ label: 'Duration', value: fmtDuration((p.setT - p.riseT) / 1000) }, { label: 'Travels', value: `${cardinal(p.riseAz)} → ${cardinal(p.setAz)}` }]} />

        {p.riseT <= t.now ? <SeenButton id={p.id} name={p.name} /> : null}
        <Button title="Guide me with the camera" icon="camera" onPress={() => openAR(`sat-${p.norad}`)} />
        <Button title={reminderId ? 'Reminder set · tap to cancel' : `Remind me ${s.reminderMinutes} min before`} icon={reminderId ? 'notifications' : 'notifications-outline'} kind="secondary" onPress={toggle} />
        {msg ? <T v="small" color={c.warn}>{msg}</T> : null}
        {def && type ? <SatFacts def={def} purpose={type.purpose} watched={s.watch.includes(p.norad)} /> : null}
        <Item title="Where it is right now" sub="Live position, orbit and next passes" icon="planet-outline" onPress={() => openObject(`sat-${p.norad}`)} />
      </Screen>
    </View>
  );
}
