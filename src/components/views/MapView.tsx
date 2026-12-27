import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openAR, openObject } from '@/components/kit';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { LiveMap } from '@/components/LiveMap';
import { Marquee } from '@/components/Marquee';
import type { MapStyle, Orbits } from '@/components/LiveMap.types';
import { FoldButton, ModeSwitch } from '@/components/views/ModeSwitch';
import { Button, Row, Segmented, StatGrid, T, Tag, tap } from '@/components/ui';
import { useNow } from '@/hooks/clock';
import { useLive } from '@/hooks/live';
import { useTracker, type Obj } from '@/hooks/tracker';
import { useWorldPlanes } from '@/hooks/useWorldPlanes';
import { useFlight } from '@/hooks/useFlight';
import { useTrack } from '@/hooks/useTrack';
import { useTrail } from '@/hooks/useTrail';
import { flightProgress, planeAt } from '@/lib/adsb';
import { flightLevel, fmtClock, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal, destination, distanceKm } from '@/lib/geo';
import { makeCtx, overGround, satLook } from '@/lib/orbit';
import { classify, SAT_TYPES, typeMeta, type SatType } from '@/lib/satinfo';
import type { IconName } from '@/components/ui';
import { setSettings, useSettings } from '@/store/settings';
import { F, kindColor, radius, space, useTheme } from '@/theme';

type Filter = 'air' | 'sat' | 'all';

/** how often the world's satellites are worked out again; in between the map moves them itself */
const WORLD_MS = 30_000;
/** the world's aircraft move ~2.5 km in 10 s: invisible at world zoom, and each update ships ~300 kB to the map */
const WORLD_AIR_MS = 10_000;

type Spot = ReturnType<typeof overGround>;
/** Every loaded satellite, wherever it is on Earth: where it is now and half a minute on (only while worldwide mode is on). */
function useWorldSats(on: boolean, keep: (norad: number) => boolean): Orbits | undefined {
  const { satDefs } = useTracker();
  const t0 = useNow(WORLD_MS, on);
  const last = useRef<{ t: number; at: Map<unknown, Spot> }>({ t: 0, at: new Map() });
  return useMemo(() => {
    if (!on) return undefined;
    const ids: string[] = [], p: number[] = [], t = Math.floor(t0 / WORLD_MS) * WORLD_MS, t1 = t + WORLD_MS;
    // the end of the last stretch is the start of this one: each position is worked out once
    const known = last.current.t === t ? last.current.at : null, next = new Map<unknown, Spot>();
    for (const d of satDefs.values()) {
      if (!keep(d.norad)) continue;
      const a = known?.get(d.rec) ?? overGround(d, t), b = overGround(d, t1);
      if (!a || !b) continue;
      next.set(d.rec, b);
      ids.push(`sat-${d.norad}`);
      p.push(+a.lon.toFixed(3), +a.lat.toFixed(3), Math.round(a.altKm), +b.lon.toFixed(3), +b.lat.toFixed(3), Math.round(b.altKm));
    }
    last.current = { t: t1, at: next };
    return { t0: t, dt: WORLD_MS, ids, p };
  }, [on, t0, satDefs, keep]);
}

