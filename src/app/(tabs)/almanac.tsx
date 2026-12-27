import React, { Activity, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { BodyDot, Countdown, EventItem, Glyph, openBody, openPass } from '@/components/kit';
import { SpaceSection } from '@/components/SpaceRows';
import { Chip, Empty, Header, Item, Loading, Row, Screen, Section, T, Tabs, SettingsButton } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { bodyMeta, CONSTELLATIONS, fixedObjectVisibility, NAMED_STARS, PLANETS, type BodyId } from '@/lib/astro';
import { describeWindow } from '@/lib/describe';
import { fmtClock, fmtDay } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { passQuality, visibilityLabel } from '@/lib/orbit';
import { classify, typeMeta } from '@/lib/satinfo';
import { useSettings } from '@/store/settings';
import { space, useTheme } from '@/theme';

type Tab = 'planets' | 'stars' | 'sats' | 'events';
const TABS: Tab[] = ['planets', 'stars', 'sats', 'events'];

export default function Almanac() {
  const [tab, setTab] = useState<Tab>('planets');
  // All four panels are mounted up front: React renders the hidden ones at low priority in the background (Activity), so by
  // the time you tap a tab its data is already there and switching only has to slide it in.
  const { width } = useWindowDimensions();
  const dx = useSharedValue(0);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }] }));
  const go = (v: Tab) => {
    if (v === tab) return;
    const dir = TABS.indexOf(v) > TABS.indexOf(tab) ? 1 : -1;
    setTab(v);
    // a plain slide: no spring, so nothing overshoots or rebounds
    dx.value = dir * width * 0.28;
    dx.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
  };
  // stable elements: switching tabs re-renders only the tab strip and the slide, never the panels' content
  const PANELS = useMemo<Record<Tab, React.ReactNode>>(() => ({ planets: <Planets />, stars: <Stars />, sats: <Sats />, events: <Events /> }), []);
  return (
    <Screen>
      <Header eyebrow="What you can see, and when" title="Almanac" right={<SettingsButton />} />
      <Tabs value={tab} onChange={go} options={[{ value: 'planets', label: 'Planets' }, { value: 'stars', label: 'Stars' }, { value: 'sats', label: 'Satellites' }, { value: 'events', label: 'Events' }]} />
      {/* clipped so the sliding panel never widens the page */}
      <View style={{ overflow: 'hidden', marginHorizontal: -space.lg, paddingHorizontal: space.lg }}>
        <Animated.View style={[{ gap: space.xl }, slide]}>
          {TABS.map((k) => (
            <Activity key={k} mode={k === tab ? 'visible' : 'hidden'}>
              <View style={{ gap: space.xl }}>{PANELS[k]}</View>
            </Activity>
          ))}
        </Animated.View>
      </View>
    </Screen>
  );
}

function Planets() {
  const a = useAstro();
  const t = useTracker();
  const now = useNow(60_000);
  const s = useSettings();
  const { c } = useTheme();
  if (!t.observer) return <Empty icon="location-outline" title="No location" body="Set your location to see planet times." />;
  const ids: BodyId[] = ['moon', ...PLANETS.map((p) => p.id)];
  return (
    <>
      <Section label="Next good view, from your location">
        {ids.map((id) => {
          const meta = bodyMeta(id)!;
          const live = a.bodies.find((b) => b.id === id);
          const w = a.windows[id]?.[0];
          const r = a.returns[id];
          const sub = w
            ? `${fmtDay(w.start.getTime())} · ${describeWindow(w, s.hour12)}`
            : r ? (r.window ? `${r.reason} Back ${fmtDay(r.window.start.getTime())} · ${describeWindow(r.window, s.hour12)}` : r.reason)
            : a.ready ? 'Not visible in the next month.' : 'Calculating…';
          const upNow = live && live.alt > 8 && a.night && now > (a.night.civilDusk?.getTime() ?? Infinity) && now < (a.night.civilDawn?.getTime() ?? 0);
          return (
            <Item key={id} leading={<BodyDot id={id} />} title={meta.name} sub={sub}
              trailing={upNow ? <T v="label" color={c.good}>Up now</T> : <T v="mono" style={{ fontSize: 12 }}>{live ? `${live.mag.toFixed(1)}m` : ''}</T>}
              onPress={() => openBody(id)} />
          );
        })}
      </Section>
      <T v="small">Times are when each one is at least 8° high with the sky dark enough to see it. “m” is magnitude, and lower is brighter (Venus ≈ −4, faintest naked-eye stars ≈ 6).</T>
    </>
  );
}

