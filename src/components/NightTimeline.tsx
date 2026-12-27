import React, { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import type { NightSlot } from '@/hooks/conditions';
import { fmtClock } from '@/lib/format';
import { skyWord } from '@/lib/weather';
import { F, space, useTheme } from '@/theme';
import { Card, Row, T } from './ui';

/** Web: the browser takes any slanted slide for scrolling, unless it is told not to before it starts. The same angles as the gesture on phones. */
function useHoldPage(on: boolean) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !on || !el) return;
    let from: Touch | null = null, ours: boolean | null = null;
    const start = (e: TouchEvent) => { from = e.touches[0]; ours = null; };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const dx = Math.abs(e.touches[0].clientX - from.clientX), dy = Math.abs(e.touches[0].clientY - from.clientY);
      if (ours == null && dx + dy > 0) ours = dx * 2 >= dy;
      if (ours && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); };
  }, [on]);
  return ref;
}

export type Mark = { t: number; name: string };

const LABEL = 58, LANE = 20, GAP = 7, HALF = 30 * 60e3;
const LANES = ['Stars', 'Cloud', 'Moon', 'Passes'] as const;

/**
 * The whole night on one time axis: how many stars show, cloud, moonlight and passes, one lane each. A stronger colour is
 * always "more" of what the lane is called. Touch and slide to read any moment in words.
 */