/** Earth tab, "Live map": aircraft around you and satellites above you (or worldwide), live. */
export function MapView() {
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // filter, basemap and scope are remembered between launches
  const filter: Filter = s.mapFilter, style: MapStyle = s.mapStyle, scope = s.mapScope;
  const setFilter = (v: Filter) => setSettings({ mapFilter: v });
  const setStyle = (v: MapStyle) => setSettings({ mapStyle: v });
  const [sel, setSel] = useState<string | null>(null);
  // hidden behind the imagery view it stays mounted, but nothing in it moves
  const active = s.exploreMode === 'map';
  const lv = useLive(active);
  const showSats = filter !== 'air';
  const worldOn = showSats && scope === 'world' && active;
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
  const [folded, setFolded] = useState(false); // the selection card as one slim strip
  const toggleType = (id: SatType) => {
    const cur = s.mapSatTypes;
    setSel(null);
    setSettings({ mapSatTypes: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };

  // ---- every aircraft in the world (Worldwide + aircraft shown), only while this view is actually on screen
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const world = useWorldSats(worldOn && focused, keep);
  const airWorld = scope === 'world' && filter !== 'sat' && s.planesOn;
  const wp = useWorldPlanes(airWorld && focused && s.exploreMode === 'map');
  const airBucket = airWorld ? Math.floor(lv.now / WORLD_AIR_MS) : 0;
  const nearIds = useMemo(() => new Set(lv.objects.filter((x) => x.kind === 'air').map((x) => x.id)), [lv.objects]);
  const worldAir = useMemo(() => {
    if (!airWorld || !wp.feed) return [] as Obj[];
    const now = airBucket * WORLD_AIR_MS, feed = wp.feed, out: Obj[] = [];
    for (const p of feed.planes) {
      const id = `air-${p.hex}`;
      if (nearIds.has(id) || p.lat == null || p.lon == null) continue;
      // dead reckoning only (cheap enough for 10,000 aircraft); the full sky position is worked out for the selected one
      const age = Math.max(0, (now - feed.fetchedAt) / 1000 + (p.seen_pos ?? 0));
      const pos = p.track != null && p.gs ? destination(p.lat, p.lon, p.track, (p.gs * 1.852 * Math.min(age, 600)) / 3600) : { lat: p.lat, lon: p.lon };
      const altFt = typeof (p.alt_geom ?? p.alt_baro) === 'number' ? (p.alt_geom ?? p.alt_baro) as number : 0;
      out.push({ kind: 'air', id, name: (p.flight ?? '').trim() || p.hex.toUpperCase(), sub: [p.country, `ICAO ${p.hex.toUpperCase()}`].filter(Boolean).join(' · '),
        az: 0, el: -90, rangeKm: 0, altKm: altFt * 0.0003048, speedKmh: (p.gs ?? 0) * 1.852, lat: pos.lat, lon: pos.lon, track: p.track ?? null, vrFpm: p.baro_rate });
    }
    return out;
  }, [airWorld, wp.feed, airBucket, nearIds]);
  // a far-away aircraft you tapped: its exact position and where it is in your sky, every second
  const farSel = useMemo(() => {
    if (!sel || !wp.feed || !t.observer || nearIds.has(sel) || !sel.startsWith('air-')) return undefined;
    const raw = wp.feed.planes.find((p) => `air-${p.hex}` === sel);
    const l = raw ? planeAt(raw, wp.feed.fetchedAt, lv.now, t.observer) : null;
    if (!raw || !l) return undefined;
    return { kind: 'air', id: sel, name: l.call, sub: [raw.country, `ICAO ${raw.hex.toUpperCase()}`].filter(Boolean).join(' · '), az: l.az, el: l.el,
      rangeKm: distanceKm(t.observer.lat, t.observer.lon, l.lat, l.lon), altKm: l.altFt * 0.0003048, speedKmh: l.gsKt * 1.852, lat: l.lat, lon: l.lon, track: l.track, vrFpm: l.vrFpm } as Obj;
  }, [sel, wp.feed, lv.now, t.observer, nearIds]);

  // aircraft are always local; satellites are either those above your horizon or (worldwide) a separate, lighter layer
  const objects = useMemo(() => {
    const near = lv.objects.filter((x) => (x.kind === 'air' ? filter !== 'sat' : showSats && !worldOn && x.el > 0 && keep(Number(x.id.slice(4)))));
    return farSel ? [...near, farSel] : near;
  }, [lv.objects, filter, showSats, worldOn, keep, farSel]);
  // a satellite you tapped on the far side of the world: everything about it, every second
  const farSat = useMemo(() => {
    if (!worldOn || !sel?.startsWith('sat-') || !t.observer) return undefined;
    const d = t.satDefs.get(Number(sel.slice(4)));
    const l = d && keep(d.norad) ? satLook(d, makeCtx(new Date(lv.now), t.observer)) : null;
    if (!d || !l) return undefined;
    return { kind: 'sat', id: sel, name: d.name, sub: `NORAD ${d.norad}`, az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600, lat: l.lat, lon: l.lon, sunlit: l.sunlit } as Obj;
  }, [worldOn, sel, t.satDefs, t.observer, keep, lv.now]);
  // a selection that is no longer on the map (filter or scope changed, aircraft out of range) simply shows no card
  const o = lv.objects.find((x) => x.id === sel) ?? farSel ?? farSat;
  const far = !!o && o === farSel;
  const ahead = useTrail(o, 900).ground;
  const flight = useFlight(o?.kind === 'air' ? o.id.slice(4) : undefined, o?.name);
  const prog = o?.kind === 'air' ? flightProgress(flight ?? null, o.lat, o.lon, o.speedKmh / 1.852, lv.now) : null;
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
  const count = { air: lv.objects.filter((x) => x.kind === 'air').length + worldAir.length, sat: worldOn ? world?.ids.length ?? 0 : objects.filter((x) => x.kind === 'sat').length };
  const airText = airWorld && wp.status === 'limited' ? `world aircraft paused till ${fmtClock(wp.until ?? 0, s.hour12)}` : airWorld && wp.status === 'loading' ? 'loading the world’s aircraft…' : airWorld && wp.feed ? `${count.air.toLocaleString()} aircraft worldwide` : t.planeStatus === 'ok' ? (t.planeCount === 0 ? 'no aircraft nearby' : `${count.air} aircraft`) : t.planeStatus === 'error' ? `aircraft feed offline${t.planeError ? ` (${t.planeError})` : ''}` : t.planeStatus === 'off' ? 'aircraft off' : 'loading aircraft…';
  const statusText = `${airText} · ${count.sat} satellites ${worldOn ? 'worldwide' : 'up'}`;
  const selType = o?.kind === 'sat' ? typeMeta(typeOf.get(Number(o.id.slice(4))) ?? 'other') : null;

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0A' }}>
      <LiveMap observer={t.observer} objects={objects} orbits={world} globe={s.mapGlobe} live={focused && active} worldAir={worldAir} scope={scope === 'street' ? 'street' : scope === 'world' && (showSats || airWorld) ? 'world' : 'nearby'} selectedId={o ? sel : null} onSelect={(id) => { if (id) setSel(id); }} history={history} flown={!!track?.length} ahead={route ? undefined : ahead} route={route} style={style} c={c} />

      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Glass scheme="dark" strong radius={radius.lg} style={styles.bar}>
          <Row gap={8}>
            <ModeSwitch />
            <FoldButton />
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 8 }}>
            <Marquee containerStyle={{ flex: 1, marginRight: 8 }} style={{ fontFamily: F.mono, fontSize: 11, color: 'rgba(237,233,225,0.6)' }}>
              {statusText}
            </Marquee>
            {s.topPanel ? (
              <Row gap={6}>
                {scope === 'world' ? (
                  <GlassIcon size={30} label={s.mapGlobe ? 'Show a flat map' : 'Show a globe'} active={s.mapGlobe} accent={c.accent} onPress={() => { tap(); setSettings({ mapGlobe: !s.mapGlobe }); }}>
                    <Ionicons name="globe-outline" size={14} color={s.mapGlobe ? c.accent : '#EDE9E1'} />
                  </GlassIcon>
                ) : null}
                {(['minimal', 'satellite', 'light'] as MapStyle[]).map((m) => (
                  <GlassIcon key={m} size={30} label={`${m} map`} active={style === m} accent={c.accent} onPress={() => { tap(); setStyle(m); }}>
                    <Ionicons name={m === 'minimal' ? 'moon-outline' : m === 'satellite' ? 'earth' : 'sunny-outline'} size={14} color={style === m ? c.accent : '#EDE9E1'} />
                  </GlassIcon>
                ))}
              </Row>
            ) : null}
          </Row>
          {s.topPanel ? (
            <View style={{ marginTop: 10 }}>
              <Segmented value={filter} onChange={(v) => { setFilter(v); setSel(null); }} options={[{ value: 'air', label: 'Aircraft' }, { value: 'sat', label: 'Satellites' }, { value: 'all', label: 'Both' }]} />
            </View>
          ) : null}
          {s.topPanel ? (
            <Row gap={6} style={{ marginTop: 8 }}>
              {(['world', 'nearby', 'street'] as const).map((v) => (
                <Squish key={v} onPress={() => { tap(); setSel(null); setSettings({ mapScope: v }); }} scaleTo={0.92} accessibilityRole="button" accessibilityState={{ selected: scope === v }}
                  style={[styles.scope, scope === v ? styles.scopeOn : null]}>
                  <Ionicons name={v === 'world' ? 'globe-outline' : v === 'nearby' ? 'navigate-outline' : 'business-outline'} size={12} color={scope === v ? '#EDE9E1' : 'rgba(237,233,225,0.55)'} />
                  <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: scope === v ? '#EDE9E1' : 'rgba(237,233,225,0.55)' }}>{v === 'world' ? 'World' : v === 'nearby' ? 'Near me' : 'Street 3D'}</Text>
                </Squish>
              ))}
              <View style={{ flex: 1 }} />
              {showSats ? <Squish onPress={() => { tap(); setTypesOpen(!typesOpen); }} scaleTo={0.92} accessibilityRole="button" accessibilityLabel="Filter satellite types"
                style={[styles.scope, typesOpen || s.mapSatTypes.length ? styles.scopeOn : null]}>
                <Ionicons name="funnel-outline" size={12} color={s.mapSatTypes.length ? c.accent : '#EDE9E1'} />
                <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: '#EDE9E1' }}>{s.mapSatTypes.length ? `${s.mapSatTypes.length} types` : 'Types'}</Text>
              </Squish> : null}
            </Row>
          ) : null}
          {showSats && typesOpen && s.topPanel ? (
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
        <Glass scheme="dark" strong radius={radius.lg} style={[styles.sheet, folded ? styles.sheetFolded : null, { bottom: insets.bottom + 92 }]}>
          {folded ? (
            <>
              <Row style={{ justifyContent: 'space-between' }} gap={8}>
                <Row gap={8} style={{ flex: 1 }}>
                  <T v="heading" numberOfLines={1} color="#EDE9E1" style={{ flexShrink: 1 }}>{o.kind === 'air' ? (flight?.flightNo ?? o.name) : o.name}</T>
                  <T v="small" numberOfLines={1} color="rgba(237,233,225,0.6)" style={{ flexShrink: 1 }}>{o.kind === 'air' ? (flight?.airline ?? o.type ?? '') : selType?.one ?? ''}</T>
                </Row>
                <Squish onPress={() => { tap(); setFolded(false); }} hitSlop={10} scaleTo={0.8} accessibilityLabel="Expand details"><Ionicons name="chevron-up" size={20} color="rgba(237,233,225,0.8)" /></Squish>
                <Squish onPress={() => setSel(null)} hitSlop={10} scaleTo={0.8} accessibilityLabel="Stop tracking"><Ionicons name="close" size={18} color="rgba(237,233,225,0.6)" /></Squish>
              </Row>
              {o.kind === 'air' && flight?.origin && flight.destination ? (
                <View style={{ marginTop: 8, gap: 5 }}>
                  <Row gap={10}>
                    <Text style={styles.code}>{flight.origin.iata ?? flight.origin.icao ?? '—'}</Text>
                    <View style={{ flex: 1, height: 18, justifyContent: 'center' }}>
                      <View style={{ height: 2, borderRadius: 1, backgroundColor: 'rgba(237,233,225,0.2)' }} />
                      <View style={{ position: 'absolute', left: 0, height: 2, borderRadius: 1, width: `${Math.round((prog?.fraction ?? 0) * 100)}%`, backgroundColor: c.plane }} />
                      <View style={{ position: 'absolute', left: `${Math.round((prog?.fraction ?? 0) * 100)}%`, marginLeft: -9 }}><Ionicons name="airplane" size={18} color={c.plane} style={{ transform: [{ rotate: '90deg' }] }} /></View>
                    </View>
                    <Text style={styles.code}>{flight.destination.iata ?? flight.destination.icao ?? '—'}</Text>
                  </Row>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="small" color="rgba(237,233,225,0.7)">{prog?.departedT ? `Dep ${fmtClock(prog.departedT, s.hour12)}` : 'Dep —'}</T>
                    {prog ? <T v="small" color="rgba(237,233,225,0.5)">{Math.round(prog.fraction * 100)}%</T> : null}
                    <T v="small" color="rgba(237,233,225,0.7)">{prog?.etaT ? `Arr ${fmtClock(prog.etaT, s.hour12)}` : 'Arr —'}</T>
                  </Row>
                </View>
              ) : (
                <T v="small" color="rgba(237,233,225,0.7)" style={{ marginTop: 6 }} numberOfLines={1}>
                  {o.kind === 'air'
                    ? `${flightLevel(Math.round(o.altKm / 0.0003048))} · ${Math.round(o.speedKmh / 1.852)} kt${o.track != null ? ` · ${Math.round(o.track)}°` : ''}${flight === undefined ? ' · looking up route…' : ''}`
                    : `${fmtDist(o.altKm, s.units)} up · ${o.sunlit ? 'sunlit' : 'in shadow'} · ${Math.round(o.el)}° ${cardinal(o.az)}`}
                </T>
              )}
            </>
          ) : (
          <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Tag label={o.kind === 'air' ? (o.type ?? 'Aircraft') : selType?.one ?? 'Satellite'} icon={selType ? selType.icon as IconName : undefined} color={kindColor(c, o.kind)} />
            <Row gap={14}>
              <Squish onPress={() => { tap(); setFolded(true); }} hitSlop={10} scaleTo={0.8} accessibilityLabel="Collapse details"><Ionicons name="chevron-down" size={20} color="rgba(237,233,225,0.8)" /></Squish>
              <Squish onPress={() => setSel(null)} hitSlop={10} scaleTo={0.8} accessibilityLabel="Stop tracking"><Ionicons name="close" size={18} color="rgba(237,233,225,0.6)" /></Squish>
            </Row>
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <T v="serif" numberOfLines={1} color="#EDE9E1">{o.name}</T>
              <Marquee style={{ fontFamily: F.sans, fontSize: 13, color: 'rgba(237,233,225,0.6)' }}>{o.sub}</Marquee>
              {routeLine ? <Marquee style={{ fontFamily: F.sans, fontSize: 13, color: 'rgba(237,233,225,0.85)' }}>{routeLine}</Marquee> : null}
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
          {far ? (
            <T v="small" color="rgba(237,233,225,0.6)" style={{ marginTop: space.md }}>{o.el > 0 ? 'Above your horizon, but too far away to see.' : 'Below your horizon, too far away to see from here.'} Worldwide positions come from OpenSky and can be up to a minute old.</T>
          ) : (
            <Row gap={space.sm} style={{ marginTop: space.md }}>
              <Button title="Find in sky" icon="camera" small onPress={() => openAR(o.id)} style={{ flex: 1 }} />
              <Button title="Details" small kind="glass" onPress={() => openObject(o.id)} style={{ flex: 1 }} />
            </Row>
          )}
          </>
          )}
        </Glass>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg },
  bar: { padding: space.md },
  sheet: { position: 'absolute', left: space.lg, right: space.lg, padding: space.lg },
  sheetFolded: { paddingVertical: space.md },
  code: { fontFamily: F.monoMedium, fontSize: 15, color: '#EDE9E1', letterSpacing: 0.5 },
  scope: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  scopeOn: { backgroundColor: 'rgba(237,233,225,0.16)', borderColor: 'rgba(237,233,225,0.35)' },
});
