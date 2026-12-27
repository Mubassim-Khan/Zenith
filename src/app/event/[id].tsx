import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { BodyDot, openAR, openBody } from '@/components/kit';
import { SeenButton } from '@/components/SkyLog';
import { BackBar, Button, Empty, Item, Screen, Section, StatGrid, T, Tag } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { bodyMeta, bodyPositions } from '@/lib/astro';
import { fmtClock, fmtCountdown, fmtDay } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { cancelReminder, remindersSupported, scheduleAt } from '@/lib/reminders';
import { setSettings, useSettings } from '@/store/settings';
import { F, useTheme } from '@/theme';

const KIND_LABEL = { moon: 'Moon phase', conjunction: 'Conjunction', opposition: 'Opposition', elongation: 'Elongation', eclipse: 'Eclipse', season: 'Season', meteor: 'Meteor shower' } as const;

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useAstro();
  const t = useTracker();
  const now = useNow();
  const s = useSettings();
  const { c } = useTheme();
  const [msg, setMsg] = useState<string | null>(null);
  const e = a.calendar.find((x) => x.id === id);
  if (!e) return <View style={{ flex: 1, backgroundColor: c.bg }}><BackBar /><Screen padTop={false}><Empty icon="calendar-outline" title="Event not found" body="It may have passed already." /></Screen></View>;

  const where = t.observer && e.bodies.length ? bodyPositions(e.date, t.observer).filter((b) => e.bodies.includes(b.id)) : [];
  const reminderId = s.reminders[e.id];
  const secs = (e.date.getTime() - now) / 1000;
  // around the moment itself, and only for things that can be seen: a shower lasts the night, a conjunction the evening
  const span = { meteor: 30, conjunction: 24, eclipse: 3 }[e.kind as string];
  const seenNow = span != null && e.visibleHere !== false && Math.abs(secs) < span * 3600;
  const toggle = async () => {
    setMsg(null);
    if (reminderId) { await cancelReminder(reminderId); const r = { ...s.reminders }; delete r[e.id]; setSettings({ reminders: r }); return; }
    const nid = await scheduleAt(e.title, e.detail, e.date, 60);
    if (nid) setSettings({ reminders: { ...s.reminders, [e.id]: nid } });
    else setMsg(remindersSupported ? 'Could not schedule this. Allow notifications first, and pick an event more than an hour away.' : 'Reminders need the iOS or Android app.');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Tag label={KIND_LABEL[e.kind]} color={e.visibleHere === false ? c.text3 : c.accent} />
          <T v="display">{e.title}</T>
          <T v="label">{fmtDay(e.date.getTime())} · {fmtClock(e.date, s.hour12)}</T>
        </View>
        <Text style={{ fontFamily: F.serif, fontSize: 48, color: c.text, fontVariant: ['tabular-nums'] }}>{secs > 0 ? fmtCountdown(secs) : 'Now'}</Text>
        <T v="body">{e.detail}</T>
        {e.visibleHere === false ? <Tag label="Not well placed from your location" color={c.warn} /> : null}
        {where.length ? (
          <Section label="Where to look at that moment">
            {where.map((b) => (
              <Item key={b.id} leading={<BodyDot id={b.id} />} title={bodyMeta(b.id)!.name}
                sub={b.alt > 0 ? `${Math.round(b.alt)}° up in the ${cardinal(b.az)} · magnitude ${b.mag.toFixed(1)}` : 'Below your horizon then'} onPress={() => openBody(b.id)} />
            ))}
          </Section>
        ) : null}
        {where.length === 2 ? <StatGrid items={[{ label: 'Look', value: cardinal((where[0].az + where[1].az) / 2) }, { label: 'Height', value: `${Math.round((where[0].alt + where[1].alt) / 2)}°` }]} /> : null}
        {seenNow ? <SeenButton id={`event-${e.id}`} name={e.title} spot={where.find((b) => b.alt > 0) ?? null} /> : null}
        <Button title={reminderId ? 'Reminder set · tap to cancel' : 'Remind me an hour before'} icon={reminderId ? 'notifications' : 'notifications-outline'} kind="secondary" onPress={toggle} />
        {msg ? <T v="small" color={c.warn}>{msg}</T> : null}
        {where[0] && where[0].id !== 'sun' ? <Button title="Find it with the camera" icon="camera" onPress={() => openAR(`body-${where[0].id}`)} /> : null}
      </Screen>
    </View>
  );
}
