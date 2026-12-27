import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DimChips } from '@/components/Dimmer';
import { NightVision } from '@/components/NightVision';
import { EventItem, Glyph, BodyDot, openAR, openBody, UpcomingRow } from '@/components/kit';
import { BackBar, Button, Card, Chip, Item, Row, Screen, Section, T, Tag } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { useConditions } from '@/hooks/conditions';
import { bodyMeta, pointAltAz } from '@/lib/astro';
import { fmtClock } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { TARGETS } from '@/lib/targets';
import { cloudAt, nextClear, skyWord, stormBetween } from '@/lib/weather';
import { lightWord } from '@/lib/skylight';
import { setSettings, useSettings } from '@/store/settings';
import { ForceTheme, useTheme } from '@/theme';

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
  const now = useNow(15_000);
  const a = useAstro();
  const s = useSettings();
  const { c } = useTheme();
  const { weather, bortle, outlook, faintest } = useConditions();
  const lp = { bortle };
  const minute = Math.floor(now / 60000);

  const upNow = useMemo(() => a.bodies.filter((b) => b.id !== 'sun' && b.alt > 8 && (bodyMeta(b.id)?.nakedEye ?? false))
    .sort((x, y) => x.mag - y.mag).slice(0, 4), [a.bodies]);
  const soon = t.events.filter((e) => e.kind === 'sat' && e.visibility === 'visible' && e.endT > now && e.startT - now < 40 * 60e3).slice(0, 3);
  const targets = useMemo(() => (t.observer ? TARGETS.map((g) => ({ g, ...pointAltAz(g.ra, g.dec, new Date(minute * 60000), t.observer!) }))
    .filter((x) => x.alt > 20 && (lp.bortle == null || lp.bortle <= x.g.maxBortle)).sort((x, y) => y.alt - x.alt) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [minute, t.observer?.lat, t.observer?.lon, lp.bortle]);
  const coming = a.calendar.filter((e) => e.date.getTime() > now && e.date.getTime() < now + 60 * 86400e3 && (e.kind === 'conjunction' || e.kind === 'meteor' || e.kind === 'eclipse')).slice(0, 6);

  const cloud = cloudAt(weather, now);
  const clear = cloud != null && cloud > 40 ? nextClear(weather, now, now + 18 * 3600e3) : null;

  const storm = stormBetween(weather, now, now + 3 * 3600e3);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Tonight" />
      <Screen padTop={false}>
        <View style={{ gap: 6 }}>
          <T v="label">Observing mode</T>
          <T v="title">Go out</T>
          <T v="body">{cloud != null ? `${skyWord(cloud)} right now (${cloud}% cloud).${clear ? ` Forecast to clear around ${fmtClock(clear, s.hour12)}.` : ''}` : 'There is no forecast, so check the sky for storm clouds before you settle in.'}{faintest != null && faintest > 0 ? ` ${lightWord(faintest).title} sky, so look for ${lightWord(faintest).see}.` : ''}</T>
        </View>

        {storm ? (
          <Card tone={c.bad}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <Ionicons name="thunderstorm-outline" size={24} color={c.bad} />
              <View style={{ flex: 1, gap: 4 }}>
                <T v="heading">{storm.risk === 'likely' ? 'Thunderstorms forecast' : 'Storms possible'} {storm.from <= now ? 'now' : `from ${fmtClock(storm.from, s.hour12)}`}</T>
                <T v="body">{storm.risk === 'likely' ? 'Go indoors or into a car.' : 'Keep an eye on the horizon.'} If you hear thunder you are close enough to be struck. Go in, and wait 30 minutes after the last of it.</T>
                <T v="small">A forecast, not live lightning detection.</T>
              </View>
            </Row>
          </Card>
        ) : null}
        {outlook?.advice.filter((x) => x.key === 'wind' || x.key === 'dew' || x.key === 'cold').map((x) => <T key={x.key} v="small">{x.text}</T>)}

        <Button big title="Guide me with the camera" icon="camera" onPress={() => openAR()} />
        <NightVision />

        <View style={{ gap: 6 }}>
          <T v="label">Screen look</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label="Red light" icon="eye-outline" active={s.observeTheme === 'red'} onPress={() => setSettings({ observeTheme: 'red' })} />
            <Chip label="Dark" icon="moon-outline" active={s.observeTheme === 'night'} onPress={() => setSettings({ observeTheme: 'night' })} />
            <Chip label="Match the app" icon="contrast-outline" active={s.observeTheme === 'app'} onPress={() => setSettings({ observeTheme: 'app' })} />
          </Row>
          <T v="label" style={{ marginTop: 6 }}>Extra dimming</T>
          <DimChips />
          <T v="small">{s.observeTheme === 'red' ? 'Red keeps your eyes dark-adapted so faint stars stay visible. Takes about 15 minutes outdoors to build up.' : s.observeTheme === 'night' ? 'Dark, but still bright enough to cost you some night vision.' : 'Uses your normal theme. A bright theme will reset your night vision.'}</T>
        </View>

        <Section label="Up right now">
          {soon.map((e) => <UpcomingRow key={e.key} e={e} hour12={s.hour12} />)}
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
