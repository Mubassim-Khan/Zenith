import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { EventItem } from '@/components/kit';
import { monthName, sightingName } from '@/components/ShareCard';
import { openShare } from '@/components/SkyLog';
import { BackBar, Button, Empty, IconButton, Item, Row, Screen, Section, StatGrid, T } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { fmtClock, fmtDay } from '@/lib/format';
import { monthOf, recap, shiftMonth } from '@/lib/passport';
import { useLog } from '@/store/log';
import { useLostNights } from '@/store/nights';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme';

/** One month: how often you went out, the best of it, and what is coming next. */
export default function RecapScreen() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  const log = useLog(), lost = useLostNights(), s = useSettings(), a = useAstro();
  const { c } = useTheme();
  const [now] = useState(Date.now);
  const current = monthOf(now), first = log.length ? monthOf(log[0].t) : current;
  const [m, setM] = useState(month && /^\d{4}-\d{2}$/.test(month) ? month : current);
  const r = useMemo(() => recap(log, m, lost), [log, m, lost]);
  const coming = a.calendar.filter((e) => e.date.getTime() > now && e.visibleHere !== false && (e.kind === 'meteor' || e.kind === 'eclipse' || e.kind === 'conjunction' || e.kind === 'opposition')).slice(0, 4);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 4 }}><T v="label">Your sky in</T><T v="title" numberOfLines={1} adjustsFontSizeToFit>{monthName(m)}</T></View>
          <Row gap={8}>
            <View style={{ opacity: m > first ? 1 : 0.3 }}><IconButton name="chevron-back" label="Month before" onPress={() => { if (m > first) setM(shiftMonth(m, -1)); }} /></View>
            <View style={{ opacity: m < current ? 1 : 0.3 }}><IconButton name="chevron-forward" label="Month after" onPress={() => { if (m < current) setM(shiftMonth(m, 1)); }} /></View>
          </Row>
        </Row>
        {r.sightings ? (
          <>
            <StatGrid items={[
              { label: 'Nights out', value: String(r.nights), color: c.accent },
              { label: 'Things seen', value: String(r.sightings) },
              { label: 'For the first time', value: String(r.fresh.length) },
              { label: 'Longest run', value: String(r.run), unit: r.run === 1 ? 'night' : 'nights' },
            ]} />
            {r.best ? <Section label="Best sighting"><Item icon="star-outline" iconColor={c.accent} title={sightingName(r.best)} sub={`${fmtDay(r.best.t)}, ${fmtClock(r.best.t, s.hour12)}`} onPress={() => openShare({ id: r.best!.id })} /></Section> : null}
            {r.fresh.length ? <T v="body">New in your passport: {r.fresh.join(', ')}.</T> : null}
            {r.top ? <T v="body">You saw {r.top.name} most: {r.top.n} times.</T> : null}
            {r.lost ? <T v="small">{r.lost === 1 ? 'One night was' : `${r.lost} nights were`} lost to cloud or storms. Those don’t count against you.</T> : null}
            <Button title="Share this month" icon="share-outline" onPress={() => openShare({ month: m })} />
          </>
        ) : <Empty icon="moon-outline" title={m === current ? 'Nothing yet this month' : 'A month off'} body={m === current ? 'The next thing you log will start it.' : 'You logged nothing in this month.'} />}
        {m === current || m === shiftMonth(current, -1) ? coming.length ? <Section label="Coming next">{coming.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}</Section> : null : null}
      </Screen>
    </View>
  );
}
