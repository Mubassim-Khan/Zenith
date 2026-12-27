import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EarthMap } from '@/components/earth/EarthMap';
import type { EarthState } from '@/components/earth/earthHtml';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { Marquee } from '@/components/Marquee';
import { Skeleton, tap, type IconName } from '@/components/ui';
import { FoldButton, ModeSwitch } from '@/components/views/ModeSwitch';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import {
  activeStorms, ageText, DAILY_TRUE, EARTH_LAYERS, GEO, geoLayerFor, HLS, HLS_DAYS, latestTime, layerMeta, layersNeeded, photoInfo, searchPlaces, stepTime, tilesFor,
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

/** Earth tab, "Imagery": the ground from orbit (NASA GIBS, Himawari, GOES, Esri), with when each picture was taken. */
export function EarthView() {
  const s = useSettings();
  const t = useTracker();
  const now = useNow(60_000);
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
      if (g.layer === DAILY_TRUE.layer && meta.cadence === 'live') out[g.layer] = stepTime(l, dailyBase, 'daily'); // under-layer: last full day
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
  // Daily zoomed in past ~9.5 is really the photo mosaic (it fades in over the 250 m picture): date that photo instead
  // Daily is three pictures by zoom: yesterday's 250 m one, this week's 30 m one, then the photo mosaic (see tilesFor)
  const weekTime = latest[HLS.layer] ? times[HLS.layer] : undefined;
  const zoomNow = view?.zoom ?? START_ZOOM[layer];
  const stage: Stage = layer !== 'today' ? 'day' : zoomNow >= (weekTime ? 13 : 9.5) ? 'photo' : weekTime && zoomNow >= 8.5 ? 'week' : 'day';
  const closeUp = stage === 'photo';
  const [why, setWhy] = useState(false);
  const isPhoto = layer === 'detail' || closeUp;
  const photoKey = view && isPhoto && view.zoom >= 9.5 ? `${view.lat.toFixed(3)},${view.lon.toFixed(3)},${Math.round(view.zoom)}` : null;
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
      const l = geoLayerFor(g, layer === 'infrared' ? 'infrared' : 'live', vis ? Date.parse(vis) : now);
      return { g, t: times[l.layer], ir: layer === 'live' && l === g.infrared };
    }).filter((x) => x.t) as { g: typeof GEO[number]; t: string; ir: boolean }[]
    : [];
  const newestLive = liveTimes.length ? Math.max(...liveTimes.map((x) => Date.parse(x.t))) : null;
  // the folded card: just the age of what you are looking at
  const weekFrom = weekTime ? stepTime(weekTime, HLS_DAYS - 1, 'daily') : null;
  const pillText = stage === 'week' && weekTime ? `This week · newest ${ageText(Date.parse(`${weekTime}T12:00:00Z`))}`
    : isPhoto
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
            <>
              <View style={styles.row}>
                <ModeSwitch />
                <GlassIcon size={34} label="Search places" onPress={() => { tap(); setSearching(true); }}><Ionicons name="search" size={15} color={INK} /></GlassIcon>
                <FoldButton />
              </View>
              <View style={[styles.row, { marginTop: 8 }]}>
                <Marquee containerStyle={{ flex: 1 }} style={{ fontFamily: F.mono, fontSize: 11, color: DIM }}>{s.topPanel ? meta.blurb : `${meta.label} · ${meta.blurb}`}</Marquee>
                {s.topPanel ? (
                  <GlassIcon size={30} label="Place names" active={s.earthLabels} accent={c.accent} onPress={() => { tap(); setSettings({ earthLabels: !s.earthLabels }); }}>
                    <Ionicons name="text" size={13} color={s.earthLabels ? c.accent : INK} />
                  </GlassIcon>
                ) : null}
                <GlassIcon size={30} label="My location" onPress={() => { tap(); if (t.observer) flyTo(t.observer.lat, t.observer.lon, Math.max(view?.zoom ?? 0, START_ZOOM[layer])); }}>
                  <Ionicons name="locate" size={14} color={INK} />
                </GlassIcon>
              </View>
            </>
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
                    {p.detail ? <Marquee style={styles.small}>{p.detail}</Marquee> : null}
                  </View>
                </Squish>
              ))}
            </View>
          ) : s.topPanel ? (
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
          ) : null}

          {!searching && s.topPanel && showStorms && storms.length ? (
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
                {isPhoto ? 'PHOTO HERE TAKEN' : stage === 'week' ? 'THIS WEEK · TAKEN' : meta.cadence === 'live' ? 'IMAGES TAKEN' : 'IMAGE TAKEN'}
              </Text>
              {isPhoto ? (
                !photoKey ? <Text style={styles.big}>Zoom in to see the date</Text>
                  : photoNow === undefined ? <Skeleton width="70%" height={18} style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} />
                  : photoNow === 'error' ? <Text style={styles.big}>Date unavailable (offline?)</Text>
                  : photoNow?.date ? (
                    <>
                      <Text style={styles.big}>{fmtDate(Date.parse(`${photoNow.date}T12:00:00Z`))} · {ageText(Date.parse(`${photoNow.date}T12:00:00Z`))}</Text>
                      <Marquee style={styles.small}>{[photoNow.resolutionM ? `${photoNow.resolutionM < 1 ? `${Math.round(photoNow.resolutionM * 100)} cm` : `${photoNow.resolutionM} m`} per pixel` : null, photoNow.source, photoNow.provider].filter(Boolean).join(' · ')}</Marquee>
                    </>
                  ) : <Text style={styles.big}>Undated mosaic{photoNow?.resolutionM ? ` · ${photoNow.resolutionM} m per pixel` : ''}</Text>
              ) : loading && !Object.keys(times).length ? (
                <Skeleton width="65%" height={18} style={{ backgroundColor: 'rgba(255,255,255,0.08)' }} />
              ) : failed ? (
                <Text style={styles.big}>NASA imagery is not reachable right now</Text>
              ) : stage === 'week' && weekTime && weekFrom ? (
                <>
                  <Text style={styles.big}>{fmtDay(weekFrom)} – {fmtDate(Date.parse(`${weekTime}T12:00:00Z`))} · newest {ageText(Date.parse(`${weekTime}T12:00:00Z`))}</Text>
                  <Marquee style={styles.small}>30 m per pixel · Sentinel-2 + Landsat passes, newest on top</Marquee>
                </>
              ) : meta.cadence === 'daily' && shownDaily ? (
                <>
                  <Text style={styles.big}>{fmtDate(Date.parse(`${shownDaily}T12:00:00Z`))} · {ageText(Date.parse(`${shownDaily}T12:00:00Z`))}</Text>
                  <Marquee style={styles.small}>{`${layer === 'night' ? 'Overnight passes of NOAA-20 and NOAA-21' : '250 m per pixel · NOAA-20 + NOAA-21 passes, stitched'}${shownDaily === todayUTC() ? ' · still filling in' : ''}`}</Marquee>
                </>
              ) : newestLive ? (
                <>
                  <Text style={styles.big}>{fmtTime(newestLive, s.hour12)} · {ageText(newestLive)}</Text>
                  <Marquee style={styles.small}>{liveTimes.map((x) => `${x.g.name}${x.ir ? ' (night, infrared)' : ''} ${fmtTime(Date.parse(x.t), s.hour12)}`).join(' · ')}</Marquee>
                </>
              ) : <Text style={styles.big}>—</Text>}
            </View>
            {!isPhoto ? (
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
            <Squish onPress={() => { tap(); setWhy(!why); }} hitSlop={8} scaleTo={0.85} style={[styles.hide, why && styles.hideOn]} accessibilityRole="button" accessibilityState={{ expanded: why }} accessibilityLabel="Why this imagery is this old">
              <Ionicons name={why ? 'information-circle' : 'information-circle-outline'} size={18} color={why ? INK : DIM} />
            </Squish>
            <Squish onPress={() => { tap(); setWhy(false); setSettings({ earthCard: false }); }} hitSlop={8} scaleTo={0.85} style={styles.hide} accessibilityRole="button" accessibilityLabel="Hide this card">
              <Ionicons name="chevron-down" size={16} color={DIM} />
            </Squish>
          </View>
          {why ? (
            <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.why}>
              {explain(layer).map((x, i) => {
                const here = x.stage ? x.stage === stage : false;
                return (
                  <View key={i} style={styles.whyRow}>
                    {x.stage ? <View style={[styles.dot, here && { backgroundColor: c.accent, borderColor: c.accent }]} /> : null}
                    <Text style={[styles.small, { flex: 1, color: here ? INK : DIM, lineHeight: 17 }]}>
                      {x.title ? <Text style={{ fontFamily: F.sansSemi, color: INK }}>{x.title} </Text> : null}{x.text}{here ? '  ← you are here' : ''}
                    </Text>
                  </View>
                );
              })}
            </Animated.View>
          ) : null}
        </Glass>
        </Animated.View>
      ) : null}
    </View>
  );
}

