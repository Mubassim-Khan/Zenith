import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openBody, openObject } from '@/components/kit';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { SkyCanvas } from '@/components/sky/SkyCanvas';
import { ViewFilter } from '@/components/ViewFilter';
import { Button, Row, T, Tag, tap } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useConditions } from '@/hooks/conditions';
import { faintestStar, lightWord } from '@/lib/skylight';
import { hourAt } from '@/lib/weather';
import { markReady } from '@/lib/boot';
import { useOrientation } from '@/hooks/orientation';
import { useLive } from '@/hooks/live';
import { useTracker, type Obj } from '@/hooks/tracker';
import { useTrail } from '@/hooks/useTrail';
import { bodyPositions, brightnessWord, CONSTELLATIONS, STARS } from '@/lib/astro';
import { fmtClock, fmtDist } from '@/lib/format';
import { cardinal, clamp, wrap180, wrap360 } from '@/lib/geo';
import { makeCtx, satLook } from '@/lib/orbit';
import { buildScene, enu, makeProjector, type View as SkyView } from '@/lib/skyProject';
import { getSettings, setSettings, useSettings, type SkyOptions } from '@/store/settings';
import { alpha, F, radius, space, useTheme } from '@/theme';

type Pick =
  | { kind: 'obj'; o: Obj }
  | { kind: 'body'; id: string; name: string; az: number; alt: number; mag: number; extra: string }
  | { kind: 'star'; idx: number; name: string; az: number; alt: number; mag: number; con?: string };

const LAYERS: { key: keyof ReturnType<typeof useSettings>['layers']; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'stars', label: 'Stars', icon: 'star-outline' },
  { key: 'constellations', label: 'Lines', icon: 'git-network-outline' },
  { key: 'planets', label: 'Planets', icon: 'ellipse-outline' },
  { key: 'milkyWay', label: 'Milky Way', icon: 'cloudy-night-outline' },
  { key: 'deepSky', label: 'Deep sky', icon: 'aperture-outline' },
  { key: 'sats', label: 'Satellites', icon: 'planet-outline' },
  { key: 'planes', label: 'Aircraft', icon: 'airplane-outline' },
  { key: 'grid', label: 'Grid', icon: 'grid-outline' },
];

