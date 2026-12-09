import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { BodyDot, EventItem, Glyph, openAR, openBody, openObject, openPass, UpcomingRow } from '@/components/kit';
import { Button, Card, Empty, Header, Item, Loading, Row, Screen, Section, SettingsButton, SkeletonCard, StatGrid, T, Tag } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useTracker } from '@/hooks/tracker';
import { bodyMeta } from '@/lib/astro';
import { SAT_TYPES } from '@/lib/satinfo';
import { describeEvent, describeWindow } from '@/lib/describe';
import { fmtClock, fmtCountdown, fmtDay } from '@/lib/format';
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
  const tomorrowNoon = useMemo(() => { const d = new Date(t.now); d.setDate(d.getDate() + (d.getHours() >= 6 ? 1 : 0)); d.setHours(12, 0, 0, 0); return d.getTime(); }, [t.now]);

  // ---- the night in one sentence
  const summary = useMemo(() => {
    if (!n) return null;
    const moon = n.moonIllum > 0.75 ? `A bright ${n.moonName.toLowerCase()}` : n.moonIllum > 0.35 ? `A ${n.moonName.toLowerCase()}` : n.moonIllum > 0.05 ? `A thin ${n.moonName.toLowerCase()}` : 'No Moon';
    const moonWhen = n.moonIllum <= 0.05 ? 'to spoil the dark' : n.moonrise && n.moonrise.getTime() > (n.sunset?.getTime() ?? 0) && n.moonrise.getTime() < (n.sunrise?.getTime() ?? Infinity) ? `rises at ${fmtClock(n.moonrise, s.hour12)}` : n.moonset && n.moonset.getTime() < (n.sunrise?.getTime() ?? Infinity) && n.moonset.getTime() > (n.sunset?.getTime() ?? 0) ? `sets at ${fmtClock(n.moonset, s.hour12)}` : 'is up for most of the night';
    const quality = n.darkScore >= 8 ? 'an excellent night for faint stars' : n.darkScore >= 5 ? 'a decent night once the Moon is low' : 'best for planets, the Moon and satellites';
    return `${moon} ${moonWhen}: ${quality}.`;
  }, [n, s.hour12]);

  // ---- best tonight (planets, moon, satellite passes, events)
  const best = useMemo(() => {
    const items: { key: string; node: React.ReactNode; score: number }[] = [];
    for (const [id, ws] of Object.entries(a.windows)) {
      const w = ws?.find((x) => x.start.getTime() < tomorrowNoon);
      if (!w) continue;
      const meta = bodyMeta(id)!;
      if (!meta.nakedEye && id !== 'moon') continue;
      items.push({ key: id, score: 10 - w.mag + w.peakAlt / 30, node: (
        <Item key={id} leading={<BodyDot id={id} />} title={meta.name} sub={describeWindow(w, s.hour12)}
          trailing={<T v="mono" style={{ fontSize: 12 }}>{id === 'moon' ? `${Math.round((n?.moonIllum ?? 0) * 100)}%` : `mag ${w.mag.toFixed(1)}`}</T>} onPress={() => openBody(id)} />
      ) });
    }
    for (const e of t.events.filter((x) => x.kind === 'sat' && x.visibility === 'visible' && x.startT < tomorrowNoon).slice(0, 3)) {
      items.push({ key: e.key, score: 6 + e.peakEl / 20, node: <UpcomingRow key={e.key} e={e} now={t.now} hour12={s.hour12} /> });
    }
    for (const ev of a.calendar.filter((x) => Math.abs(x.date.getTime() - t.now) < 2 * 86400e3 && (x.kind === 'meteor' || x.kind === 'conjunction' || x.kind === 'eclipse'))) {
      items.push({ key: ev.id, score: 9, node: <EventItem key={ev.id} e={ev} hour12={s.hour12} /> });
    }
    return items.sort((x, y) => y.score - x.score).slice(0, 7);
  }, [a.windows, a.calendar, t.events, t.now, tomorrowNoon, s.hour12, n?.moonIllum]);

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

      {summary ? <Text style={{ fontFamily: F.serif, fontSize: 25, lineHeight: 31, color: c.text, marginTop: -space.sm }}>{summary}</Text> : null}

      {n ? (
        <StatGrid items={[
          { label: 'Sunset', value: clock(n.sunset, s.hour12) },
          { label: 'Truly dark', value: n.astroDusk ? `${clock(n.astroDusk, s.hour12)}` : 'never', color: n.astroDusk ? undefined : c.warn },
          { label: n.moonName, value: `${Math.round(n.moonIllum * 100)}%`, unit: 'lit' },
          { label: 'Dark-sky score', value: `${n.darkScore}`, unit: '/ 10', color: n.darkScore >= 7 ? c.good : n.darkScore >= 4 ? c.text : c.warn },
        ]} />
      ) : t.observer ? (
        <View style={{ gap: space.md }}>
          <Row gap={space.md}><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View></Row>
          <Row gap={space.md}><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View><View style={{ flex: 1 }}><SkeletonCard lines={2} /></View></Row>
        </View>
      ) : null}

      {hero ? (
        <Card tone={kindColor(c, hero.kind)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Tag label={hero.kind === 'sat' ? `${hero.detail ?? 'Satellite'} pass` : hero.detail?.split(' · ')[0] ?? 'Aircraft'} color={kindColor(c, hero.kind)} />
            {hero.visibleNow ? <Tag label="Visible now" color={c.good} solid /> : <T v="label">{fmtClock(hero.startT, s.hour12)}</T>}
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
        </Card>
      ) : null}

      {best.length ? <Section label="Best tonight">{best.map((b) => b.node)}</Section> : t.observer && !a.ready ? <Loading label="Working out what’s visible…" /> : null}

      {overhead.length ? (
        <Section label={`Overhead now · ${overhead.length}`} action="Sky" onAction={() => router.push('/(tabs)/sky')}>
          {overhead.map((o) => (
            <Item key={o.id} leading={<Glyph kind={o.kind} />} title={o.name} sub={`${o.sub} · ${cardinal(o.az)}`}
              trailing={<T v="mono" color={kindColor(c, o.kind)}>{Math.round(o.el)}°</T>} onPress={() => openObject(o.id)} chevron={false} />
          ))}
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
