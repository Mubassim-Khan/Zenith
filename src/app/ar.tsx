import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Polygon, Text as SvgText } from 'react-native-svg';
import { Glass, GlassIcon, Squish } from '@/components/glass';
import { SkyCanvas } from '@/components/sky/SkyCanvas';
import { ViewFilter } from '@/components/ViewFilter';
import { Button, tap } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useOrientation } from '@/hooks/orientation';
import { useSmoothPose } from '@/hooks/useSmoothPose';
import { useLive } from '@/hooks/live';
import { useTracker } from '@/hooks/tracker';
import { useTrail } from '@/hooks/useTrail';
import { planeAt } from '@/lib/adsb';
import { edgePoint, project, vfovFor } from '@/lib/ar';
import { altAz, bodyMeta, fixedObjectVisibility, lstDeg, starByHip } from '@/lib/astro';
import { fmtClock, fmtCountdown, fmtDist } from '@/lib/format';
import { cardinal, cardinal8, wrap180, wrap360 } from '@/lib/geo';
import { makeCtx, satLook } from '@/lib/orbit';
import { buildScene } from '@/lib/skyProject';
import { setSettings, useSettings } from '@/store/settings';
import { alpha, F, radius, space, useTheme } from '@/theme';

type Target = {
  id: string; name: string; kind: 'sat' | 'air' | 'body' | 'star';
  az?: number; alt?: number; // current position (if computable)
  appearAz?: number; appearAlt?: number; appearT?: number; endAz?: number; peakEl?: number;
  sub?: string;
};

const INK = '#F2EEE6';

