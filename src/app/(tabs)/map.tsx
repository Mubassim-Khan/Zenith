import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openAR, openObject } from '@/components/kit';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { LiveMap } from '@/components/LiveMap';
import type { MapStyle } from '@/components/LiveMap.types';
import { Button, Row, Segmented, StatGrid, T, Tag, tap } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { useFlight } from '@/hooks/useFlight';
import { useTrail } from '@/hooks/useTrail';
import { flightProgress } from '@/lib/adsb';
import { flightLevel, fmtClock, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { useSettings } from '@/store/settings';
import { F, kindColor, radius, space, useTheme } from '@/theme';

type Filter = 'air' | 'sat' | 'all';

export default function MapScreen() {
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<Filter>('air');
  const [style, setStyle] = useState<MapStyle>('minimal');
  const [sel, setSel] = useState<string | null>(null);

  const objects = useMemo(() => t.objects.filter((o) => filter === 'all' || o.kind === filter), [t.objects, filter]);
  const o = t.objects.find((x) => x.id === sel);
  const ahead = useTrail(o, 900).ground;
  const flight = useFlight(o?.kind === 'air' ? o.id.slice(4) : undefined, o?.name);
  const prog = o?.kind === 'air' ? flightProgress(flight ?? null, o.lat, o.lon, o.speedKmh / 1.852, t.now) : null;
  const route = flight?.origin?.lat != null && flight.origin.lon != null && flight.destination?.lat != null && flight.destination.lon != null
    ? { from: { latitude: flight.origin.lat, longitude: flight.origin.lon, code: flight.origin.iata ?? flight.origin.icao ?? '' }, to: { latitude: flight.destination.lat, longitude: flight.destination.lon, code: flight.destination.iata ?? flight.destination.icao ?? '' } }
    : null;
  const routeLine = flight ? [flight.airline, flight.origin && flight.destination ? `${flight.origin.iata ?? flight.origin.icao} → ${flight.destination.iata ?? flight.destination.icao}` : null, prog?.etaT ? `ETA ${fmtClock(prog.etaT, s.hour12)}` : null].filter(Boolean).join(' · ') : '';
  const history = o?.kind === 'air' ? (t.trails.get(o.id.slice(4)) ?? []).map((p) => ({ latitude: p.lat, longitude: p.lon, altFt: p.altFt })).concat([{ latitude: o.lat, longitude: o.lon, altFt: o.altKm / 0.0003048 }]) : undefined;
  const count = { air: t.objects.filter((x) => x.kind === 'air').length, sat: t.objects.filter((x) => x.kind === 'sat' && x.el > 0).length };

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0A' }}>
      <LiveMap observer={t.observer} objects={objects} selectedId={sel} onSelect={setSel} history={history} ahead={route ? undefined : ahead} route={route} style={style} c={c} />

      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Glass scheme="dark" strong radius={radius.lg} style={styles.bar}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View>
              <Text style={{ fontFamily: F.serif, fontSize: 26, color: '#EDE9E1' }}>Live map</Text>
              <Text style={{ fontFamily: F.mono, fontSize: 11, color: 'rgba(237,233,225,0.6)' }}>
                {t.planeStatus === 'ok' ? (t.planeCount === 0 ? 'no aircraft reported near you' : `${count.air} aircraft`) : t.planeStatus === 'error' ? `aircraft feed offline${t.planeError ? ` (${t.planeError})` : ''}` : t.planeStatus === 'off' ? 'aircraft off' : 'loading aircraft…'} · {count.sat} satellites up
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
        </Glass>
      </View>

      {o ? (
        <Glass scheme="dark" strong radius={radius.lg} style={[styles.sheet, { bottom: insets.bottom + 92 }]}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Tag label={o.kind === 'air' ? (o.type ?? 'Aircraft') : 'Satellite'} color={kindColor(c, o.kind)} />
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
            <Button title="Find in sky" icon="scan" small onPress={() => openAR(o.id)} style={{ flex: 1 }} />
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
});
