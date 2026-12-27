import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { BodyDot } from '@/components/kit';
import { sightingName } from '@/components/ShareCard';
import { openShare, SkyLogCard } from '@/components/SkyLog';
import { BackBar, Item, Meter, Row, Screen, Section, T, tap, type IconName } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { constellationById } from '@/lib/astro';
import { fmtClock, fmtDay } from '@/lib/format';
import { D2R } from '@/lib/geo';
import { earned, passportPages, progress, stampOf, type Stamp } from '@/lib/passport';
import { useLog } from '@/store/log';
import { useSettings } from '@/store/settings';
import { alpha, F, radius, space, useTheme } from '@/theme';

const SIZE = 46;
/** A constellation's figure, flattened to fit a stamp. Drawn once and kept. */
const figures = new Map<string, string>();
function figure(id: string): string {
  const old = figures.get(id);
  if (old != null) return old;
  const k = constellationById(id);
  if (!k) return '';
  const flat = k.lines.map((l) => l.map(([ra, dec]) => {
    const dr = (ra - k.ra) * D2R, d = dec * D2R, d0 = k.dec * D2R;
    // as seen from inside the sky: east is to the left
    return [-Math.cos(d) * Math.sin(dr), -(Math.sin(d) * Math.cos(d0) - Math.cos(d) * Math.sin(d0) * Math.cos(dr))];
  }));
  const all = flat.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, f = (SIZE - 8) / (Math.max(w, h) || 1);
  const at = (p: number[]) => `${(SIZE / 2 + (p[0] - x0 - w / 2) * f).toFixed(1)} ${(SIZE / 2 + (p[1] - y0 - h / 2) * f).toFixed(1)}`;
  const d = flat.map((l) => l.map((p, i) => `${i ? 'L' : 'M'}${at(p)}`).join('')).join('');
  figures.set(id, d);
  return d;
}

const ICON: Record<string, IconName> = { 'sat-25544': 'home-outline', 'sat-48274': 'home-outline', 'sat-20580': 'telescope-outline', 'sat-any': 'planet-outline', meteor: 'flash-outline', conjunction: 'git-merge-outline', eclipse: 'contrast-outline' };

const StampView = React.memo(function StampView({ s, at }: { s: Stamp; at: number | undefined }) {
  const { c } = useTheme();
  const got = at != null, ink = got ? c.accent : c.text3;
  return (
    <Pressable disabled={!s.to} onPress={() => { tap(); router.push(s.to as Href); }} accessibilityRole={s.to ? 'button' : undefined} accessibilityLabel={`${s.name}, ${got ? `seen ${new Date(at).toLocaleDateString()}` : 'not seen yet'}`}
      style={({ pressed }) => ({ width: '25%', alignItems: 'center', paddingVertical: space.sm, gap: 5, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: got ? 1.5 : 1, borderStyle: got ? 'solid' : 'dashed', borderColor: got ? c.accent : c.lineStrong, backgroundColor: got ? alpha(c.accent, 0.12) : 'transparent' }}>
        {s.id.startsWith('con-') ? <Svg width={SIZE} height={SIZE}><Path d={figure(s.id.slice(4))} stroke={ink} strokeWidth={got ? 1.6 : 1} strokeLinejoin="round" strokeLinecap="round" fill="none" /></Svg>
          : s.id === 'body-moon' ? <Ionicons name="moon" size={24} color={got ? c.text : c.text3} />
          : s.id.startsWith('body-') ? <View style={{ opacity: got ? 1 : 0.35 }}><BodyDot id={s.id.slice(5)} size={40} /></View>
          : <Ionicons name={ICON[s.id]} size={24} color={ink} />}
      </View>
      <Text numberOfLines={2} style={{ fontFamily: got ? F.sansSemi : F.sans, fontSize: 11.5, lineHeight: 14, textAlign: 'center', color: got ? c.text : c.text2, paddingHorizontal: 2 }}>{s.name}</Text>
    </Pressable>
  );
});

/** Everything you have collected by looking up, and what is still out there. */
export default function Passport() {
  const log = useLog(), s = useSettings();
  const { observer } = useTracker();
  const { c } = useTheme();
  const lat = observer ? Math.round(observer.lat) : null;
  const pages = useMemo(() => passportPages(lat), [lat]);
  const got = useMemo(() => earned(log), [log]);
  const all = progress(pages, got);
  const recent = useMemo(() => log.slice(-8).reverse(), [log]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Tonight" />
      <Screen padTop={false}>
        <View style={{ gap: 6 }}>
          <T v="title">Sky passport</T>
          <T v="body">{all.got ? `${all.got} of ${all.of} collected. Everything here can be seen from where you are.` : 'Go outside, find something, tap “I saw it” on its page. Each new thing leaves a stamp.'}</T>
          <View style={{ marginTop: 6, borderRadius: radius.pill }}><Meter value={all.got / all.of} color={c.accent} /></View>
        </View>
        <SkyLogCard />
        <Section><Item icon="calendar-outline" title="Look back" sub="Your month in the sky" onPress={() => router.push('/recap')} /></Section>
        {pages.map((p) => (
          <View key={p.id} style={{ gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="label">{p.title}</T><T v="label">{p.stamps.filter((x) => got.has(x.id)).length} / {p.stamps.length}</T></Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{p.stamps.map((x) => <StampView key={x.id} s={x} at={got.get(x.id)} />)}</View>
          </View>
        ))}
        {recent.length ? (
          <Section label="Latest sightings">
            {recent.map((x) => <Item key={x.id} icon={stampOf(x)?.startsWith('sat-') ? 'planet-outline' : x.id.startsWith('air-') ? 'airplane-outline' : 'star-outline'} title={sightingName(x)} sub={`${fmtDay(x.t)}, ${fmtClock(x.t, s.hour12)}`} trailing={<Ionicons name="share-outline" size={17} color={c.text2} />} chevron={false} onPress={() => openShare({ id: x.id })} />)}
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}
