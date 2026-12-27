import { useLocalSearchParams } from 'expo-router';
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { SeenButton } from '@/components/SkyLog';
import { AltitudeChart } from '@/components/AltitudeChart';
import { BodyDot, EventItem, Glyph, openAR, openBody } from '@/components/kit';
import { BackBar, Button, Empty, Item, Row, Screen, Section, Skeleton, StatGrid, T, Tag } from '@/components/ui';
import { constellationAt, constellationFamily, distanceFromParallax, fmtBigKm, fmtLy, starKind, useStarInfo } from '@/lib/stars';
import { useAstro } from '@/hooks/astro';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import {
  altitudeSeriesBody, altitudeSeriesFixed, pointAltAz, bodyMeta, brightnessWord, constellationById, fixedObjectVisibility,
  riseTransitSet, starByHip, starsIn, type BodyId,
} from '@/lib/astro';
import { describeWindow } from '@/lib/describe';
import { fmtClock, fmtDay } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { nightKey } from '@/lib/skylog';
import { useSettings } from '@/store/settings';
import { F, space, useTheme } from '@/theme';

export default function BodyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (id?.startsWith('star-')) return <StarDetail hip={Number(id.slice(5))} />;
  if (id?.startsWith('con-')) return <ConstellationDetail id={id.slice(4)} />;
  return <SolarDetail id={id as BodyId} />;
}

/** "I saw it", while it is up and the sky is dark enough. Once a night: seeing Saturn again tomorrow counts again. */
function Seen({ id, name, alt, az, sunMax }: { id: string; name: string; alt: number; az: number; sunMax: number }) {
  const now = useNow(60_000);
  const sun = useAstro().bodies.find((b) => b.id === 'sun');
  if (!sun || sun.alt > sunMax || alt < 3) return null;
  return <SeenButton id={`${id}@${nightKey(now)}`} name={name} spot={{ az, alt }} />;
}

const dayTag = (d: Date) => (d.toDateString() !== new Date().toDateString() ? ' +1d' : '');

function chartRange(night: { sunset: Date | null; sunrise: Date | null }) {
  const a = night.sunset ?? new Date(), b = night.sunrise ?? new Date(a.getTime() + 12 * 3600e3);
  return [new Date(a.getTime() - 3600e3), new Date(b.getTime() + 3600e3)] as const;
}