export default function AR() {
  const { target: targetParam } = useLocalSearchParams<{ target?: string }>();
  const t = useTracker();
  const lv = useLive();
  const a = useAstro();
  const s = useSettings();
  const { c, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const [perm, requestPerm] = useCameraPermissions();
  const [size, setSize] = useState({ w: 390, h: 800 });
  const [sel, setSel] = useState<string | null>(targetParam ?? null);
  const [calib, setCalib] = useState(false);
  const [dragged, setDragged] = useState(false);
  const o = useOrientation(true, s.compassOffset, s.gyroSmoothing);
  // what the camera overlay actually uses: the sensor pose eased toward its latest value, so the overlay does not shake
  const sm = useSmoothPose(o.getPose, o.mode === 'sensors', o);
  const accent = c.accent;

  // ---- sky scene (stars, constellations, planets) for the overlay
  const scene = useMemo(() => (t.observer ? buildScene(new Date(lv.now), t.observer, a.bodies) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Math.floor(lv.now / 30000), t.observer?.lat, t.observer?.lon, a.bodies]);
  const sunAlt = a.bodies.find((b) => b.id === 'sun')?.alt ?? -30;

  // ---- resolve any target id to a position / upcoming appearance
  const resolve = (id: string): Target | null => {
    if (!t.observer) return null;
    if (id.startsWith('sat-') || id.startsWith('air-')) {
      const ob = lv.objects.find((x) => x.id === id);
      const ev = t.events.find((e) => e.id === id);
      if (!ob && !ev) return null;
      return { id, name: ob?.name ?? ev!.name, kind: id.startsWith('sat-') ? 'sat' : 'air', az: ob && ob.el > 0 ? ob.az : undefined, alt: ob && ob.el > 0 ? ob.el : undefined,
        appearAz: ev?.startAz, appearAlt: ev?.startEl, appearT: ev && !ev.visibleNow ? ev.startT : undefined, endAz: ev?.endAz, peakEl: ev?.peakEl, sub: ob ? `${fmtDist(ob.rangeKm, s.units)} away` : undefined };
    }
    if (id.startsWith('body-')) {
      const bid = id.slice(5);
      const b = a.bodies.find((x) => x.id === bid);
      if (!b) return null;
      const w = a.windows[bid as keyof typeof a.windows]?.[0];
      const up = b.alt > 0;
      return { id, name: b.name, kind: 'body', az: up ? b.az : undefined, alt: up ? b.alt : undefined,
        appearT: !up && w ? w.start.getTime() : undefined, appearAz: !up && w ? w.peakAz : undefined, appearAlt: !up && w ? 10 : undefined, peakEl: w?.peakAlt, sub: `magnitude ${b.mag.toFixed(1)}` };
    }
    if (id.startsWith('star-')) {
      const st = starByHip(Number(id.slice(5)));
      if (!st) return null;
      const h = altAz(st.ra, st.dec, t.observer.lat, lstDeg(new Date(lv.now), t.observer.lon));
      const v = a.night ? fixedObjectVisibility(st.ra, st.dec, t.observer, a.night) : null;
      return { id, name: st.name ?? `HIP ${st.hip}`, kind: 'star', az: h.alt > 0 ? h.az : undefined, alt: h.alt > 0 ? h.alt : undefined,
        appearT: h.alt <= 0 && v?.rise ? v.rise.getTime() : undefined, appearAz: h.alt <= 0 ? v?.transitAz : undefined, appearAlt: 5, sub: `magnitude ${st.mag.toFixed(1)}` };
    }
    return null;
  };

  // ---- candidate targets: up now + soon (satellites, aircraft, planets)
  const targets = useMemo(() => {
    const out: Target[] = [];
    const seen = new Set<string>();
    const add = (id: string) => { if (seen.has(id)) return; const r = resolve(id); if (r) { out.push(r); seen.add(id); } };
    a.bodies.filter((b) => b.id !== 'sun' && b.alt > 5 && bodyMeta(b.id)!.nakedEye).sort((x, y) => x.mag - y.mag).forEach((b) => add(`body-${b.id}`));
    t.events.filter((e) => e.endT > lv.now).slice(0, 10).forEach((e) => add(e.id));
    lv.objects.filter((x) => x.el > s.minElev).sort((x, y) => y.el - x.el).slice(0, 6).forEach((x) => add(x.id));
    const L = s.layers;
    return out.filter((x) => (x.kind === 'sat' ? L.sats : x.kind === 'air' ? L.planes : L.stars || L.planets));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.bodies, t.events, lv.objects, lv.now, s.minElev, s.layers]);

  const target = (sel ? resolve(sel) : null) ?? (sel ? null : targets[0] ?? null);
  const trailObj = target && (target.kind === 'sat' || target.kind === 'air') ? lv.objects.find((x) => x.id === target.id) : undefined;
  const trail = useTrail(trailObj, 600);

  // ---- camera pose and projection
  const cam = useMemo(() => ({ heading: sm.heading, pitch: sm.pitch, hfov: s.fov, w: size.w, h: size.h }), [sm.heading, sm.pitch, s.fov, size]);
  const vfov = vfovFor(s.fov, size.w, size.h);
  const color = target?.kind === 'sat' ? c.sat : target?.kind === 'air' ? c.plane : accent;

  // where the target is heading (8 s ahead)
  const ahead = useMemo(() => {
    if (!trailObj || !t.observer) return null;
    const when = lv.now + 8000;
    if (trailObj.kind === 'sat') { const d = t.satDefs.get(Number(trailObj.id.slice(4))); const l = d ? satLook(d, makeCtx(new Date(when), t.observer)) : null; return l ? { az: l.az, el: l.el } : null; }
    const raw = t.rawPlanes.get(trailObj.id.slice(4)); const l = raw ? planeAt(raw, t.planeFetchedAt, when, t.observer) : null;
    return l ? { az: l.az, el: l.el } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trailObj?.id, Math.floor(lv.now / 1000)]);

  // drag-to-look fallback (no sensors)
  const last = useRef({ dx: 0, dy: 0 });
  const handler = useRef((dx: number, dy: number) => {});
  handler.current = (dx, dy) => {
    if (o.mode === 'sensors') return;
    if (!dragged) setDragged(true);
    const ddx = dx - last.current.dx, ddy = dy - last.current.dy;
    last.current = { dx, dy };
    o.dragLook((ddx / size.w) * s.fov, (ddy / size.h) * vfov);
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { last.current = { dx: 0, dy: 0 }; },
    onPanResponderMove: (_, g) => handler.current(g.dx, g.dy),
  })).current;

  // ---- guidance
  const tp = target?.az != null && target.alt != null ? project(target.az, target.alt, cam) : null;
  const rise = !tp && target?.appearAz != null ? project(target.appearAz, Math.max(2, target.appearAlt ?? 5), cam) : null;
  const guide = tp ?? rise;
  const onTarget = !!guide?.inView;
  let headline = 'Choose something to find', sub = 'Pick a target below, then follow the arrow.';
  if (target) {
    if (tp) {
      if (onTarget) { headline = `${target.name} is in view`; sub = `${Math.round(target.alt!)}° up · ${cardinal(target.az!)}${target.sub ? ` · ${target.sub}` : ''}`; }
      else { headline = `${guide!.dAz > 0 ? 'Turn right' : 'Turn left'} ${Math.round(Math.abs(guide!.dAz))}°`; sub = `then tilt ${guide!.dEl > 0 ? 'up' : 'down'} ${Math.round(Math.abs(guide!.dEl))}° for ${target.name}`; }
    } else if (target.appearT) {
      const secs = (target.appearT - lv.now) / 1000;
      headline = secs > 1 ? `${target.name} in ${fmtCountdown(secs)}` : `${target.name} appearing now`;
      sub = `Look ${cardinal(target.appearAz ?? 0)}, low over the horizon, from ${fmtClock(target.appearT, s.hour12)}${target.endAz != null ? `, then it moves ${cardinal(target.endAz)}` : ''}${target.peakEl ? `, up to ${Math.round(target.peakEl)}°` : ''}.`;
    } else { headline = `${target.name} is below the horizon`; sub = 'Not in your sky soon.'; }
  }
  const edge = guide && !guide.inView ? edgePoint(guide.dirRad, size.w, size.h, 60) : null;
  const arrow = useMemo(() => {
    if (!tp?.front || !ahead) return null;
    const q = project(ahead.az, ahead.el, cam);
    if (!q.front) return null;
    const dx = q.x - tp.x, dy = q.y - tp.y, len = Math.hypot(dx, dy);
    if (len < 0.5) return null;
    return { ang: Math.atan2(dy, dx), x: tp.x + (dx / len) * 66, y: tp.y + (dy / len) * 66 };
  }, [tp, ahead, cam]);
  const rollDeg = o.mode === 'sensors' ? -sm.roll : 0;
  const sunUp = sunAlt > 0;
  const alignSun = () => { tap(); setSettings({ compassOffset: Math.round(wrap180(a.bodies.find((b) => b.id === 'sun')!.az - o.rawHeading) * 10) / 10 }); setCalib(false); };

  return (
    <View style={[styles.fill, { userSelect: 'none' } as any]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...pan.panHandlers}>
      {perm?.granted ? <CameraView style={StyleSheet.absoluteFill} facing="back" /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: c.skyTop }]} />}

      {/* world-locked layer */}
      <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${rollDeg}deg` }] }]} pointerEvents="none">
        {scene ? (
          <SkyCanvas transparent view={{ az: sm.heading, alt: sm.pitch, fov: s.fov, w: size.w, h: size.h, proj: 'rect' }} scene={scene} sunAlt={sunAlt}
            objects={lv.objects} selectedId={target?.id} layers={{ ...s.layers, grid: false, milkyWay: s.layers.milkyWay && !perm?.granted }} c={c} mode={mode} trail={trail.sky} />
        ) : null}
        <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
          {tp?.inView ? (
            <>
              <Circle cx={tp.x} cy={tp.y} r={26} stroke={color} strokeWidth={2} fill="none" />
              {[0, 90, 180, 270].map((d) => { const r = (d * Math.PI) / 180; return <Line key={d} x1={tp.x + Math.cos(r) * 31} y1={tp.y + Math.sin(r) * 31} x2={tp.x + Math.cos(r) * 40} y2={tp.y + Math.sin(r) * 40} stroke={color} strokeWidth={2} />; })}
              {arrow ? (<>
                <Line x1={tp.x + Math.cos(arrow.ang) * 44} y1={tp.y + Math.sin(arrow.ang) * 44} x2={arrow.x} y2={arrow.y} stroke={color} strokeWidth={2.5} strokeLinecap="round" />
                <Polygon fill={color} points={`${arrow.x + Math.cos(arrow.ang) * 11},${arrow.y + Math.sin(arrow.ang) * 11} ${arrow.x + Math.cos(arrow.ang + 2.4) * 10},${arrow.y + Math.sin(arrow.ang + 2.4) * 10} ${arrow.x + Math.cos(arrow.ang - 2.4) * 10},${arrow.y + Math.sin(arrow.ang - 2.4) * 10}`} />
              </>) : null}
              {target!.kind === 'star' ? <SvgText x={tp.x} y={tp.y + 58} fill={INK} fontSize={13} fontFamily={F.sansSemi} textAnchor="middle">{target!.name}</SvgText> : null}
            </>
          ) : null}
          {rise?.inView ? (<>
            <Circle cx={rise.x} cy={rise.y} r={22} stroke={color} strokeWidth={1.5} strokeDasharray="4 5" fill={color} fillOpacity={0.1} />
            <SvgText x={rise.x} y={rise.y - 32} fill={INK} fontSize={12} fontFamily={F.monoMedium} textAnchor="middle">APPEARS HERE</SvgText>
          </>) : null}
        </Svg>
        {edge ? (
          <View style={{ position: 'absolute', left: edge.x - 26, top: edge.y - 26, width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, borderColor: color, backgroundColor: alpha(color.startsWith('#') ? color : '#D97757', 0.18), alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${edge.rotateDeg}deg` }] }}>
            <Ionicons name="arrow-forward" size={26} color={color} />
          </View>
        ) : null}
      </View>

      {/* HUD */}
      <View style={[styles.top, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        <View style={styles.row}>
          <GlassIcon label="Close" onPress={() => router.back()}><Ionicons name="close" size={20} color={INK} /></GlassIcon>
          <Text style={{ fontFamily: F.mono, fontSize: 12, color: INK, opacity: 0.85 }}>{Math.round(wrap360(o.heading))}° {cardinal8(o.heading)} · {Math.round(o.pitch)}° up</Text>
          <GlassIcon label="Compass" active={calib} accent={accent} onPress={() => { tap(); setCalib((v) => !v); }}><Ionicons name="compass-outline" size={19} color={calib ? accent : INK} /></GlassIcon>
        </View>
        <Compass width={size.w - space.lg * 2} heading={sm.heading} targetAz={guide ? (target?.az ?? target?.appearAz ?? null) : null} color={color} sunAz={sunUp ? a.bodies.find((b) => b.id === 'sun')!.az : null} />
        <Glass scheme="dark" strong radius={radius.lg} style={[styles.guide, { borderWidth: StyleSheet.hairlineWidth, borderColor: alpha(color.startsWith('#') ? color : '#D97757', 0.5) }]}>
          <Ionicons name={onTarget ? 'checkmark-circle' : target?.appearT && !tp ? 'time-outline' : 'arrow-up'} size={22} color={onTarget ? c.good : color}
            style={!onTarget && tp && guide ? { transform: [{ rotate: `${(Math.atan2(guide.dAz, guide.dEl) * 180) / Math.PI}deg` }] } : undefined} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: F.serif, fontSize: 22, color: INK }} numberOfLines={1}>{headline}</Text>
            <Text style={{ fontFamily: F.sans, fontSize: 12.5, lineHeight: 17, color: 'rgba(242,238,230,0.72)' }} numberOfLines={3}>{sub}</Text>
          </View>
        </Glass>
        <View style={{ marginTop: 10 }}><ViewFilter red={mode === 'red'} /></View>
        {calib ? (
          <Glass scheme="dark" strong radius={radius.lg} style={styles.sheet}>
            <Text style={{ fontFamily: F.sansSemi, color: INK, fontSize: 14 }}>Compass</Text>
            <Text style={{ fontFamily: F.sans, color: 'rgba(242,238,230,0.7)', fontSize: 12.5, marginTop: 3 }}>
              {o.mode === 'touch' ? 'No motion sensor is answering. Drag to look around.' : o.mode === 'starting' ? 'Waking the motion sensors…' : `${o.accuracy >= 3 ? 'High accuracy' : o.accuracy === 2 ? 'Medium accuracy' : 'Low accuracy, wave the phone in a figure-8'} · ${o.source === 'fused' ? 'gyro' : 'compass'}`}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              {[['◀ 2°', -2], ['2° ▶', 2]].map(([l, d]) => <Pressable key={l} style={styles.small} onPress={() => setSettings({ compassOffset: s.compassOffset + (d as number) })}><Text style={styles.smallT}>{l}</Text></Pressable>)}
              <Pressable style={styles.small} onPress={() => setSettings({ compassOffset: 0 })}><Text style={styles.smallT}>Reset</Text></Pressable>
            </View>
            {sunUp && o.mode === 'sensors' ? (<>
              <Pressable style={[styles.small, { marginTop: 8, borderColor: c.warn }]} onPress={alignSun}><Text style={[styles.smallT, { color: c.warn }]}>Align with the Sun</Text></Pressable>
              <Text style={{ fontFamily: F.sans, color: 'rgba(242,238,230,0.6)', fontSize: 11, marginTop: 6 }}>Centre the Sun using the screen only. Never look at it directly. Then tap.</Text>
            </>) : null}
          </Glass>
        ) : null}
      </View>

      {o.mode === 'touch' && !dragged ? <View style={[styles.hint, { bottom: 300 + insets.bottom }]} pointerEvents="none"><Ionicons name="hand-left-outline" size={15} color={INK} /><Text style={{ fontFamily: F.sansMedium, color: INK, fontSize: 12.5 }}>Drag to look around</Text></View> : null}

      {perm && !perm.granted ? (
        <Glass scheme="dark" strong radius={radius.lg} style={[styles.perm, { bottom: 116 + insets.bottom }]}>
          <Text style={{ fontFamily: F.serif, fontSize: 20, color: INK }}>{perm.canAskAgain ? 'See it on the real sky' : 'Camera is off'}</Text>
          <Text style={{ fontFamily: F.sans, fontSize: 13, color: 'rgba(242,238,230,0.7)', textAlign: 'center', marginTop: 4 }}>{perm.canAskAgain ? 'Turn on the camera to overlay stars and targets on what you see.' : 'Enable it in Settings. Meanwhile the star map works without it.'}</Text>
          {perm.canAskAgain ? <Button title="Allow camera" onPress={requestPerm} style={{ marginTop: 12, alignSelf: 'stretch' }} /> : null}
        </Glass>
      ) : null}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 10 }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: 8 }}>
          {targets.length === 0 ? <Glass scheme="dark" radius={radius.md} style={styles.chip}><Text style={styles.chipSub}>Nothing to find right now.</Text></Glass> : null}
          {targets.map((x) => {
            const on = x.id === target?.id;
            const col = x.kind === 'sat' ? c.sat : x.kind === 'air' ? c.plane : x.kind === 'body' ? (bodyMeta(x.id.slice(5))?.color ?? accent) : INK;
            return (
              <Squish key={x.id} onPress={() => { tap(); setSel(x.id); }} scaleTo={0.93}>
               <Glass scheme="dark" interactive radius={radius.md} style={[styles.chip, on && { borderWidth: 1, borderColor: accent }]}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: mode === 'red' ? c.text : col }} />
                <View>
                  <Text style={styles.chipT} numberOfLines={1}>{x.name}</Text>
                  <Text style={styles.chipSub}>{x.alt != null ? `up · ${Math.round(x.alt)}°` : x.appearT ? `in ${fmtCountdown((x.appearT - lv.now) / 1000)}` : 'soon'}</Text>
                </View>
               </Glass>
              </Squish>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

function Compass({ width, heading, targetAz, color, sunAz }: { width: number; heading: number; targetAz: number | null; color: string; sunAz: number | null }) {
  const span = 100, ppd = width / span, base = Math.round(heading / 5) * 5;
  const ticks: { a: number; x: number }[] = [];
  for (let k = -12; k <= 12; k++) { const a = wrap360(base + k * 5); const x = width / 2 + wrap180(a - heading) * ppd; if (x > 4 && x < width - 4) ticks.push({ a, x }); }
  const pip = (az: number) => { const d = wrap180(az - heading); return { x: width / 2 + Math.max(-span / 2 + 3, Math.min(span / 2 - 3, d)) * ppd, off: Math.abs(d) > span / 2 - 3, left: d < 0 }; };
  const tp = targetAz != null ? pip(targetAz) : null, sp = sunAz != null ? pip(sunAz) : null;
  return (
    <View style={{ width, height: 44, marginHorizontal: space.lg, marginTop: 10 }}>
      {ticks.map(({ a, x }) => {
        const major = a % 45 === 0, mid = a % 15 === 0;
        return (
          <View key={a} style={{ position: 'absolute', left: x - 14, width: 28, alignItems: 'center' }}>
            <View style={{ width: 1, height: major ? 12 : mid ? 8 : 5, backgroundColor: major ? INK : 'rgba(242,238,230,0.5)' }} />
            {mid ? <Text style={{ fontFamily: F.monoMedium, fontSize: major ? 11 : 9, color: a === 0 ? '#D97757' : major ? INK : 'rgba(242,238,230,0.6)', marginTop: 2 }}>{major ? cardinal8(a) : a}</Text> : null}
          </View>
        );
      })}
      <View style={{ position: 'absolute', left: width / 2 - 0.5, top: -4, width: 1, height: 18, backgroundColor: '#D97757' }} />
      {sp ? <Ionicons name="sunny" size={12} color="#E5AE4C" style={{ position: 'absolute', left: sp.x - 6, top: 30 }} /> : null}
      {tp ? <Ionicons name={tp.off ? (tp.left ? 'chevron-back' : 'chevron-forward') : 'caret-up'} size={16} color={color} style={{ position: 'absolute', left: tp.x - 8, top: 28 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg },
  guide: { marginTop: 8, marginHorizontal: space.lg, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  sheet: { marginTop: 8, marginHorizontal: space.lg, padding: 14 },
  small: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.25)' },
  smallT: { fontFamily: F.sansSemi, fontSize: 13, color: INK },
  hint: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: 'rgba(10,9,8,0.6)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16 },
  perm: { position: 'absolute', left: space.xl, right: space.xl, alignItems: 'center', padding: 18 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 9, minWidth: 120 },
  chipT: { fontFamily: F.sansSemi, fontSize: 13, color: INK },
  chipSub: { fontFamily: F.mono, fontSize: 11, color: 'rgba(242,238,230,0.65)' },
});