export default function Sky() {
  const t = useTracker();
  const lv = useLive();
  const a = useAstro();
  const s = useSettings();
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const H = height; // canvas fills the screen; UI floats on top
  const [view, setView] = useState({ az: 180, alt: 55, fov: 100 });
  const [offset, setOffset] = useState(0); // time travel, minutes
  const [pick, setPick] = useState<Pick | null>(null);
  const [showLayers, setShowLayers] = useState(false);
  const [gyro, setGyro] = useState(false);
  const o = useOrientation(gyro, s.compassOffset, s.gyroSmoothing);
  // read the latest settings at tap time, not this render's copy: two quick taps would otherwise overwrite each other
  const setSky = (patch: Partial<SkyOptions>) => setSettings({ sky: { ...getSettings().sky, ...patch } });
  const flipLayer = (k: keyof ReturnType<typeof useSettings>['layers']) => { const l = getSettings().layers; setSettings({ layers: { ...l, [k]: !l[k] } }); };

  // live clock + time travel
  const when = useMemo(() => new Date(lv.now + offset * 60e3), [lv.now, offset]);
  const live = offset === 0;
  const bodies = useMemo(() => (t.observer ? (live ? a.bodies : bodyPositions(when, t.observer)) : []), [live, a.bodies, when, t.observer]);
  const sunAlt = bodies.find((b) => b.id === 'sun')?.alt ?? -30;
  // what the eye could really see from here at the time shown (light pollution, twilight, Moon, haze)
  const { weather, bortle, bortleSource } = useConditions();
  const faintest = useMemo(() => {
    if (!s.sky.real || !bodies.length) return null;
    const moon = bodies.find((b) => b.id === 'moon');
    return faintestStar({ bortle, sunAlt: s.sky.atmosphere ? sunAlt : -30, moonAlt: moon?.alt ?? -10, moonIllum: moon?.illum ?? 0, aod: hourAt(weather, when.getTime())?.aod });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.sky.real, s.sky.atmosphere, bodies, bortle, weather]);
  const scene = useMemo(() => (t.observer ? buildScene(when, t.observer, bodies) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Math.floor(when.getTime() / 20000), t.observer?.lat, t.observer?.lon, bodies]);

  // satellites follow the scrubbed time; aircraft are live only
  const objects = useMemo(() => {
    if (live || !t.observer) return lv.objects;
    const ctx = makeCtx(when, t.observer);
    const out: Obj[] = [];
    for (const d of t.satDefs.values()) {
      const l = satLook(d, ctx);
      if (l && l.el > -1) out.push({ kind: 'sat', id: `sat-${d.norad}`, name: d.name, sub: `NORAD ${d.norad}`, az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600, lat: l.lat, lon: l.lon, sunlit: l.sunlit });
    }
    return out;
  }, [live, lv.objects, t.observer, when, t.satDefs]);

  // The view lives in a ref and is flushed to React at most once per frame, so a burst of touch events costs one render.
  const viewRef = useRef(view);
  const rafRef = useRef<number | null>(null);
  const commit = useCallback((v: typeof view) => {
    viewRef.current = v;
    if (rafRef.current == null) rafRef.current = requestAnimationFrame(() => { rafRef.current = null; setView(viewRef.current); });
  }, []);
  useEffect(() => () => { if (rafRef.current != null) cancelAnimationFrame(rafRef.current); }, []);

  // 'moving' = a finger is dragging/pinching: the canvas draws a lighter frame, then a full one when it settles
  const [moving, setMoving] = useState(false);
  const movingRef = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bumpMoving = useCallback(() => {
    if (!movingRef.current) { movingRef.current = true; setMoving(true); }
    if (settle.current) clearTimeout(settle.current);
    settle.current = setTimeout(() => { movingRef.current = false; setMoving(false); }, 140);
  }, []);
  useEffect(() => () => { if (settle.current) clearTimeout(settle.current); }, []);

  // Phone-pointing mode. The orientation hook has already removed hand tremor (one-euro filter) and keeps its latest pose in a
  // ref; this loop reads it once per display frame and eases the view a little to interpolate between sensor samples. Only a
  // frame whose view actually changed re-renders, so a phone held still costs nothing.
  const getPose = o.getPose;
  useEffect(() => {
    if (!gyro || o.mode !== 'sensors') return;
    let id = 0;
    const step = () => {
      const v = viewRef.current, p = getPose();
      const da = wrap180(p.heading - v.az), db = clamp(p.pitch, -90, 90) - v.alt;
      if (Math.abs(da) > 0.03 || Math.abs(db) > 0.03) {
        const k = Math.abs(da) > 45 || Math.abs(db) > 45 ? 1 : 0.45;
        // a lighter frame while turning; the full one (glow, faint stars, Milky Way) returns as soon as the phone rests
        if (Math.abs(da) > 0.3 || Math.abs(db) > 0.3) bumpMoving();
        commit({ ...v, az: wrap360(v.az + da * k), alt: v.alt + db * k });
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [gyro, o.mode, commit, getPose, bumpMoving]);
  // a wide-ish field (80°) keeps the view calm: at the camera's own ~63° every degree of hand movement is 25% bigger on screen
  const toggleGyro = () => {
    tap();
    if (!gyro) commit({ ...viewRef.current, fov: 80 });
    setGyro(!gyro);
  };

  const skyView: SkyView = { az: view.az, alt: view.alt, fov: view.fov, w: width, h: H, proj: 'stereo' };
  const selectedId = pick?.kind === 'obj' ? pick.o.id : null;
  const trail = useTrail(pick?.kind === 'obj' ? objects.find((x) => x.id === pick.o.id) : undefined, 900);

  // ---- gestures
  const onPan = useCallback((dx: number, dy: number) => {
    if (gyro) return;
    const v = viewRef.current, k = v.fov / width;
    bumpMoving();
    commit({ ...v, az: wrap360(v.az - dx * k), alt: clamp(v.alt + dy * k, -20, 88) });
  }, [gyro, width, commit, bumpMoving]);
  const onPinch = useCallback((scale: number) => {
    const v = viewRef.current;
    bumpMoving();
    commit({ ...v, fov: clamp(v.fov / scale, 8, 150) });
  }, [commit, bumpMoving]);
  const onTap = useCallback((x: number, y: number) => {
    if (!scene) return;
    const pr = makeProjector({ ...skyView, ...viewRef.current });
    let best: { d: number; p: Pick } | null = null;
    const consider = (v: [number, number, number], p: Pick, bias = 0) => {
      const q = pr.p(v); if (!q) return;
      const d = Math.hypot(q[0] - x, q[1] - y) - bias;
      if (d < 34 && (!best || d < best.d)) best = { d, p };
    };
    const L = s.layers;
    for (const ob of objects) if (ob.el > 0 && (ob.kind === 'sat' ? L.sats : L.planes)) consider(enu(ob.az, ob.el), { kind: 'obj', o: ob }, 6);
    if (L.planets) for (const b of scene.bodies) if (b.alt > -1) consider(b.v, { kind: 'body', id: b.id, name: b.name, az: b.az, alt: b.alt, mag: b.mag, extra: b.constellation }, 10);
    if (L.stars) for (const st of scene.stars) { if (st.mag > 4.5) break; if (st.alt > 0) consider(st.v, { kind: 'star', idx: st.idx, name: STARS[st.idx].name ?? `HIP ${STARS[st.idx].hip}`, az: st.az, alt: st.alt, mag: st.mag, con: STARS[st.idx].con }, 3 - st.mag); }
    tap();
    setPick(best ? (best as { p: Pick }).p : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, objects, width, H, s.layers]);

  const pan = usePanGesture({ runOnJS: true, minDistance: 4, onUpdate: (e) => onPan(e.changeX, e.changeY) });
  const pinch = usePinchGesture({ runOnJS: true, onUpdate: (e) => onPinch(e.scaleChange) });
  const tapG = useTapGesture({ runOnJS: true, maxDuration: 300, maxDistance: 8, onActivate: (e) => onTap(e.x, e.y) });
  const gesture = useSimultaneousGestures(pan, pinch, tapG);

  const counts = useMemo(() => {
    let sats = 0, planes = 0;
    for (const x of objects) if (x.el > 0) { if (x.kind === 'sat') sats++; else planes++; }
    return { sats, planes };
  }, [objects]);

  // tell the launch animation this tab can draw: its scene is built (or there is no location to build one for)
  const sceneReady = !!scene || t.locStatus !== 'loading';
  useEffect(() => {
    if (!sceneReady) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => markReady('sky'))); // after the first frame has been laid out
    return () => cancelAnimationFrame(id);
  }, [sceneReady]);

  const centreConst = useMemo(() => {
    if (!scene) return null;
    let best: { d: number; name: string } | null = null;
    const f = enu(view.az, view.alt);
    for (const k of scene.consts) { const d = 1 - (k.label[0] * f[0] + k.label[1] * f[1] + k.label[2] * f[2]); if (!best || d < best.d) best = { d, name: k.name }; }
    return best?.name ?? null;
  }, [scene, view.az, view.alt]);

  if (!t.observer || !scene) {
    return <View style={[styles.fill, { backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', padding: 32 }]}>
      <T v="serif" style={{ textAlign: 'center' }}>Set your location to open the sky.</T>
      <Button title="Settings" small kind="secondary" onPress={() => router.push('/settings')} style={{ marginTop: 16 }} />
    </View>;
  }

  return (
    <View style={[styles.fill, { backgroundColor: c.skyTop }]}>
      {/* the chart is a drawing, so a screen reader gets its summary instead */}
      <View accessible accessibilityLabel={`Interactive sky chart. ${objects.length} satellites and aircraft above the horizon. The Sun is ${Math.abs(Math.round(sunAlt))} degrees ${sunAlt >= 0 ? 'above' : 'below'} the horizon. Drag to look around, pinch to zoom.`} style={{ position: 'absolute', width: 1, height: 1 }} />
      <GestureDetector gesture={gesture}>
        <View style={{ width, height: H }}>
          <SkyCanvas view={skyView} scene={scene} sunAlt={sunAlt} objects={objects} selectedId={selectedId} layers={s.layers} opts={s.sky} faintest={faintest} c={c} mode={mode} trail={trail.sky} moving={moving} />
        </View>
      </GestureDetector>

      {/* top bar */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <Row style={{ justifyContent: 'space-between', paddingHorizontal: space.lg }}>
          <View pointerEvents="none">
            <Text style={[styles.h, { color: '#EDE9E1' }]}>{centreConst ?? 'Sky'}</Text>
            <Text style={[styles.sub, { color: 'rgba(237,233,225,0.6)' }]}>{cardinal(view.az)} {Math.round(view.az)}° · {Math.round(view.alt)}° up · {Math.round(view.fov)}° field{gyro && o.mode === 'sensors' ? ` · ${o.source === 'fused' ? 'gyro' : 'compass'}` : ''}</Text>
          </View>
          <Row gap={8}>
            <GlassIcon label="Point your phone" active={gyro} accent={c.accent} onPress={toggleGyro}>
              <Ionicons name={gyro ? 'phone-portrait' : 'phone-portrait-outline'} size={18} color={gyro ? c.accent : '#EDE9E1'} />
            </GlassIcon>
            <GlassIcon label="All layers" active={showLayers} accent={c.accent} onPress={() => { tap(); setShowLayers((v) => !v); }}>
              <Ionicons name="options-outline" size={18} color={showLayers ? c.accent : '#EDE9E1'} />
            </GlassIcon>
          </Row>
        </Row>
        <View style={{ marginTop: 12 }}>
          <ViewFilter red={mode === 'red'} counts={counts} />
        </View>
        <Row gap={8} style={{ paddingHorizontal: space.lg, marginTop: 8 }}>
          <Toggle label={s.sky.real ? 'My sky' : 'Perfect sky'} icon={s.sky.real ? 'eye-outline' : 'sparkles-outline'} on={s.sky.real} accent={c.accent} onPress={() => setSky({ real: !s.sky.real })} />
          <Text style={[styles.sub, { flex: 1, marginTop: 0, color: 'rgba(237,233,225,0.72)' }]}>{faintest == null ? 'Every star, as from a dark desert' : `${lightWord(faintest).title} · ${faintest > 0 ? `stars to mag ${faintest.toFixed(1)}` : 'no stars yet'}${bortle ? ` · Bortle ${bortle}` : ''}`}</Text>
        </Row>
        {gyro && o.mode === 'touch' ? <Text style={[styles.sub, { color: c.warn, paddingHorizontal: space.lg, marginTop: 6 }]}>No motion sensor is answering. Drag to look around; it switches back as soon as the sensors wake.</Text> : null}
        {gyro && o.mode === 'starting' ? <Text style={[styles.sub, { color: 'rgba(237,233,225,0.6)', paddingHorizontal: space.lg, marginTop: 6 }]}>Waking the motion sensors…</Text> : null}
        {showLayers ? (
          <Glass scheme="dark" strong radius={radius.md} style={{ marginTop: 10, marginHorizontal: space.lg }}>
            <ScrollView style={{ maxHeight: height * 0.5 }} contentContainerStyle={{ padding: 12, gap: 14 }} showsVerticalScrollIndicator={false}>
              <Section title="OBJECTS">
                {LAYERS.filter((L) => L.key !== 'grid').map((L) => (
                  <Toggle key={L.key} label={L.label} icon={L.icon} on={s.layers[L.key]} accent={c.accent}
                    onPress={() => flipLayer(L.key)} />
                ))}
              </Section>
              <Section title="SKY & LANDSCAPE">
                <Toggle label="Atmosphere" icon="partly-sunny-outline" on={s.sky.atmosphere} accent={c.accent} onPress={() => setSky({ atmosphere: !s.sky.atmosphere })} />
                <Toggle label="Ground" icon="layers-outline" on={s.sky.ground} accent={c.accent} onPress={() => setSky({ ground: !s.sky.ground })} />
                <Toggle label="Labels" icon="text-outline" on={s.sky.labels} accent={c.accent} onPress={() => setSky({ labels: !s.sky.labels })} />
                <Toggle label="Compass points" icon="compass-outline" on={s.sky.cardinals} accent={c.accent} onPress={() => setSky({ cardinals: !s.sky.cardinals })} />
              </Section>
              <Section title="GRIDS">
                <Toggle label="Alt-az grid" icon="grid-outline" on={s.layers.grid} accent={c.accent} onPress={() => flipLayer('grid')} />
                <Toggle label="Equatorial grid" icon="globe-outline" on={s.sky.eqGrid} accent={c.accent} onPress={() => setSky({ eqGrid: !s.sky.eqGrid })} />
              </Section>
              <Section title="VISIBILITY" column>
                <Stepper label="Star density" value={`${s.sky.starDensity > 0 ? '+' : ''}${s.sky.starDensity.toFixed(1)} mag`}
                  onMinus={() => setSky({ starDensity: Math.max(-2, +(getSettings().sky.starDensity - 0.5).toFixed(1)) })}
                  onPlus={() => setSky({ starDensity: Math.min(2, +(getSettings().sky.starDensity + 0.5).toFixed(1)) })} />
                <Stepper label="Light pollution" value={s.sky.bortle === 0 ? `Auto${bortleSource === 'estimate' ? ` · ${bortle}` : ''}` : `Bortle ${s.sky.bortle}`}
                  onMinus={() => setSky({ bortle: Math.max(0, getSettings().sky.bortle - 1) })} onPlus={() => setSky({ bortle: Math.min(9, getSettings().sky.bortle + 1) })} />
              </Section>
            </ScrollView>
          </Glass>
        ) : null}
      </View>

      {/* time travel + selection */}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + 92 }]} pointerEvents="box-none">
        {pick ? <PickCard pick={pick} onClose={() => setPick(null)} units={s.units} /> : null}
        <Glass scheme="dark" strong radius={22}>
          <View style={styles.time}>
            <TimeBtn label="−1h" onPress={() => setOffset((v) => v - 60)} />
            <TimeBtn label="−10m" onPress={() => setOffset((v) => v - 10)} />
            <Squish onPress={() => { tap(); setOffset(0); }} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontFamily: F.mono, fontSize: 13, color: live ? '#EDE9E1' : c.accent, fontVariant: ['tabular-nums'] }}>{fmtClock(when, s.hour12, true)}</Text>
              <Text style={{ fontFamily: F.monoMedium, fontSize: 11, letterSpacing: 0.4, color: live ? c.good : c.accent }}>{live ? 'LIVE' : `${offset > 0 ? '+' : ''}${offset >= 60 || offset <= -60 ? `${(offset / 60).toFixed(1)}h` : `${offset}m`} · TAP FOR NOW`}</Text>
            </Squish>
            <TimeBtn label="+10m" onPress={() => setOffset((v) => v + 10)} />
            <TimeBtn label="+1h" onPress={() => setOffset((v) => v + 60)} />
          </View>
        </Glass>
      </View>
    </View>
  );
}

function Section({ title, children, column }: { title: string; children: React.ReactNode; column?: boolean }) {
  return (
    <View>
      <Text style={[styles.sub, { color: 'rgba(237,233,225,0.55)', marginTop: 0, marginBottom: 8 }]}>{title}</Text>
      <View style={column ? { gap: 8 } : { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}

function Toggle({ label, icon, on, accent, onPress }: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; on: boolean; accent: string; onPress: () => void }) {
  return (
    <Squish onPress={() => { tap(); onPress(); }} accessibilityRole="switch" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={[styles.layer, { borderColor: on ? accent : 'rgba(255,255,255,0.16)', backgroundColor: on ? alpha(accent, 0.18) : 'rgba(255,255,255,0.04)' }]}>
      <Ionicons name={icon} size={14} color={on ? accent : 'rgba(237,233,225,0.7)'} />
      <Text style={{ fontFamily: F.sansMedium, fontSize: 12.5, color: on ? '#EDE9E1' : 'rgba(237,233,225,0.7)' }}>{label}</Text>
    </Squish>
  );
}

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  const btn = (name: 'remove' | 'add', fn: () => void, hint: string) => (
    <Squish onPress={() => { tap(); fn(); }} accessibilityLabel={`${label} ${hint}`} hitSlop={6} scaleTo={0.88}
      style={{ width: 34, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' }}>
      <Ionicons name={name} size={16} color="#EDE9E1" />
    </Squish>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ fontFamily: F.sansMedium, fontSize: 13, color: 'rgba(237,233,225,0.85)' }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {btn('remove', onMinus, 'less')}
        <Text style={{ fontFamily: F.mono, fontSize: 12.5, color: '#EDE9E1', minWidth: 74, textAlign: 'center' }}>{value}</Text>
        {btn('add', onPlus, 'more')}
      </View>
    </View>
  );
}

function TimeBtn({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Squish onPress={() => { tap(); onPress(); }} hitSlop={6} scaleTo={0.85} style={{ paddingHorizontal: 9, paddingVertical: 8, borderRadius: 14 }}>
      <Text style={{ fontFamily: F.monoMedium, fontSize: 12, color: 'rgba(237,233,225,0.85)' }}>{label}</Text>
    </Squish>
  );
}

function PickCard({ pick, onClose, units }: { pick: Pick; onClose: () => void; units: 'metric' | 'imperial' }) {
  const { c } = useTheme();
  let title = '', kicker = '', lines: string[] = [], onMore: (() => void) | null = null;
  if (pick.kind === 'obj') {
    const o = pick.o;
    title = o.name; kicker = o.kind === 'sat' ? 'Satellite' : 'Aircraft';
    lines = [`${Math.round(o.el)}° up · ${cardinal(o.az)} · ${fmtDist(o.rangeKm, units)} away`, o.kind === 'sat' ? (o.sunlit ? 'In sunlight' : 'In Earth’s shadow') : o.sub];
    onMore = () => openObject(o.id);
  } else if (pick.kind === 'body') {
    title = pick.name; kicker = pick.id === 'moon' ? 'Moon' : pick.id === 'sun' ? 'Star' : 'Planet';
    lines = [`${Math.round(pick.alt)}° up · ${cardinal(pick.az)} · in ${pick.extra}`, `Magnitude ${pick.mag.toFixed(1)} · ${brightnessWord(pick.mag)}`];
    onMore = () => openBody(pick.id);
  } else {
    title = pick.name; kicker = 'Star';
    const con = CONSTELLATIONS.find((k) => k.id === pick.con)?.name;
    lines = [`${Math.round(pick.alt)}° up · ${cardinal(pick.az)}${con ? ` · in ${con}` : ''}`, `Magnitude ${pick.mag.toFixed(1)} · ${brightnessWord(pick.mag)}`];
    onMore = () => openBody(`star-${STARS[pick.idx].hip}`);
  }
  return (
    <Glass scheme="dark" strong radius={radius.lg} style={styles.pick}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Tag label={kicker} color={c.accent} />
        <Squish onPress={onClose} hitSlop={10} scaleTo={0.8}><Ionicons name="close" size={18} color="rgba(237,233,225,0.6)" /></Squish>
      </Row>
      <Text style={{ fontFamily: F.serif, fontSize: 26, color: '#EDE9E1', marginTop: 8 }}>{title}</Text>
      {lines.map((l) => <Text key={l} style={{ fontFamily: F.sans, fontSize: 13, color: 'rgba(237,233,225,0.65)', marginTop: 2 }}>{l}</Text>)}
      {onMore ? <Button title="Details" small kind="glass" icon="arrow-forward" onPress={onMore} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null}
    </Glass>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  top: { position: 'absolute', left: 0, right: 0, top: 0 },
  h: { fontFamily: F.serif, fontSize: 30, lineHeight: 34 },
  sub: { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.3, marginTop: 2 },
  layer: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 7, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  bottom: { position: 'absolute', left: space.lg, right: space.lg, bottom: 0, gap: 10 },
  time: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4 },
  pick: { padding: space.lg },
});