function SolarDetail({ id }: { id: BodyId }) {
  const t = useTracker();
  const now = useNow(60_000);
  const a = useAstro();
  const s = useSettings();
  const { c, mode } = useTheme();
  const meta = bodyMeta(id);
  const live = a.bodies.find((b) => b.id === id);
  const series = useMemo(() => (t.observer && a.night ? altitudeSeriesBody(id, t.observer, ...chartRange(a.night)) : []), [id, t.observer, a.night]);
  const rts = useMemo(() => (t.observer ? riseTransitSet(id, t.observer, new Date(now - 6 * 3600e3)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, t.observer, Math.floor(now / 600000)]);
  if (!meta) return <Screen><BackBar /><Empty icon="help-circle-outline" title="Unknown object" body="Go back and pick something else." /></Screen>;
  const windows = a.windows[id] ?? [];
  const ret = a.returns[id];
  const events = a.calendar.filter((e) => e.bodies.includes(id)).slice(0, 5);
  const color = mode === 'red' ? c.text : meta.color;
  const kicker = id === 'sun' ? 'Star' : id === 'moon' ? 'Moon' : 'Planet';
  const distance = live ? (live.distKm > 5e6 ? `${(live.distKm / 149597870.7).toFixed(2)} AU` : `${Math.round(live.distKm).toLocaleString()} km`) : '—';

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Back" />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Row gap={10}><BodyDot id={id} size={26} /><Tag label={`${kicker}${live ? ` · in ${live.constellation}` : ''}`} /></Row>
          <T v="display">{meta.name}</T>
          <T v="body">{meta.blurb}</T>
        </View>

        {live ? (
          <StatGrid items={[
            { label: 'Altitude', value: `${live.alt.toFixed(1)}°`, color: live.alt > 0 ? c.good : c.text3 },
            { label: 'Direction', value: `${cardinal(live.az)} ${Math.round(live.az)}°` },
            { label: 'Magnitude', value: live.mag.toFixed(1), unit: brightnessWord(live.mag) },
            { label: id === 'sun' ? 'Distance' : 'Illuminated', value: id === 'sun' ? distance : `${Math.round(live.illum * 100)}%` },
            { label: 'Rises', value: rts?.rise ? fmtClock(rts.rise, s.hour12) + dayTag(rts.rise) : '—' },
            { label: 'Sets', value: rts?.set ? fmtClock(rts.set, s.hour12) + dayTag(rts.set) : '—' },
            { label: 'Highest', value: rts?.transit ? `${Math.round(rts.transitAlt)}° ${fmtClock(rts.transit, s.hour12)}${dayTag(rts.transit)}` : '—' },
            { label: 'Distance', value: distance },
          ]} />
        ) : null}

        {a.night && series.length ? (
          <View style={{ gap: space.sm }}>
            <T v="label">Height above your horizon tonight</T>
            <AltitudeChart samples={series} night={a.night} color={color} hour12={s.hour12} now={now} />
            <T v="small">Shaded bands are twilight → full darkness. The dashed line is the 10° “clear view” height.</T>
          </View>
        ) : null}

        {id !== 'sun' ? (
          windows.length ? (
            <Section label="Next good views">
              {windows.slice(0, 8).map((w) => (
                <Item key={w.start.getTime()} title={fmtDay(w.start.getTime())} sub={describeWindow(w, s.hour12)} trailing={<T v="mono" style={{ fontSize: 12 }}>{w.mag.toFixed(1)}m</T>} />
              ))}
            </Section>
          ) : (
            <Section label="When can I see it?">
              <Item title={ret?.window ? `Back on ${fmtDay(ret.window.start.getTime())}` : 'Not soon'} sub={ret ? `${ret.reason}${ret.window ? ` ${describeWindow(ret.window, s.hour12)}.` : ''}` : 'Calculating…'} />
            </Section>
          )
        ) : <Card warn>Never look at the Sun directly or through binoculars or a camera. Use certified solar filters only.</Card>}

        {events.length ? <Section label="Coming events">{events.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}</Section> : null}

        {id !== 'sun' && live ? <Seen id={`body-${id}`} name={meta.name} alt={live.alt} az={live.az} sunMax={id === 'moon' ? 90 : id === 'venus' ? 0 : -4} /> : null}
        {id !== 'sun' ? <Button title="Find it with the camera" icon="camera" onPress={() => openAR(`body-${id}`)} /> : null}
      </Screen>
    </View>
  );
}