function Stars() {
  const a = useAstro();
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const rows = useMemo(() => {
    if (!t.observer || !a.night) return null;
    const stars = NAMED_STARS.filter((x) => x.mag < 1.6).map((x) => ({ x, v: fixedObjectVisibility(x.ra, x.dec, t.observer!, a.night!) }));
    const consts = CONSTELLATIONS.filter((k) => k.rank === 1).map((k) => ({ k, v: fixedObjectVisibility(k.ra, k.dec, t.observer!, a.night!) }))
      .sort((p, q) => (p.v.status === 'tonight' || p.v.status === 'circumpolar' ? 0 : 1) - (q.v.status === 'tonight' || q.v.status === 'circumpolar' ? 0 : 1) || p.v.bestDate.getTime() - q.v.bestDate.getTime());
    return { stars, consts };
  }, [t.observer, a.night]);
  if (!rows) return <Loading label="Reading the stars…" />;
  const status = (v: ReturnType<typeof fixedObjectVisibility>) =>
    v.status === 'never' ? 'Never rises from your latitude'
      : v.visibleFrom && v.visibleTo ? `Tonight ${fmtClock(v.visibleFrom, s.hour12)}–${fmtClock(v.visibleTo, s.hour12)} · highest ${Math.round(v.transitAlt)}° ${cardinal(v.transitAz)}`
        : v.status === 'circumpolar' ? 'Always above your horizon'
          : `Not in tonight’s dark sky · best in ${v.bestMonth}`;
  return (
    <>
      <Section label="Brightest stars">
        {rows.stars.map(({ x, v }) => (
          <Item key={x.hip} leading={<Glyph kind="star" color={v.status === 'tonight' || v.status === 'circumpolar' ? c.text : c.text3} />} title={x.name!}
            sub={status(v)} trailing={<T v="mono" style={{ fontSize: 12 }}>{x.mag.toFixed(1)}m</T>} onPress={() => openBody(`star-${x.hip}`)} />
        ))}
      </Section>
      <Section label="Constellations · best month to see each">
        {rows.consts.map(({ k, v }) => (
          <Item key={k.id} leading={<Glyph kind="star" color={v.status === 'tonight' || v.status === 'circumpolar' ? c.accent : c.text3} />} title={k.name}
            sub={v.status === 'never' ? 'Never rises from here' : `${v.status === 'tonight' || v.status === 'circumpolar' ? 'Up tonight · ' : ''}Best around ${v.bestMonth}, highest near midnight`}
            onPress={() => openBody(`con-${k.id}`)} />
        ))}
      </Section>
    </>
  );
}

function Sats() {
  const t = useTracker();
  const now = useNow(60_000);
  const s = useSettings();
  const { c } = useTheme();
  const [visibleOnly, setVisibleOnly] = useState(true);
  const satKind = (norad: number) => { const d = t.satDefs.get(norad); return d ? typeMeta(classify(d.name, d.group)).one : 'Satellite'; };
  const list = useMemo(() => t.passes.filter((p) => p.setT >= now && (!visibleOnly || p.visibility === 'visible')).slice(0, 80), [t.passes, now, visibleOnly]);
  const groups = useMemo(() => {
    const m = new Map<string, typeof list>();
    list.forEach((p) => { const k = fmtDay(p.riseT); m.set(k, [...(m.get(k) ?? []), p]); });
    return [...m.entries()];
  }, [list]);
  const tone = { visible: c.good, daylight: c.warn, eclipsed: c.text3 } as const;
  return (
    <>
      <Row gap={space.sm}>
        <Chip label="Visible to the eye" active={visibleOnly} onPress={() => setVisibleOnly(true)} />
        <Chip label="All passes" active={!visibleOnly} onPress={() => setVisibleOnly(false)} />
      </Row>
      {t.passProgress < 1 ? <Loading label={`Predicting passes · ${Math.round(t.passProgress * 100)}%`} rows={list.length ? 0 : 4} /> : null}
      {t.passProgress >= 1 && !list.length ? <Empty icon="moon-outline" title="Nothing bright soon" body="Satellites show up best an hour or two after sunset and before sunrise. Try “All passes”." /> : null}
      {groups.map(([day, ps]) => (
        <Section key={day} label={day}>
          {ps.map((p) => (
            <Item key={p.id} leading={<Glyph kind="sat" color={tone[p.visibility]} />} title={p.name}
              sub={`${satKind(p.norad)} · ${fmtClock(p.riseT, s.hour12)} · ${cardinal(p.riseAz)} → ${cardinal(p.setAz)} · peak ${Math.round(p.peakEl)}° · ${visibilityLabel[p.visibility]} · ${'★'.repeat(passQuality(p))}`}
              trailing={<Countdown startT={p.riseT} endT={p.setT} />} onPress={() => openPass(p.id)} chevron={false} />
          ))}
        </Section>
      ))}
    </>
  );
}

function Events() {
  const a = useAstro();
  const { observer } = useTracker();
  const s = useSettings();
  const groups = useMemo(() => {
    const m = new Map<string, typeof a.calendar>();
    a.calendar.forEach((e) => { const k = e.date.toLocaleDateString([], { month: 'long', year: 'numeric' }); m.set(k, [...(m.get(k) ?? []), e]); });
    return [...m.entries()];
  }, [a.calendar]);
  if (!a.ready) return <Loading label="Building the calendar…" />;
  return (
    <View style={{ gap: space.xl }}>
      <SpaceSection observer={observer} />
      {groups.map(([month, evs]) => (
        <Section key={month} label={month}>
          {evs.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}
        </Section>
      ))}
    </View>
  );
}