export function NightTimeline({ slots, marks, now, hour12, moonIllum }: { slots: NightSlot[]; marks: Mark[]; now: number; hour12: boolean; moonIllum: number }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const from = slots[0]?.t ?? 0, to = (slots[slots.length - 1]?.t ?? 0) + HALF, plot = Math.max(0, w - LABEL);
  const pick = (px: number) => { if (plot > 0) setAt(Math.max(from, Math.min(to - 1, from + ((px - LABEL) / plot) * (to - from)))); };
  // a sideways slide belongs to the bar and holds the page still, however much the finger then drifts; an up or down swipe scrolls the page
  // touchAction (web) lets the browser do that scrolling. The types leave it out here, but given to the detector it is forgotten on the next render.
  // @ts-expect-error touchAction
  const pan = usePanGesture({ touchAction: 'pan-y', runOnJS: true, activeOffsetX: [-6, 6], failOffsetY: [-12, 12], onActivate: (e) => pick(e.x), onUpdate: (e) => pick(e.x) });
  // @ts-expect-error touchAction
  const press = useTapGesture({ touchAction: 'pan-y', runOnJS: true, onActivate: (e) => pick(e.x) });
  const slide = useSimultaneousGestures(pan, press);
  const bar = useHoldPage(slots.length >= 4);
  if (slots.length < 4) return null;
  const x = (t: number) => LABEL + ((t - from) / (to - from)) * plot;
  const inside = now > from && now < to;
  const t = at ?? (inside ? now : null);
  const slot = t == null ? null : slots[Math.min(slots.length - 1, Math.floor((t - from) / HALF))];
  const hasStorm = slots.some((q) => q.storm !== 'none'), hasCloud = slots.some((q) => q.cloud != null);
  const lanes = LANES.filter((l) => (l !== 'Cloud' || hasCloud) && (l !== 'Passes' || marks.length));
  const H = lanes.length * (LANE + GAP) - GAP;
  const y = (l: (typeof LANES)[number]) => lanes.indexOf(l) * (LANE + GAP);
  const near = slot ? marks.find((m) => Math.abs(m.t - t!) < 12 * 60e3)?.name : undefined;
  const read = slot
    ? [slot.storm !== 'none' ? `Storms ${slot.storm}` : null, slot.cloud != null ? `${skyWord(slot.cloud)} (${slot.cloud}%)` : null,
      slot.mag >= 0.5 ? `stars to mag ${slot.mag.toFixed(1)}` : 'too bright for stars', slot.moonAlt > 0 ? `Moon ${Math.round(slot.moonAlt)}° up` : 'Moon down', near].filter(Boolean).join(' · ')
    : 'Touch and slide to read any moment. Stronger colour means more.';
  const darkest = slots.reduce((m, q) => (q.mag > m.mag ? q : m));
  const label = `Tonight from ${fmtClock(from, hour12)} to ${fmtClock(to, hour12)}. Darkest around ${fmtClock(darkest.t, hour12)}, stars to magnitude ${darkest.mag.toFixed(1)}.${hasStorm ? ' Storm risk marked.' : ''} ${marks.length} visible passes.`;
  const cell = plot / slots.length;
  // about four clock labels, on whole hours
  const step = Math.max(2, Math.round((to - from) / 3600e3 / 4)) * 3600e3;
  const ticks: number[] = [];
  const h0 = new Date(from); h0.setMinutes(60, 0, 0);
  for (let q = h0.getTime(); q < to - 1800e3; q += step) ticks.push(q);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label">The night{slot ? ` · ${at == null ? 'now' : fmtClock(t!, hour12)}` : ''}</T>
        {hasStorm ? <Row gap={5}><View style={{ width: 12, height: 5, borderRadius: 2, backgroundColor: c.bad }} /><T v="label">Storm risk</T></Row> : null}
      </Row>
      <T v="small" color={c.text2} style={{ marginTop: 4, minHeight: 36 }}>{read}</T>
      <GestureDetector gesture={slide}>
      <View ref={bar} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: slot ? `${fmtClock(t!, hour12)}, ${read}` : undefined }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => setAt(Math.max(from, Math.min(to - 1, (t ?? from) + (e.nativeEvent.actionName === 'increment' ? HALF : -HALF))))}
        onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ marginTop: space.sm, height: H + 24 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, pointerEvents: 'none' }}>
          {lanes.map((l) => <T key={l} v="small" maxFontSizeMultiplier={1.1} style={{ position: 'absolute', top: y(l) + 1, width: LABEL }}>{l}</T>)}
          {w ? (
            <>
              <Svg width={w} height={H + 4}>
                {slots.map((q) => {
                  const px = x(q.t) + 1, cw = Math.max(1, cell - 2);
                  const stars = Math.max(0, Math.min(1, q.mag / 6.5)), moon = q.moonAlt > 0 ? moonIllum * Math.min(1, 0.35 + q.moonAlt / 70) : 0;
                  return (
                    <React.Fragment key={q.t}>
                      <Rect x={px} y={y('Stars')} width={cw} height={LANE} rx={2} fill={c.sat} fillOpacity={0.08 + 0.87 * stars ** 1.6} />
                      {hasCloud ? <Rect x={px} y={y('Cloud')} width={cw} height={LANE} rx={2} fill={c.text2} fillOpacity={q.cloud == null ? 0 : 0.07 + 0.75 * (q.cloud / 100)} /> : null}
                      {hasCloud && q.storm !== 'none' ? <Rect x={px} y={y('Cloud') + LANE - 5} width={cw} height={5} rx={2} fill={c.bad} fillOpacity={q.storm === 'likely' ? 1 : 0.55} /> : null}
                      <Rect x={px} y={y('Moon')} width={cw} height={LANE} rx={2} fill={c.text} fillOpacity={0.05 + 0.75 * moon} />
                    </React.Fragment>
                  );
                })}
                {marks.length ? <Line x1={LABEL} x2={w} y1={y('Passes') + LANE / 2} y2={y('Passes') + LANE / 2} stroke={c.line} strokeWidth={1} /> : null}
                {marks.map((m) => <Circle key={`${m.name}${m.t}`} cx={x(m.t)} cy={y('Passes') + LANE / 2} r={5} fill={c.accent} stroke={c.surface} strokeWidth={2} />)}
                {t != null ? <Line x1={x(t)} x2={x(t)} y1={0} y2={H + 4} stroke={c.text} strokeWidth={1.5} /> : null}
              </Svg>
              {ticks.filter((q) => x(q) <= w - 20).map((q) => <T key={q} v="label" maxFontSizeMultiplier={1.1} style={{ position: 'absolute', top: H + 8, left: x(q) - 30, width: 60, textAlign: 'center', fontFamily: F.mono, letterSpacing: 0 }}>{fmtClock(q, hour12).replace(':00', '').replace(/^0(?=\d )/, '')}</T>)}
            </>
          ) : null}
        </View>
      </View>
      </GestureDetector>
    </Card>
  );
}
