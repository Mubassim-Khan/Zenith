import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { Breathe, LiveDot, phaseFor, Reveal, SkyWindow } from '@/components/motion';
import { StatusBanner } from '@/components/StatusBanner';
import { DuskNudge, SeenButton, SkyLogCard } from '@/components/SkyLog';
import { BodyDot, EventItem, Glyph, openAR, openBody, openObject, openPass, UpcomingRow } from '@/components/kit';
import { Button, Card, Empty, Header, Item, Loading, Row, Screen, Section, SettingsButton, SkeletonCard, StatGrid, T, Tag } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useTracker } from '@/hooks/tracker';
import { useWeather } from '@/hooks/weather';
import { useLightPollution } from '@/hooks/lightpollution';
import { BORTLE_INFO } from '@/lib/lightpollution';
import { nightVerdict } from '@/lib/verdict';
import { clarity, cloudAt, cloudBetween, nextClear, skyWord } from '@/lib/weather';
import { scheduleAt } from '@/lib/reminders';
import { bodyMeta } from '@/lib/astro';
import { SAT_TYPES } from '@/lib/satinfo';
import { describeEvent, describeNight, describeWindow } from '@/lib/describe';
import { flightLevel, fmtClock, fmtCountdown, fmtDay, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { useSettings } from '@/store/settings';
import { F, kindColor, space, useTheme } from '@/theme';

const clock = (d: Date | null, h12: boolean) => (d ? fmtClock(d, h12) : '—');

export default function Tonight() {
  const t = useTracker();
  const a = useAstro();
  const s = useSettings();
  const { c } = useTheme();
  const n = a.night;
  const { weather } = useWeather();
  const lp = useLightPollution();
  const [remindMsg, setRemindMsg] = React.useState<string | null>(null);
  const tomorrowNoon = useMemo(() => { const d = new Date(t.now); d.setDate(d.getDate() + (d.getHours() >= 6 ? 1 : 0)); d.setHours(12, 0, 0, 0); return d.getTime(); }, [t.now]);

  // ---- the night in one sentence
  const summary = useMemo(() => (n ? describeNight(n, s.hour12, lp.bortle) : null), [n, s.hour12, lp.bortle]);

  // ---- the window onto the sky outside: follows the real Sun and Moon
  const sun = a.bodies.find((b) => b.id === 'sun'), moon = a.bodies.find((b) => b.id === 'moon');
  const hour = new Date(t.now).getHours();
  const phase = sun ? phaseFor(sun.alt, hour < 12) : null;
  const greeting = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const next = useMemo(() => {
    if (!n) return null;
    const list: [string, Date | null][] = [['Sunset', n.sunset], ['Truly dark', n.astroDusk], ['First light', n.astroDawn], ['Sunrise', n.sunrise]];
    const hit = list.filter(([, d]) => d && d.getTime() > t.now).sort((x, y) => x[1]!.getTime() - y[1]!.getTime())[0];
    return hit ? `${hit[0]} in ${fmtCountdown((hit[1]!.getTime() - t.now) / 1000)}` : null;
  }, [n, t.now]);


  // ---- best tonight (planets, moon, satellite passes, events)
  const best = useMemo(() => {
    const items: { key: string; node: React.ReactNode; score: number }[] = [];
    for (const [id, ws] of Object.entries(a.windows)) {
      const w = ws?.find((x) => x.start.getTime() < tomorrowNoon);
      if (!w) continue;
      const meta = bodyMeta(id)!;
      if (!meta.nakedEye && id !== 'moon') continue;
      items.push({ key: id, score: (10 - w.mag + w.peakAlt / 30) * clarity(cloudAt(weather, w.peakT.getTime())), node: (
        <Item key={id} leading={<BodyDot id={id} />} title={meta.name} sub={describeWindow(w, s.hour12)}
          trailing={<T v="mono" style={{ fontSize: 12 }}>{id === 'moon' ? `${Math.round((n?.moonIllum ?? 0) * 100)}%` : `mag ${w.mag.toFixed(1)}`}</T>} onPress={() => openBody(id)} />
      ) });
    }
    for (const e of t.events.filter((x) => x.kind === 'sat' && x.visibility === 'visible' && x.startT < tomorrowNoon).slice(0, 3)) {
      items.push({ key: e.key, score: (6 + e.peakEl / 20) * clarity(cloudAt(weather, e.peakT)), node: <UpcomingRow key={e.key} e={e} now={t.now} hour12={s.hour12} /> });
    }
    for (const ev of a.calendar.filter((x) => Math.abs(x.date.getTime() - t.now) < 2 * 86400e3 && (x.kind === 'meteor' || x.kind === 'conjunction' || x.kind === 'eclipse'))) {
      items.push({ key: ev.id, score: 9, node: <EventItem key={ev.id} e={ev} hour12={s.hour12} /> });
    }
    return items.sort((x, y) => y.score - x.score).slice(0, 7);
  }, [a.windows, a.calendar, t.events, t.now, tomorrowNoon, s.hour12, n?.moonIllum, weather]);


  // ---- is tonight worth it? (dark, Moon and clouds together)
  const darkFrom = n ? (n.astroDusk ?? n.nauticalDusk ?? n.sunset)?.getTime() ?? null : null;
  const darkTo = n ? (n.astroDawn ?? n.nauticalDawn ?? n.sunrise)?.getTime() ?? null : null;
  const nightCloud = darkFrom && darkTo ? cloudBetween(weather, Math.max(darkFrom, t.now), darkTo) : null;
  const topPick = best.find((b) => b.score >= 7)?.key;
  const topName = topPick ? (bodyMeta(topPick)?.name ?? t.events.find((e) => e.key === topPick)?.name ?? null) : null;
  const verdict = n && !lp.loading ? nightVerdict(n, nightCloud, topName, lp.bortle) : null;
  const clearAt = darkFrom && darkTo && nightCloud != null && nightCloud >= 55 ? nextClear(weather, Math.max(darkFrom, t.now), darkTo) : null;
  const wxHours = darkFrom && darkTo && weather ? weather.hours.filter((h) => h.t + 3600e3 > Math.max(darkFrom - 3600e3, t.now - 3600e3) && h.t < darkTo + 1800e3).slice(0, 14) : [];
  const remindClear = async () => {
    if (!clearAt) return;
    const id = await scheduleAt('The sky is clearing', 'Cloud cover has dropped below 40%: a good time to step out.', new Date(clearAt), 0);
    setRemindMsg(id ? `I’ll tell you at ${fmtClock(clearAt, s.hour12)}.` : 'Couldn’t schedule: allow notifications first.');
  };

  const hero = t.events.find((e) => e.visibleNow) ?? t.events.find((e) => e.endT > t.now && e.startT - t.now < 3 * 3600e3);
  // what the satellite in the hero card is for, in one line (same words as its detail page)
  const heroInfo = hero?.kind === 'sat' ? SAT_TYPES.find((x) => x.one === hero.detail)?.purpose : undefined;
  const overhead = useMemo(() => t.objects.filter((o) => o.el >= s.minElev).sort((x, y) => y.el - x.el).slice(0, 6), [t.objects, s.minElev]);
  const upcoming = a.calendar.filter((e) => e.date.getTime() > t.now).slice(0, 5);
  const planesUp = t.objects.filter((o) => o.kind === 'air' && o.el > 0).length;

  return (
    <Screen>
      <Header
        eyebrow={`${new Date(t.now).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · ${t.observer ? `${Math.abs(t.observer.lat).toFixed(1)}°${t.observer.lat >= 0 ? 'N' : 'S'} ${Math.abs(t.observer.lon).toFixed(1)}°${t.observer.lon >= 0 ? 'E' : 'W'}` : 'locating…'}`}
        title="Tonight"
        right={<SettingsButton />}
      />

      {!t.observer ? (
        <Card>
          {t.locStatus === 'loading' ? <Loading label="Finding your location…" rows={1} tile={false} /> : (
            <Empty icon="location-outline" title="Where are you?" body="Allow location access, or enter your coordinates, to see your sky."
              action={<Button title="Set location" small onPress={() => router.push({ pathname: '/settings/[section]', params: { section: 'location' } })} style={{ marginTop: space.md }} />} />
          )}
        </Card>
      ) : null}

      {phase ? (
        <Reveal i={0}>
          <SkyWindow phase={phase} orb={sun && sun.alt > -4 ? sun.alt : moon && moon.alt > 0 ? moon.alt : null} orbKind={sun && sun.alt > -4 ? 'sun' : 'moon'}
            title={greeting} line={[next, sun ? `Sun ${Math.abs(Math.round(sun.alt))}° ${sun.alt >= 0 ? 'above' : 'below'} the horizon` : null].filter(Boolean).join(' · ')} />
        </Reveal>
      ) : null}

      {summary ? <Reveal i={1}><Text style={{ fontFamily: F.serif, fontSize: 25, lineHeight: 31, color: c.text }}>{summary}</Text></Reveal> : null}


      <StatusBanner />

      {verdict ? (
        <Reveal i={2}>
          <Card tone={verdict.level === 'go' ? c.good : verdict.level === 'skip' ? c.bad : c.warn}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Tag label={verdict.title} color={verdict.level === 'go' ? c.good : verdict.level === 'skip' ? c.bad : c.warn} solid />
              {nightCloud != null ? <T v="label">{skyWord(nightCloud)} · {nightCloud}% cloud</T> : <T v="label">No cloud forecast</T>}
            </Row>
            <T v="body" style={{ marginTop: space.sm }}>{verdict.reason}</T>
            {lp.bortle ? (
              <Row gap={8} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: lp.bortle <= 3 ? c.good : lp.bortle <= 6 ? c.warn : c.bad }} />
                <T v="small" style={{ flex: 1 }}>Light pollution: Bortle {lp.bortle}, {BORTLE_INFO[lp.bortle].label.toLowerCase()}. Faintest stars about magnitude {BORTLE_INFO[lp.bortle].limitMag}; Milky Way {BORTLE_INFO[lp.bortle].milkyWay}. {lp.source === 'manual' ? 'Set by you.' : 'Estimated from NASA night-lights (about ±1); set your own in Sky → Light pollution.'}</T>
              </Row>
            ) : lp.loading ? <T v="small" style={{ marginTop: space.sm }}>Measuring light pollution here…</T> : null}
            {wxHours.length ? (
              <View style={{ marginTop: space.md }} accessibilityLabel={`Hourly clear sky tonight, from ${fmtClock(wxHours[0].t, s.hour12)} to ${fmtClock(wxHours[wxHours.length - 1].t, s.hour12)}`}>
                <Row gap={3} style={{ alignItems: 'flex-end', height: 38 }}>
                  {wxHours.map((h) => (
                    <View key={h.t} style={{ flex: 1, height: 6 + 32 * (1 - h.cloud / 100), borderRadius: 3, backgroundColor: h.cloud < 30 ? c.good : h.cloud < 65 ? c.warn : c.text3, opacity: h.t < t.now ? 0.35 : 1 }} />
                  ))}
                </Row>
                <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
                  <T v="label" style={{ fontSize: 9.5 }}>{fmtClock(wxHours[0].t, s.hour12)}</T>
                  <T v="label" style={{ fontSize: 9.5 }}>taller = clearer</T>
                  <T v="label" style={{ fontSize: 9.5 }}>{fmtClock(wxHours[wxHours.length - 1].t, s.hour12)}</T>
                </Row>
              </View>
            ) : null}
            {clearAt ? (
              <View style={{ marginTop: space.md, gap: 4 }}>
                <T v="small">Looks like it clears around {fmtClock(clearAt, s.hour12)}.</T>
                <Button title="Tell me when it clears" icon="notifications-outline" kind="secondary" small onPress={remindClear} />
                {remindMsg ? <T v="small" color={c.good}>{remindMsg}</T> : null}
              </View>
            ) : null}
            <Button title="Go out: observing mode" icon="eye-outline" kind="secondary" small onPress={() => router.push('/observe')} style={{ marginTop: space.md }} />
          </Card>
        </Reveal>
      ) : null}

      {n ? (
        <Reveal i={3}><StatGrid items={[
          { label: 'Sunset', value: clock(n.sunset, s.hour12) },
          { label: 'Truly dark', value: n.astroDusk ? `${clock(n.astroDusk, s.hour12)}` : 'never', color: n.astroDusk ? undefined : c.warn },
          { label: n.moonName, value: `${Math.round(n.moonIllum * 100)}%`, unit: 'lit' },
          { label: 'Dark-sky score', value: `${n.darkScore}`, unit: '/ 10', color: n.darkScore >= 7 ? c.good : n.darkScore >= 4 ? c.text : c.warn },
        ]} /></Reveal>
      ) : t.observer ? (
        <View style={{ gap: space.md }}>
          <Row gap={space.md}><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View></Row>
          <Row gap={space.md}><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View></Row>
        </View>
      ) : null}

      {hero ? (
        <Reveal i={3}>
        <Breathe color={kindColor(c, hero.kind)}>
        <Card tone={kindColor(c, hero.kind)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Tag label={hero.kind === 'sat' ? `${hero.detail ?? 'Satellite'} pass` : hero.detail?.split(' · ')[0] ?? 'Aircraft'} color={kindColor(c, hero.kind)} />
            {hero.visibleNow ? <Row gap={2}><LiveDot color={c.good} size={7} /><Tag label="Visible now" color={c.good} solid /></Row> : <T v="label">{fmtClock(hero.startT, s.hour12)}</T>}
          </Row>
          <T v="serif" style={{ marginTop: space.md }}>{hero.name}</T>
          {hero.kind === 'sat' && heroInfo ? <T v="small">{heroInfo}</T> : hero.kind === 'air' && hero.detail ? <T v="small">{hero.detail}</T> : null}
          <Text style={{ fontFamily: F.serif, fontSize: 52, lineHeight: 56, color: hero.visibleNow ? c.good : c.text, fontVariant: ['tabular-nums'] }}>
            {hero.visibleNow ? 'Now' : fmtCountdown((hero.startT - t.now) / 1000)}
          </Text>
          <T v="body">{describeEvent(hero)}</T>
          <Row gap={space.sm} style={{ marginTop: space.lg }}>
            <Button title="Guide me" icon="camera" onPress={() => openAR(hero.id)} style={{ flex: 1 }} />
            <Button title="Details" kind="secondary" onPress={() => (hero.passId ? openPass(hero.passId) : openObject(hero.id))} style={{ flex: 0.6 }} />
          </Row>
          {hero.visibleNow ? <SeenButton id={hero.id} name={hero.name} small style={{ marginTop: space.sm }} /> : null}
        </Card>
        </Breathe>
        </Reveal>
      ) : null}

      <Reveal i={4}><SkyLogCard /></Reveal>
      <DuskNudge />

      {best.length ? <Reveal i={5}><Section label="Best tonight">{best.map((b) => b.node)}</Section></Reveal> : t.observer && !a.ready ? <Loading label="Working out what’s visible…" /> : null}

      {overhead.length ? (
        <Section label={`Overhead now · ${overhead.length}`} action="Sky" onAction={() => router.push('/(tabs)/sky')}>
          {overhead.map((o) => {
            const meta = o.kind === 'sat' ? SAT_TYPES.find((x) => x.one === o.type) : undefined;
            const sub = o.kind === 'sat'
              ? `${[o.type ?? 'Satellite', `${fmtDist(o.altKm, s.units)} up`, `${fmtSpeedKmh(o.speedKmh, s.units)}`, o.sunlit ? 'sunlit' : 'in shadow', `${cardinal(o.az)}`].join(' · ')}${meta ? `\n${meta.purpose}` : ''}`
              : `${o.sub} · ${flightLevel(Math.round(o.altKm / 0.0003048))} · ${cardinal(o.az)}`;
            return (
              <Item key={o.id} leading={<Glyph kind={o.kind} />} title={o.name} sub={sub}
                trailing={<T v="mono" color={kindColor(c, o.kind)}>{Math.round(o.el)}°</T>} onPress={() => openObject(o.id)} chevron={false} />
            );
          })}
        </Section>
      ) : null}

      {upcoming.length ? (
        <Section label="On the calendar" action="Almanac" onAction={() => router.push('/(tabs)/almanac')}>
          {upcoming.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}
        </Section>
      ) : null}

      <View style={{ gap: 4 }}>
        <T v="label">Sources</T>
        <T v="small">Planets & Moon: astronomy-engine · Stars: Hipparcos · Satellites: CelesTrak, computed on device ({t.epochAgeH < 48 ? `${Math.round(t.epochAgeH)} h` : `${(t.epochAgeH / 24).toFixed(1)} d`} old) · Aircraft: live ADS-B{t.planeStatus === 'ok' ? `, ${planesUp} above your horizon` : t.planeStatus === 'error' ? ' (offline)' : ''}.</T>
      </View>
    </Screen>
  );
}