function Card({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  const { c } = useTheme();
  return <View style={{ borderWidth: 1, borderColor: warn ? c.warn : c.line, borderRadius: 12, padding: 14 }}><Text style={{ fontFamily: F.sans, fontSize: 14, color: warn ? c.warn : c.text2 }}>{children}</Text></View>;
}

function StarDetail({ hip }: { hip: number }) {
  const t = useTracker();
  const now = useNow(60_000);
  const a = useAstro();
  const s = useSettings();
  const { c, mode } = useTheme();
  const star = starByHip(hip);
  const v = useMemo(() => (star && t.observer && a.night ? fixedObjectVisibility(star.ra, star.dec, t.observer, a.night) : null), [star, t.observer, a.night]);
  const series = useMemo(() => (star && t.observer && a.night ? altitudeSeriesFixed(star.ra, star.dec, t.observer, ...chartRange(a.night)) : []), [star, t.observer, a.night]);
  if (!star) return <Screen><BackBar /><Empty icon="star-outline" title="Star not found" body="It may be fainter than the catalogue limit." /></Screen>;
  const at = constellationAt(star.ra, star.dec);
  const spot = t.observer ? pointAltAz(star.ra / 15, star.dec, new Date(now), t.observer) : null;
  const con = constellationById(star.con ?? at?.id ?? '') ?? undefined;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Tag label={`Star${con ? ` · ${con.name}` : ''}${star.bayer ? ` · ${star.bayer}` : ''}`} />
          <T v="display">{star.name ?? `HIP ${star.hip}`}</T>
          <T v="body">Magnitude {star.mag.toFixed(2)}, {brightnessWord(star.mag)} to the naked eye. Colour index {star.bv.toFixed(2)} ({star.bv < 0.3 ? 'blue-white' : star.bv < 0.8 ? 'white-yellow' : star.bv < 1.3 ? 'orange' : 'red'}).</T>
        </View>
        <StarFacts hip={star.hip} bv={star.bv} conId={con?.id ?? at?.id} conName={con?.name ?? at?.name} />
        {v ? (
          <StatGrid items={[
            { label: 'Tonight', value: v.status === 'never' ? 'Never rises' : v.visibleFrom ? `${fmtClock(v.visibleFrom, s.hour12)}–${fmtClock(v.visibleTo!, s.hour12)}` : v.status === 'circumpolar' ? 'All night' : 'Not dark-sky', color: v.visibleFrom ? c.good : c.text3 },
            { label: 'Best month', value: v.bestMonth },
            { label: 'Highest', value: `${Math.round(v.transitAlt)}° ${cardinal(v.transitAz)}` },
            { label: 'At', value: v.transit ? fmtClock(v.transit, s.hour12) : '—' },
            { label: 'Rises', value: v.rise ? fmtClock(v.rise, s.hour12) : v.status === 'circumpolar' ? 'never sets' : '—' },
            { label: 'Sets', value: v.set ? fmtClock(v.set, s.hour12) : '—' },
          ]} />
        ) : null}
        {a.night && series.length ? <View style={{ gap: space.sm }}><T v="label">Height above your horizon tonight</T><AltitudeChart samples={series} night={a.night} color={mode === 'red' ? c.text : c.star} hour12={s.hour12} now={now} minAlt={15} /></View> : null}
        <T v="small">A star is best when it crosses your meridian (due south or north) around midnight. That happens in {v?.bestMonth ?? '—'}. Each month it rises about two hours earlier.</T>
        {con ? <Button title={`Open ${con.name}`} kind="secondary" onPress={() => openBody(`con-${con.id}`)} /> : null}
        {spot ? <Seen id={`star-${star.hip}`} name={star.name ?? `HIP ${star.hip}`} alt={spot.alt} az={spot.az} sunMax={-6} /> : null}
        <Button title="Find it with the camera" icon="camera" onPress={() => openAR(`star-${star.hip}`)} />
      </Screen>
    </View>
  );
}

function ConstellationDetail({ id }: { id: string }) {
  const t = useTracker();
  const now = useNow(60_000);
  const a = useAstro();
  const s = useSettings();
  const { c } = useTheme();
  const k = constellationById(id);
  const v = useMemo(() => (k && t.observer && a.night ? fixedObjectVisibility(k.ra, k.dec, t.observer, a.night) : null), [k, t.observer, a.night]);
  const series = useMemo(() => (k && t.observer && a.night ? altitudeSeriesFixed(k.ra, k.dec, t.observer, ...chartRange(a.night)) : []), [k, t.observer, a.night]);
  if (!k) return <Screen><BackBar /><Empty icon="star-outline" title="Not found" body="Unknown constellation." /></Screen>;
  const stars = starsIn(id).slice(0, 8);
  const spot = t.observer ? pointAltAz(k.ra / 15, k.dec, new Date(now), t.observer) : null;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Tag label="Constellation" />
          <T v="display">{k.name}</T>
          <T v="body">{v?.status === 'never' ? 'This constellation never rises from your latitude.' : `Best seen around ${v?.bestMonth}, when it is highest near midnight.${v?.status === 'tonight' || v?.status === 'circumpolar' ? ' It is up in tonight’s dark sky.' : ''}`}</T>
        </View>
        {a.night && series.length ? <View style={{ gap: space.sm }}><T v="label">Height of its centre tonight</T><AltitudeChart samples={series} night={a.night} color={c.accent} hour12={s.hour12} now={now} minAlt={15} /></View> : null}
        {spot ? <Seen id={`con-${k.id}`} name={k.name} alt={spot.alt} az={spot.az} sunMax={-8} /> : null}
        {stars.length ? (
          <Section label="Named stars">
            {stars.map((st) => <Item key={st.hip} leading={<Glyph kind="star" />} title={st.name!} sub={`${st.bayer || ''} · magnitude ${st.mag.toFixed(1)}`} onPress={() => openBody(`star-${st.hip}`)} />)}
          </Section>
        ) : null}
      </Screen>
    </View>
  );
}