type Stage = 'day' | 'week' | 'photo';
const fmtDay = (ymd: string) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** The (i) on the card: why this picture is as old (or as blurry) as it is, in plain words. */
function explain(layer: EarthLayerId): { title?: string; text: string; stage?: Stage }[] {
  switch (layer) {
    case 'today': return [
      { text: 'Zoom in and the picture gets sharper but older. Each step is the freshest free imagery at that detail.' },
      { stage: 'day', title: 'Yesterday · 250 m per pixel.', text: 'NOAA-20 and NOAA-21 photograph the whole planet every day. Fresh, but a city block is one pixel. It is good for clouds, storms and countries.' },
      { stage: 'week', title: 'This week · 30 m per pixel.', text: 'Landsat and Sentinel-2 (NASA’s HLS) show rivers, fields, airports and districts. Each pass covers only a strip, so a place is seen every 2–5 days. The last 6 days are stitched, newest on top. Where none passed, yesterday’s picture shows through.' },
      { stage: 'photo', title: 'Street level · under 1 m.', text: 'The clearest recent photo of each area, collected by Esri. Months to a few years old.' },
      { text: 'Sharp and current at the same time is only sold commercially (Maxar, Planet). No free source has it.' },
    ];
    case 'detail': return [
      { text: 'These are the sharpest photos available for free. They are satellite and aircraft photos (Vantor/Maxar and others) collected by Esri, picking the clearest cloud-free shot of each area.' },
      { text: 'That is why they are months or years old, and why neighbouring areas can have different dates. The date shown is for the photo under the centre of the screen.' },
      { text: 'For what the planet looks like today, switch to Daily.' },
    ];
    case 'live': return [
      { text: 'Weather satellites 36,000 km up stay above one spot and photograph their side of Earth every 10 minutes. They are GOES-East (the Americas, Atlantic), GOES-West (Pacific) and Himawari-9 (East Asia, Australia). Pictures arrive 10–30 minutes after they are taken.' },
      { text: 'Europe’s Meteosat images are not published by NASA’s imagery service, so Europe, Africa and West / South Asia show the last daily picture instead. Nothing is missing there, there is just no live picture to show.' },
      { text: 'Himawari only has a plain visible band here, which is black at night, so its side switches to infrared after dark.' },
    ];
    case 'infrared': return [
      { text: 'Infrared measures how cold cloud tops are, so it works day and night. The coldest, highest tops (bright colours) are the strongest storms.' },
      { text: 'Live infrared covers the Americas, the Pacific and East Asia. Elsewhere you see today’s infrared passes of NOAA-20 (a different colour scale), and a cloud-free Earth in the gaps between its passes.' },
    ];
    case 'night': return [
      { text: 'NOAA-20 and NOAA-21 carry a camera sensitive enough to see city lights, fires, ships and moonlit clouds. Each passes once a night; their strips are stitched together and the gaps filled from the night before.' },
      { text: 'Clouds hide the lights beneath them, and around full Moon clouds and snow glow too.' },
    ];
  }
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { position: 'absolute', left: space.lg, right: space.lg },
  pillWrap: { position: 'absolute', left: space.lg },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  hide: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  hideOn: { backgroundColor: 'rgba(237,233,225,0.14)' },
  why: { marginTop: 10, paddingTop: 10, gap: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(237,233,225,0.18)' },
  whyRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  dot: { width: 7, height: 7, borderRadius: 4, marginTop: 5, borderWidth: 1, borderColor: 'rgba(237,233,225,0.4)' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(237,233,225,0.18)' },
  pillOn: { backgroundColor: 'rgba(237,233,225,0.16)', borderColor: 'rgba(237,233,225,0.4)' },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  step: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(237,233,225,0.1)' },
  big: { fontFamily: F.sansSemi, fontSize: 15.5, color: INK },
  small: { fontFamily: F.sans, fontSize: 12, color: DIM },
});
