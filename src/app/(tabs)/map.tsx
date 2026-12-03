import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openAR, openObject } from '@/components/kit';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { LiveMap } from '@/components/LiveMap';
import type { MapStyle } from '@/components/LiveMap.types';
import { Button, Row, Segmented, StatGrid, T, Tag, tap } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { useFlight } from '@/hooks/useFlight';
import { useTrack } from '@/hooks/useTrack';
import { useTrail } from '@/hooks/useTrail';
import { flightProgress } from '@/lib/adsb';
import { flightLevel, fmtClock, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { makeCtx, satLook } from '@/lib/orbit';
import { classify, SAT_TYPES, typeMeta, type SatType } from '@/lib/satinfo';
import type { IconName } from '@/components/ui';
import { setSettings, useSettings } from '@/store/settings';
import { F, kindColor, radius, space, useTheme } from '@/theme';

type Filter = 'air' | 'sat' | 'all';
type Obj = ReturnType<typeof useTracker>['objects'][number];

const WORLD_MS = 2000;

/** Every loaded satellite, wherever it is on Earth, recomputed every couple of seconds (only while worldwide mode is on). */
function useWorldSats(on: boolean, keep: (norad: number) => boolean) {
  const t = useTracker();
  const bucket = on ? Math.floor(t.now / WORLD_MS) : 0;
  return useMemo(() => {
    if (!on) return [] as Obj[];
    const ctx = makeCtx(new Date(bucket * WORLD_MS), t.observer ?? { lat: 0, lon: 0, altM: 0 });
    const out: Obj[] = [];
    for (const d of t.satDefs.values()) {
      if (!keep(d.norad)) continue;
      const l = satLook(d, ctx);
      if (!l || !Number.isFinite(l.lat) || !Number.isFinite(l.lon)) continue;
      out.push({ kind: 'sat', id: `sat-${d.norad}`, name: d.name, sub: `NORAD ${d.norad}`, az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600, lat: l.lat, lon: l.lon, sunlit: l.sunlit });
    }
    return out;
  }, [on, bucket, t.satDefs, t.observer, keep]);
}

export default function MapScreen() {
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // filter, basemap and scope are remembered between launches
  const filter: Filter = s.mapFilter, style: MapStyle = s.mapStyle, scope = s.mapScope;
  const setFilter = (v: Filter) => setSettings({ mapFilter: v });
  const setStyle = (v: MapStyle) => setSettings({ mapStyle: v });
  const [sel, setSel] = useState<string | null>(null);
  const showSats = filter !== 'air';
  const worldOn = showSats && scope === 'world';
  // satellite families (station, comms, navigation…), worked out once per loaded catalogue
  const typeOf = useMemo(() => {
    const m = new Map<number, SatType>();
    for (const d of t.satDefs.values()) m.set(d.norad, classify(d.name, d.group));
    return m;
  }, [t.satDefs]);
  const typeCounts = useMemo(() => {
    const m = new Map<SatType, number>();
    for (const v of typeOf.values()) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  }, [typeOf]);
  const typesKey = s.mapSatTypes.join(',');
  const keep = React.useCallback((norad: number) => {
    if (!typesKey) return true;
    return typesKey.split(',').includes(typeOf.get(norad) ?? 'other');
  }, [typesKey, typeOf]);
  const [typesOpen, setTypesOpen] = useState(false);
  const toggleType = (id: SatType) => {
    const cur = s.mapSatTypes;
    setSel(null);
    setSettings({ mapSatTypes: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  const world = useWorldSats(worldOn, keep);

  // aircraft are always local; satellites are either those above your horizon or (worldwide) a separate, lighter layer
  const objects = useMemo(() => t.objects.filter((x) => (x.kind === 'air' ? filter !== 'sat' : showSats && !worldOn && x.el > 0 && keep(Number(x.id.slice(4))))), [t.objects, filter, showSats, worldOn, keep]);
  // a selection that is no longer on the map (filter or scope changed, aircraft out of range) simply shows no card
  const o = t.objects.find((x) => x.id === sel) ?? (worldOn ? world.find((x) => x.id === sel) : undefined);
  const ahead = useTrail(o, 900).ground;
  const flight = useFlight(o?.kind === 'air' ? o.id.slice(4) : undefined, o?.name);
  const prog = o?.kind === 'air' ? flightProgress(flight ?? null, o.lat, o.lon, o.speedKmh / 1.852, t.now) : null;
  const route = flight?.origin?.lat != null && flight.origin.lon != null && flight.destination?.lat != null && flight.destination.lon != null
    ? { from: { latitude: flight.origin.lat, longitude: flight.origin.lon, code: flight.origin.iata ?? flight.origin.icao ?? '' }, to: { latitude: flight.destination.lat, longitude: flight.destination.lon, code: flight.destination.iata ?? flight.destination.icao ?? '' } }
    : null;
  const routeLine = flight ? [flight.airline, flight.origin && flight.destination ? `${flight.origin.iata ?? flight.origin.icao} → ${flight.destination.iata ?? flight.destination.icao}` : null, prog?.etaT ? `ETA ${fmtClock(prog.etaT, s.hour12)}` : null].filter(Boolean).join(' · ') : '';
  // Flightradar-style trail: every waypoint flown since take-off (OpenSky), then what this app has seen since, then now
  const track = useTrack(o?.kind === 'air' ? o.id.slice(4) : undefined);
  const history = useMemo(() => {
    if (o?.kind !== 'air') return undefined;
    const seen = t.trails.get(o.id.slice(4)) ?? [];
    const lastT = track?.length ? track[track.length - 1].t : 0;
    const pts = [...(track ?? []), ...seen.filter((p) => p.t > lastT)].map((p) => ({ latitude: p.lat, longitude: p.lon, altFt: p.altFt }));
    pts.push({ latitude: o.lat, longitude: o.lon, altFt: o.altKm / 0.0003048 });
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o?.id, o?.lat, o?.lon, track, t.planeFetchedAt]);
  const count = { air: t.objects.filter((x) => x.kind === 'air').length, sat: worldOn ? world.length : objects.filter((x) => x.kind === 'sat').length };
  const selType = o?.kind === 'sat' ? typeMeta(typeOf.get(Number(o.id.slice(4))) ?? 'other') : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0A' }}>
      <LiveMap observer={t.observer} objects={objects} world={world} scope={worldOn ? 'world' : 'nearby'} selectedId={o ? sel : null} onSelect={setSel} history={history} flown={!!track?.length} ahead={route ? undefined : ahead} route={route} style={style} c={c} />

      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Glass scheme="dark" strong radius={radius.lg} style={styles.bar}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
              <Text style={{ fontFamily: F.serif, fontSize: 26, color: '#EDE9E1' }}>Live map</Text>
              <Text numberOfLines={1} style={{ fontFamily: F.mono, fontSize: 11, color: 'rgba(237,233,225,0.6)' }}>
                {t.planeStatus === 'ok' ? (t.planeCount === 0 ? 'no aircraft nearby' : `${count.air} aircraft`) : t.planeStatus === 'error' ? `aircraft feed offline${t.planeError ? ` (${t.planeError})` : ''}` : t.planeStatus === 'off' ? 'aircraft off' : 'loading aircraft…'} · {count.sat} satellites {worldOn ? 'worldwide' : 'up'}
              </Text>
            </View>
            <Row gap={6}>
              {(['minimal', 'satellite', 'light'] as MapStyle[]).map((m) => (
                <GlassIcon key={m} size={34} label={`${m} map`} active={style === m} accent={c.accent} onPress={() => { tap(); setStyle(m); }}>
                  <Ionicons name={m === 'minimal' ? 'moon-outline' : m === 'satellite' ? 'earth' : 'sunny-outline'} size={15} color={style === m ? c.accent : '#EDE9E1'} />
                </GlassIcon>
              ))}
            </Row>
          </Row>
          <View style={{ marginTop: 10 }}>
            <Segmented value={filter} onChange={(v) => { setFilter(v); setSel(null); }} options={[{ value: 'air', label: 'Aircraft' }, { value: 'sat', label: 'Satellites' }, { value: 'all', label: 'Both' }]} />
          </View>
          {showSats ? (
            <Row gap={6} style={{ marginTop: 8 }}>
              <Text style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.6, color: 'rgba(237,233,225,0.55)', marginRight: 2 }}>SATELLITES</Text>
              {(['world', 'nearby'] as const).map((v) => (
                <Squish key={v} onPress={() => { tap(); setSel(null); setSettings({ mapScope: v }); }} scaleTo={0.92} accessibilityRole="button" accessibilityState={{ selected: scope === v }}
                  style={[styles.scope, scope === v ? styles.scopeOn : null]}>
                  <Ionicons name={v === 'world' ? 'globe-outline' : 'navigate-outline'} size={12} color={scope === v ? '#EDE9E1' : 'rgba(237,233,225,0.55)'} />
                  <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: scope === v ? '#EDE9E1' : 'rgba(237,233,225,0.55)' }}>{v === 'world' ? 'Worldwide' : 'Above me'}</Text>
                </Squish>
              ))}
              <View style={{ flex: 1 }} />
              <Squish onPress={() => { tap(); setTypesOpen(!typesOpen); }} scaleTo={0.92} accessibilityRole="button" accessibilityLabel="Filter satellite types"
                style={[styles.scope, typesOpen || s.mapSatTypes.length ? styles.scopeOn : null]}>
                <Ionicons name="funnel-outline" size={12} color={s.mapSatTypes.length ? c.accent : '#EDE9E1'} />
                <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: '#EDE9E1' }}>{s.mapSatTypes.length ? `${s.mapSatTypes.length} types` : 'Types'}</Text>
              </Squish>
            </Row>
          ) : null}
          {showSats && typesOpen ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8, marginHorizontal: -space.md }} contentContainerStyle={{ gap: 6, paddingHorizontal: space.md }}>
              <Squish onPress={() => { tap(); setSel(null); setSettings({ mapSatTypes: [] }); }} scaleTo={0.92} style={[styles.scope, !s.mapSatTypes.length ? styles.scopeOn : null]}>
                <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: '#EDE9E1' }}>All</Text>
              </Squish>
              {SAT_TYPES.filter((x) => typeCounts.get(x.id)).map((x) => {
                const on = s.mapSatTypes.includes(x.id);
                return (
                  <Squish key={x.id} onPress={() => { tap(); toggleType(x.id); }} scaleTo={0.92} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.scope, on ? styles.scopeOn : null]}>
                    <Ionicons name={x.icon as IconName} size={12} color={on ? c.accent : 'rgba(237,233,225,0.7)'} />
                    <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: on ? '#EDE9E1' : 'rgba(237,233,225,0.7)' }}>{x.label} {typeCounts.get(x.id)}</Text>
                  </Squish>
                );
              })}
            </ScrollView>
          ) : null}
        </Glass>
      </View>

      {o ? (
        <Glass scheme="dark" strong radius={radius.lg} style={[styles.sheet, { bottom: insets.bottom + 92 }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Tag label={o.kind === 'air' ? (o.type ?? 'Aircraft') : selType?.label ?? 'Satellite'} icon={selType ? selType.icon as IconName : undefined} color={kindColor(c, o.kind)} />
            <Squish onPress={() => setSel(null)} hitSlop={10} scaleTo={0.8}><Ionicons name="close" size={18} color="rgba(237,233,225,0.6)" /></Squish>
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <T v="serif" numberOfLines={1} color="#EDE9E1">{o.name}</T>
              <T v="small" numberOfLines={1} color="rgba(237,233,225,0.6)">{o.sub}</T>
              {routeLine ? <T v="small" numberOfLines={1} color="rgba(237,233,225,0.85)">{routeLine}</T> : null}
            </View>
            {o.kind === 'air' && o.vrFpm ? <Tag label={o.vrFpm > 300 ? 'Climbing' : o.vrFpm < -300 ? 'Descending' : 'Level'} icon={o.vrFpm > 300 ? 'trending-up' : o.vrFpm < -300 ? 'trending-down' : 'remove'} /> : null}
          </Row>
          <View style={{ marginTop: space.md }}>
            <StatGrid cols={3} items={o.kind === 'air' ? [
              { label: 'Altitude', value: flightLevel(Math.round(o.altKm / 0.0003048)) },
              { label: 'Speed', value: `${Math.round(o.speedKmh / 1.852)}`, unit: 'kt' },
              { label: 'Heading', value: o.track != null ? `${Math.round(o.track)}°` : '—' },
              { label: 'From you', value: fmtDist(o.rangeKm, s.units) },
              { label: 'Elevation', value: `${Math.round(o.el)}°` },
              { label: 'Look', value: cardinal(o.az) },
            ] : [
              { label: 'Altitude', value: fmtDist(o.altKm, s.units) },
              { label: 'Speed', value: fmtSpeedKmh(o.speedKmh, s.units) },
              { label: 'Lighting', value: o.sunlit ? 'Sunlit' : 'Shadow' },
              { label: 'From you', value: fmtDist(o.rangeKm, s.units) },
              { label: 'Elevation', value: `${Math.round(o.el)}°` },
              { label: 'Look', value: cardinal(o.az) },
            ]} />
          </View>
          <Row gap={space.sm} style={{ marginTop: space.md }}>
            <Button title="Find in sky" icon="camera" small onPress={() => openAR(o.id)} style={{ flex: 1 }} />
            <Button title="Details" small kind="glass" onPress={() => openObject(o.id)} style={{ flex: 1 }} />
          </Row>
        </Glass>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg },
  bar: { padding: space.md },
  sheet: { position: 'absolute', left: space.lg, right: space.lg, padding: space.lg },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  scopeOn: { backgroundColor: 'rgba(237,233,225,0.16)', borderColor: 'rgba(237,233,225,0.35)' },
});