/** Distance, kind of star, constellation family and cluster membership. */
function StarFacts({ hip, bv, conId, conName }: { hip: number; bv: number; conId?: string; conName?: string }) {
  const { c } = useTheme();
  const info = useStarInfo(hip);
  const loaded = info && info !== 'offline' ? info : null;
  const dist = distanceFromParallax(loaded?.plx);
  const kind = starKind(loaded?.sp, bv);
  const fam = conId ? constellationFamily(conId) : undefined;
  const leftYear = dist ? new Date().getFullYear() - Math.round(dist.ly) : null;
  return (
    <>
      <Section label="How far away">
        <View style={{ padding: space.lg, gap: 6 }}>
          {info === undefined ? (
            <><Skeleton width="55%" height={34} r={8} /><Skeleton width="80%" height={12} /></>
          ) : dist ? (
            <>
              <Row gap={8} style={{ alignItems: 'baseline' }}>
                <Text style={{ fontFamily: F.serif, fontSize: 40, color: c.text }}>{fmtLy(dist.ly)}</Text>
                <T v="body">light-years{dist.uncertain ? ' (rough)' : ''}</T>
              </Row>
              <T v="body">{fmtBigKm(dist.km)} · {dist.pc < 100 ? dist.pc.toFixed(1) : Math.round(dist.pc).toLocaleString()} parsecs</T>
              <T v="small">{leftYear != null && leftYear > -10000
                ? `The light you see tonight left it ${leftYear > 0 ? `around ${leftYear}` : `about ${Math.round(dist.ly).toLocaleString()} years ago`}.`
                : `The light you see tonight left it about ${Math.round(dist.ly).toLocaleString()} years ago.`}</T>
            </>
          ) : (
            <T v="small">{info === 'offline' ? 'Distance needs an internet connection the first time (from the SIMBAD star database); it is remembered after that.' : 'No reliable parallax is published for this star, so its distance is not known precisely.'}</T>
          )}
        </View>
      </Section>

      <Section label="What kind of star">
        <View style={{ padding: space.lg, gap: 8 }}>
          {info === undefined ? <><Skeleton width="60%" height={16} /><Skeleton width="90%" height={12} /></> : (
            <>
              <T v="heading">{kind.title}</T>
              {kind.about ? <T v="body">{cap1(kind.about)}.</T> : null}
              <StatGrid items={[
                { label: 'Spectral type', value: loaded?.sp ?? `${kind.letter} (from colour)` },
                { label: 'Surface', value: kind.temp },
                ...(loaded?.otype ? [{ label: 'Type', value: loaded.otype }] : []),
                ...(loaded?.id ? [{ label: 'Catalogue', value: loaded.id }] : []),
              ]} />
            </>
          )}
        </View>
      </Section>

      <Section label="Family">
        <View style={{ padding: space.lg, gap: 8 }}>
          {conName ? <T v="body">In <T v="heading">{conName}</T>{fam ? <>, part of the <T v="heading">{fam.name}</T> of constellations. {fam.blurb}</> : '.'}</T> : null}
          {info === undefined ? <Skeleton width="70%" height={12} /> : loaded?.groups.length ? loaded.groups.map((g) => (
            <Row key={g.name} gap={8}>
              <Tag label={g.type} />
              <T v="body" style={{ flex: 1 }}>Member of {g.name}{g.membership != null && g.membership < 100 ? ` (${g.membership}% likely)` : ''}</T>
            </Row>
          )) : <T v="small">{info === 'offline' ? 'Cluster membership needs an internet connection.' : 'Not known to belong to a star cluster or moving group.'}</T>}
        </View>
      </Section>
    </>
  );
}
const cap1 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
