import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EarthMap } from '@/components/earth/EarthMap';
import type { EarthState } from '@/components/earth/earthHtml';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { Skeleton, tap, type IconName } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import {
  activeStorms, ageText, DAILY_TRUE, EARTH_LAYERS, GEO, geoLayerFor, latestTime, layerMeta, layersNeeded, photoInfo, searchPlaces, stepTime, tilesFor,
  type EarthLayerId, type PhotoInfo, type Place, type Storm,
} from '@/lib/earth';
import { setSettings, useSettings } from '@/store/settings';
import { F, radius, space, useTheme } from '@/theme';

const INK = '#EDE9E1', DIM = 'rgba(237,233,225,0.6)', FAINT = 'rgba(237,233,225,0.4)';
const START_ZOOM: Record<EarthLayerId, number> = { detail: 13, today: 5, live: 3.2, infrared: 3.2, night: 5 };
const LIVE_STEP_MIN = 60;
const todayUTC = () => new Date().toISOString().slice(0, 10);

/** "3 Dec 2026" / "16:20" in the phone's time zone */
const fmtDate = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = (ms: number, h12: boolean) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: h12 });

export default function EarthScreen() {
  const s = useSettings();
  const t = useTracker();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const layer = s.earthLayer;
  const meta = layerMeta(layer);

  // newest time GIBS has, per GIBS layer
  const [latest, setLatest] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [back, setBack] = useState(0); // steps back in time from the newest (days, or hours for live layers)
  const refresh = useCallback(async (id: EarthLayerId) => {
    const need = layersNeeded(id);
    if (!need.length) return;
    setLoading(true); setFailed(false);
    const got = await Promise.all(need.map((g) => latestTime(g).then((v) => [g.layer, v] as const).catch(() => [g.layer, null] as const)));
    setLatest((p) => ({ ...p, ...Object.fromEntries(got) }));
    setFailed(got.every(([, v]) => !v));
    setLoading(false);
  }, []);
  useEffect(() => {
    const first = setTimeout(() => refresh(layer), 0);
    // live layers get a new picture every 10 minutes: look again every 5
    const live = meta.cadence === 'live';
    const h = setInterval(() => refresh(layer), live ? 300_000 : 3600_000);
    return () => { clearTimeout(first); clearInterval(h); };
  }, [layer, meta.cadence, refresh]);

  // today's daily picture is still being filled in swath by swath: start on the last complete day
  const dailyLatest = latest[DAILY_TRUE.layer];
  const dailyBase = dailyLatest && dailyLatest === todayUTC() ? 1 : 0;
  const times = useMemo(() => {
    const out: Record<string, string | undefined> = {};
    for (const g of layersNeeded(layer)) {
      const l = latest[g.layer];
      if (!l) continue;
      if (g.layer === DAILY_TRUE.layer && layer === 'live') out[g.layer] = stepTime(l, dailyBase, 'daily'); // under-layer: last full day
      else if (meta.cadence === 'daily') out[g.layer] = stepTime(l, (g.layer === DAILY_TRUE.layer ? dailyBase : 0) + back, 'daily');
      else out[g.layer] = stepTime(l, back, 'live', LIVE_STEP_MIN);
    }
    return out;
  }, [latest, layer, back, meta.cadence, dailyBase]);
  const tiles = useMemo(() => tilesFor(layer, times, s.earthLabels), [layer, times, s.earthLabels]);

  // ---- where the map looks
  const [fly, setFly] = useState<EarthState['fly']>(null);
  const flyTo = useCallback((lat: number, lon: number, zoom: number) => setFly((f) => ({ lat, lon, zoom, key: (f?.key ?? 0) + 1 })), []);
  const centred = useRef(false);
  useEffect(() => {
    if (centred.current || !t.observer) return;
    centred.current = true;
    flyTo(t.observer.lat, t.observer.lon, START_ZOOM[layer]);
  }, [t.observer, layer, flyTo]);
  const [view, setView] = useState<{ lat: number; lon: number; zoom: number } | null>(null);

  // ---- Detail layer: when was the photo under the centre of the screen taken?
  const [photo, setPhoto] = useState<{ key: string; v: PhotoInfo | null | 'error' } | null>(null);
  const photoKey = view && layer === 'detail' && view.zoom >= 10 ? `${view.lat.toFixed(3)},${view.lon.toFixed(3)},${Math.round(view.zoom)}` : null;
  useEffect(() => {
    if (!photoKey || !view) return;
    let dead = false;
    photoInfo(view.lat, view.lon, view.zoom).then((v) => { if (!dead) setPhoto({ key: photoKey, v }); }).catch(() => { if (!dead) setPhoto({ key: photoKey, v: 'error' }); });
    return () => { dead = true; };
  }, [photoKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const photoNow = photo && photo.key === photoKey ? photo.v : undefined;

  // ---- storms
  const [storms, setStorms] = useState<Storm[]>([]);
  useEffect(() => {
    let dead = false;
    const load = () => activeStorms().then((v) => { if (!dead) setStorms(v); }).catch(() => {});
    load();
    const h = setInterval(load, 30 * 60_000);
    return () => { dead = true; clearInterval(h); };
  }, []);
  const showStorms = layer !== 'detail' && layer !== 'night';

  // ---- search
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchErr, setSearchErr] = useState<string | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    let dead = false;
    const h = setTimeout(() => {
      setBusy(true);
      searchPlaces(term, t.observer).then((r) => { if (!dead) { setResults(r); setSearchErr(null); } })
        .catch((e) => { if (!dead) setSearchErr(e instanceof Error ? e.message : 'Search failed'); })
        .finally(() => { if (!dead) setBusy(false); });
    }, 350);
    return () => { dead = true; clearTimeout(h); };
  }, [q, t.observer]);
  const pick = (p: Place) => {
    Keyboard.dismiss(); setSearching(false); setQ(''); setResults(null);
    // streets and buildings need the Detail layer; a country or region looks better in the daily picture
    if (p.zoom >= 12 && layer !== 'detail') setSettings({ earthLayer: 'detail' });
    flyTo(p.lat, p.lon, Math.min(p.zoom, layer === 'detail' || p.zoom >= 12 ? 19 : 9));
  };

  const setLayer = (id: EarthLayerId) => {
    if (id === layer) return;
    tap(); setBack(0); setSettings({ earthLayer: id });
    // the sharp photos are only worth it close up; the weather layers only make sense zoomed out
    if (view && id === 'detail' && view.zoom < 9) flyTo(view.lat, view.lon, 11);
    else if (view && (id === 'live' || id === 'infrared') && view.zoom > 7) flyTo(view.lat, view.lon, 5);
  };

  const state: EarthState = useMemo(() => ({ tiles, fly, me: t.observer ? { lat: t.observer.lat, lon: t.observer.lon } : null, storms: showStorms ? storms : [] }),
    [tiles, fly, t.observer, showStorms, storms]);

  // ---- the "when was this taken" card
  const shownDaily = meta.cadence === 'daily' ? times[layer === 'night' ? 'VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance' : DAILY_TRUE.layer] : undefined;
  const liveTimes = meta.cadence === 'live'
    ? GEO.map((g) => {
      const vis = times[g.visible.layer];
      const l = geoLayerFor(g, layer === 'infrared' ? 'infrared' : 'live', vis ? Date.parse(vis) : t.now);
      return { g, t: times[l.layer], ir: layer === 'live' && l === g.infrared };
    }).filter((x) => x.t) as { g: typeof GEO[number]; t: string; ir: boolean }[]
    : [];
  const newestLive = liveTimes.length ? Math.max(...liveTimes.map((x) => Date.parse(x.t))) : null;
  // the folded card: just the age of what you are looking at
  const pillText = layer === 'detail'
    ? (!photoKey ? 'Zoom in for the date' : photoNow && photoNow !== 'error' && photoNow.date ? `Taken ${ageText(Date.parse(`${photoNow.date}T12:00:00Z`))}` : 'Photo date')
    : meta.cadence === 'daily' && shownDaily ? `Taken ${ageText(Date.parse(`${shownDaily}T12:00:00Z`))}`
    : newestLive ? `Taken ${ageText(newestLive)}` : 'Image date';
  const canNewer = back > (meta.cadence === 'daily' && layer === 'today' ? -dailyBase : 0);
  const canOlder = meta.cadence === 'daily' ? back < 30 : back < 24;

  return (
    <View style={{ flex: 1, backgroundColor: '#05070B' }}>
      <EarthMap state={state} onView={setView} />

      {/* top: title, layers, search */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Glass scheme="dark" strong radius={radius.lg} style={{ padding: space.md }}>
          {searching ? (
            <View style={styles.row}>
              <Ionicons name="search" size={16} color={DIM} />
              <TextInput autoFocus value={q} onChangeText={(v) => { setQ(v); if (v.trim().length < 2) setResults(null); }}
                placeholder="A city, mountain, street…" placeholderTextColor={FAINT} returnKeyType="search"
                style={{ flex: 1, color: INK, fontFamily: F.sans, fontSize: 16, paddingVertical: 6 }} />
              {busy ? <ActivityIndicator size="small" color={DIM} /> : null}
              <Squish onPress={() => { setSearching(false); setQ(''); setResults(null); Keyboard.dismiss(); }} hitSlop={10} scaleTo={0.85} accessibilityLabel="Close search">
                <Ionicons name="close" size={20} color={DIM} />
              </Squish>
            </View>
          ) : (
            <View style={styles.row}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: F.serif, fontSize: 26, color: INK }}>Earth</Text>
                <Text numberOfLines={1} style={{ fontFamily: F.mono, fontSize: 11, color: DIM }}>{meta.blurb}</Text>
              </View>
              <GlassIcon size={34} label="Search places" onPress={() => { tap(); setSearching(true); }}><Ionicons name="search" size={15} color={INK} /></GlassIcon>
              <GlassIcon size={34} label="Place names" active={s.earthLabels} accent={c.accent} onPress={() => { tap(); setSettings({ earthLabels: !s.earthLabels }); }}>
                <Ionicons name="text" size={14} color={s.earthLabels ? c.accent : INK} />
              </GlassIcon>
              <GlassIcon size={34} label="My location" onPress={() => { tap(); if (t.observer) flyTo(t.observer.lat, t.observer.lon, Math.max(view?.zoom ?? 0, START_ZOOM[layer])); }}>
                <Ionicons name="locate" size={15} color={INK} />
              </GlassIcon>
            </View>
          )}

          {searching ? (
            <View style={{ marginTop: 6 }}>
              {searchErr ? <Text style={styles.small}>{searchErr}</Text> : null}
              {results && !results.length && !busy ? <Text style={styles.small}>Nothing found.</Text> : null}
              {(results ?? []).map((p, i) => (
                <Squish key={`${p.lat},${p.lon},${i}`} onPress={() => pick(p)} scaleTo={0.97} style={styles.result}>
                  <Ionicons name="location-outline" size={15} color={DIM} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: F.sansMedium, fontSize: 14, color: INK }}>{p.name}</Text>
                    {p.detail ? <Text numberOfLines={1} style={styles.small}>{p.detail}</Text> : null}
                  </View>
                </Squish>
              ))}
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, marginHorizontal: -space.md }} contentContainerStyle={{ gap: 6, paddingHorizontal: space.md }}>
              {EARTH_LAYERS.map((l) => {
                const on = l.id === layer;
                return (
                  <Squish key={l.id} onPress={() => setLayer(l.id)} scaleTo={0.92} accessibilityRole="button" accessibilityState={{ selected: on }}
                    style={[styles.pill, on ? styles.pillOn : null]}>
                    <Ionicons name={l.icon as IconName} size={13} color={on ? c.accent : DIM} />
                    <Text style={{ fontFamily: on ? F.sansSemi : F.sansMedium, fontSize: 12.5, color: on ? INK : DIM }}>{l.label}</Text>
                  </Squish>
                );
              })}
            </ScrollView>
          )}

          {!searching && showStorms && storms.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8, marginHorizontal: -space.md }} contentContainerStyle={{ gap: 6, paddingHorizontal: space.md, alignItems: 'center' }}>
              <Text style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.6, color: FAINT }}>STORMS NOW</Text>
              {storms.map((st) => (
                <Squish key={st.id} onPress={() => { tap(); flyTo(st.lat, st.lon, 5); }} scaleTo={0.92} style={styles.pill}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: st.level === 'Red' ? '#F0503C' : st.level === 'Orange' ? '#F0A030' : '#6CC08A' }} />
                  <Text style={{ fontFamily: F.sansMedium, fontSize: 12, color: INK }}>{st.name}</Text>
                  {st.country ? <Text numberOfLines={1} style={{ fontFamily: F.sans, fontSize: 11, color: FAINT, maxWidth: 110 }}>{st.country}</Text> : null}
                </Squish>
              ))}
            </ScrollView>
          ) : null}
        </Glass>
      </View>

      {/* bottom: when this imagery was taken, and stepping back in time. Can be folded into a small pill. */}
      {!searching && !s.earthCard ? (
        <Animated.View key="pill" entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(140)} style={[styles.pillWrap, { bottom: insets.bottom + 92 }]}>
          <Squish onPress={() => { tap(); setSettings({ earthCard: true }); }} scaleTo={0.92} accessibilityRole="button" accessibilityLabel="Show when this imagery was taken">
            <Glass scheme="dark" strong radius={radius.pill} style={styles.mini}>
              <Ionicons name="time-outline" size={14} color={INK} />
              <Text numberOfLines={1} style={{ fontFamily: F.sansMedium, fontSize: 12.5, color: INK }}>{pillText}</Text>
              <Ionicons name="chevron-up" size={14} color={DIM} />
            </Glass>
          </Squish>
        </Animated.View>
      ) : null}
      {!searching && s.earthCard ? (
        <Animated.View key="card" entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(140)} style={[styles.card, { bottom: insets.bottom + 92 }]}>
        <Glass scheme="dark" strong radius={radius.lg} style={{ padding: space.md }}>
          <View style={styles.row}>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={{ fontFamily: F.mono, fontSize: 10.5, letterSpacing: 0.8, color: FAINT }}>
                {layer === 'detail' ? 'PHOTO UNDER THE CENTRE TAKEN' : meta.cadence === 'live' ? 'IMAGES TAKEN' : 'IMAGE TAKEN'}
              </Text>
              {layer === 'detail' ? (
                !photoKey ? <Text style={styles.big}>Zoom in to see the date</Text>
                  : photoNow === undefined ? <Skeleton width="70%" height={18} style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} />
                  : photoNow === 'error' ? <Text style={styles.big}>Date unavailable (offline?)</Text>
                  : photoNow?.date ? (
                    <>
                      <Text style={styles.big}>{fmtDate(Date.parse(`${photoNow.date}T12:00:00Z`))} · {ageText(Date.parse(`${photoNow.date}T12:00:00Z`))}</Text>
                      <Text numberOfLines={1} style={styles.small}>{[photoNow.resolutionM ? `${photoNow.resolutionM < 1 ? `${Math.round(photoNow.resolutionM * 100)} cm` : `${photoNow.resolutionM} m`} per pixel` : null, photoNow.source, photoNow.provider].filter(Boolean).join(' · ')}</Text>
                    </>
                  ) : <Text style={styles.big}>Undated mosaic{photoNow?.resolutionM ? ` · ${photoNow.resolutionM} m per pixel` : ''}</Text>
              ) : loading && !Object.keys(times).length ? (
                <Skeleton width="65%" height={18} style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} />
              ) : failed ? (
                <Text style={styles.big}>NASA imagery is not reachable right now</Text>
              ) : meta.cadence === 'daily' && shownDaily ? (
                <>
                  <Text style={styles.big}>{fmtDate(Date.parse(`${shownDaily}T12:00:00Z`))} · {ageText(Date.parse(`${shownDaily}T12:00:00Z`))}</Text>
                  <Text numberOfLines={1} style={styles.small}>{layer === 'night' ? 'Overnight pass of NOAA-20' : 'Daytime passes of NOAA-20, stitched into one picture'}{shownDaily === todayUTC() ? ' · still filling in' : ''}</Text>
                </>
              ) : newestLive ? (
                <>
                  <Text style={styles.big}>{fmtTime(newestLive, s.hour12)} · {ageText(newestLive)}</Text>
                  <Text numberOfLines={2} style={styles.small}>{liveTimes.map((x) => `${x.g.name}${x.ir ? ' (night, infrared)' : ''} ${fmtTime(Date.parse(x.t), s.hour12)}`).join(' · ')}{layer === 'live' ? ' · elsewhere: last daily picture' : ''}</Text>
                </>
              ) : <Text style={styles.big}>—</Text>}
            </View>
            {layer !== 'detail' ? (
              <View style={[styles.row, { gap: 4 }]}>
                <Squish disabled={!canOlder} onPress={() => { tap(); setBack(back + 1); }} scaleTo={0.85} style={[styles.step, !canOlder && { opacity: 0.35 }]}
                  accessibilityLabel={meta.cadence === 'live' ? 'One hour earlier' : 'One day earlier'}>
                  <Ionicons name="chevron-back" size={17} color={INK} />
                </Squish>
                <Squish disabled={!canNewer} onPress={() => { tap(); setBack(back - 1); }} scaleTo={0.85} style={[styles.step, !canNewer && { opacity: 0.35 }]}
                  accessibilityLabel={meta.cadence === 'live' ? 'One hour later' : 'One day later'}>
                  <Ionicons name="chevron-forward" size={17} color={INK} />
                </Squish>
              </View>
            ) : null}
            <Squish onPress={() => { tap(); setSettings({ earthCard: false }); }} hitSlop={8} scaleTo={0.85} style={styles.hide} accessibilityRole="button" accessibilityLabel="Hide this card">
              <Ionicons name="chevron-down" size={16} color={DIM} />
            </Squish>
          </View>
          {layer === 'live' ? <Text style={[styles.small, { marginTop: 6 }]}>Live pictures cover the Americas, the Pacific and East Asia. Europe, Africa and West / South Asia show the daily picture.</Text> : null}
        </Glass>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { position: 'absolute', left: space.lg, right: space.lg },
  pillWrap: { position: 'absolute', left: space.lg },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  hide: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(237,233,225,0.18)' },
  pillOn: { backgroundColor: 'rgba(237,233,225,0.16)', borderColor: 'rgba(237,233,225,0.4)' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  step: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(237,233,225,0.1)' },
  big: { fontFamily: F.sansSemi, fontSize: 15.5, color: INK },
  small: { fontFamily: F.sans, fontSize: 12, color: DIM },
});
