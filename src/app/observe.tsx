import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { EventItem, Glyph, BodyDot, openBody, UpcomingRow } from '@/components/kit';
import { BackBar, Chip, Item, Row, Screen, Section, T, Tag } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useTracker } from '@/hooks/tracker';
import { useWeather } from '@/hooks/weather';
import { useLightPollution } from '@/hooks/lightpollution';
import { bodyMeta, pointAltAz } from '@/lib/astro';
import { fmtClock } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { TARGETS } from '@/lib/targets';
import { cloudAt, nextClear, skyWord } from '@/lib/weather';
import { setSettings, useSettings } from '@/store/settings';
import { ForceTheme, space, useTheme } from '@/theme';

const GEAR = { eye: 'Naked eye', binoculars: 'Binoculars', telescope: 'Telescope' } as const;

/** Go-out mode: always red so eyes stay dark-adapted. What is up right now, what to point binoculars at, what is coming. */
export default function Observe() {
  const s = useSettings();
  const inner = <Inner />;
  // 'app' leaves the user's own theme alone; the other two pin this screen to red or the dark theme
  return s.observeTheme === 'app' ? inner : <ForceTheme mode={s.observeTheme === 'night' ? 'night' : 'red'}>{inner}</ForceTheme>;
}

function Inner() {
  const t = useTracker();
  const a = useAstro();
  const s = useSettings();
  const { c } = useTheme();
  const { weather } = useWeather();
  const lp = useLightPollution();
  const minute = Math.floor(t.now / 60000);

  const upNow = useMemo(() => a.bodies.filter((b) => b.id !== 'sun' && b.alt > 8 && (bodyMeta(b.id)?.nakedEye ?? false))
    .sort((x, y) => x.mag - y.mag).slice(0, 4), [a.bodies]);
  const soon = t.events.filter((e) => e.kind === 'sat' && e.visibility === 'visible' && e.endT > t.now && e.startT - t.now < 40 * 60e3).slice(0, 3);
  const targets = useMemo(() => (t.observer ? TARGETS.map((g) => ({ g, ...pointAltAz(g.ra, g.dec, new Date(minute * 60000), t.observer!) }))
    .filter((x) => x.alt > 20 && (lp.bortle == null || lp.bortle <= x.g.maxBortle)).sort((x, y) => y.alt - x.alt) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minute, t.observer?.lat, t.observer?.lon, lp.bortle]);
  const coming = a.calendar.filter((e) => e.date.getTime() > t.now && e.date.getTime() < t.now + 60 * 86400e3 && (e.kind === 'conjunction' || e.kind === 'meteor' || e.kind === 'eclipse')).slice(0, 6);

  const cloud = cloudAt(weather, t.now);
  const clear = cloud != null && cloud > 40 ? nextClear(weather, t.now, t.now + 18 * 3600e3) : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Tonight" />
      <Screen padTop={false}>
        <View style={{ gap: 6 }}>
          <T v="label">Observing mode</T>
          <T v="title">Go out</T>
          <T v="body">{cloud != null ? `${skyWord(cloud)} right now (${cloud}% cloud).${clear ? ` Clears around ${fmtClock(clear, s.hour12)}.` : ''}` : 'Let your eyes adjust for 15 minutes; this screen stays red so they do.'}</T>
        </View>

        <View style={{ gap: 6 }}>
          <T v="label">Screen look</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label="Red light" icon="eye-outline" active={s.observeTheme === 'red'} onPress={() => setSettings({ observeTheme: 'red' })} />
            <Chip label="Dark" icon="moon-outline" active={s.observeTheme === 'night'} onPress={() => setSettings({ observeTheme: 'night' })} />
            <Chip label="Match the app" icon="contrast-outline" active={s.observeTheme === 'app'} onPress={() => setSettings({ observeTheme: 'app' })} />
          </Row>
          <T v="small">{s.observeTheme === 'red' ? 'Red keeps your eyes dark-adapted so faint stars stay visible. Takes about 15 minutes outdoors to build up.' : s.observeTheme === 'night' ? 'Dark, but still bright enough to cost you some night vision.' : 'Uses your normal theme. A bright theme will reset your night vision.'}</T>
        </View>

        <Section label="Up right now">
          {soon.map((e) => <UpcomingRow key={e.key} e={e} now={t.now} hour12={s.hour12} />)}
          {upNow.map((b) => (
            <Item key={b.id} leading={<BodyDot id={b.id} />} title={b.name} sub={`${Math.round(b.alt)}° up in the ${cardinal(b.az)} · ${b.constellation}`}
              trailing={<T v="mono">{b.id === 'moon' ? `${Math.round(b.illum * 100)}%` : `mag ${b.mag.toFixed(1)}`}</T>} onPress={() => openBody(b.id)} />
          ))}
          {!soon.length && !upNow.length ? <Item title="Nothing bright up right now" sub="Check the targets below." /> : null}
        </Section>

        <Section label="For binoculars and telescopes">
          {targets.length ? targets.slice(0, 8).map(({ g, alt, az }) => (
            <Item key={g.id} leading={<Glyph kind="star" />} title={g.name} sub={`${g.kind} · mag ${g.mag} · ${g.tip}`}
              trailing={<View style={{ alignItems: 'flex-end', gap: 4 }}><T v="mono">{Math.round(alt)}° {cardinal(az)}</T><Tag label={GEAR[g.gear]} /></View>} />
          )) : <Item title="No showpieces you can see right now" sub={lp.bortle && lp.bortle >= 7 ? `Light pollution here (Bortle ${lp.bortle}) hides most deep-sky objects. Bright clusters and double stars still work when they are up.` : 'They rise through the night; open this again later.'} />}
        </Section>

        {coming.length ? (
          <Section label="Coming up near you" action="Almanac" onAction={() => router.push('/(tabs)/almanac')}>
            {coming.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}
