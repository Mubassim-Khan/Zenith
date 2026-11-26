import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import type { Obj } from '@/hooks/tracker';
import { D2R } from '@/lib/geo';
import { F, useTheme } from '@/theme';

export type TrailPoint = { az: number; el: number };

/** Compact all-sky chart (you at the centre, north up) for detail screens. */
export function SkyChart({ size, objects, selectedId, onSelect, trail, sun, minEl }: {
  size: number; objects: Obj[]; selectedId?: string | null; onSelect?: (id: string) => void;
  trail?: TrailPoint[]; sun?: { az: number; el: number } | null; minEl: number;
}) {
  const { c } = useTheme();
  const cx = size / 2, R = size / 2 - 22;
  const pt = (az: number, el: number) => { const r = (R * (90 - Math.max(0, el))) / 90, a = az * D2R; return { x: cx + r * Math.sin(a), y: cx - r * Math.cos(a) }; };
  const visible = objects.filter((o) => o.el > 0);
  const tp = (trail ?? []).filter((p) => p.el > -1).map((p) => pt(p.az, p.el));
  const last = tp[tp.length - 1], prev = tp[tp.length - 2];

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={cx} cy={cx} r={R} fill={c.surface} stroke={c.lineStrong} strokeWidth={1} />
        {[30, 60].map((e) => <Circle key={e} cx={cx} cy={cx} r={(R * (90 - e)) / 90} fill="none" stroke={c.line} strokeWidth={1} />)}
        <Line x1={cx - R} y1={cx} x2={cx + R} y2={cx} stroke={c.line} />
        <Line x1={cx} y1={cx - R} x2={cx} y2={cx + R} stroke={c.line} />
        <Circle cx={cx} cy={cx} r={(R * (90 - minEl)) / 90} fill="none" stroke={c.accent} strokeOpacity={0.45} strokeDasharray="3 5" />
        {([['N', 0], ['E', 90], ['S', 180], ['W', 270]] as const).map(([t, a]) => {
          const p = pt(a, -11);
          return <SvgText key={t} x={p.x} y={p.y + 4} fill={t === 'N' ? c.accent : c.text3} fontSize={11} fontFamily={F.monoMedium} textAnchor="middle">{t}</SvgText>;
        })}
        {tp.length > 1 ? (
          <>
            <Path d={tp.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} stroke={c.accent} strokeWidth={1.8} strokeDasharray="2 5" strokeLinecap="round" fill="none" />
            {last && prev ? (() => {
              const ang = Math.atan2(last.y - prev.y, last.x - prev.x), s = 6;
              const q = (a: number) => `${last.x + Math.cos(ang + a) * s},${last.y + Math.sin(ang + a) * s}`;
              return <Polygon points={`${last.x + Math.cos(ang) * s},${last.y + Math.sin(ang) * s} ${q(2.5)} ${q(-2.5)}`} fill={c.accent} />;
            })() : null}
          </>
        ) : null}
        {sun && sun.el > 0 ? (() => { const p = pt(sun.az, sun.el); return <Circle cx={p.x} cy={p.y} r={5} fill={c.warn} />; })() : null}
        {visible.map((o) => {
          const p = pt(o.az, o.el), sel = o.id === selectedId;
          const col = o.kind === 'sat' ? c.sat : c.plane;
          return (
            <G key={o.id}>
              {sel ? <Circle cx={p.x} cy={p.y} r={10} fill="none" stroke={c.text} strokeWidth={1.5} /> : null}
              {o.kind === 'sat' ? <Circle cx={p.x} cy={p.y} r={sel ? 5 : 3.5} fill={col} />
                : <G transform={`translate(${p.x} ${p.y}) rotate(${o.track ?? 0})`}><Polygon points="0,-7 5,6 0,3 -5,6" fill={col} /></G>}
            </G>
          );
        })}
      </Svg>
      {onSelect ? visible.map((o) => { const p = pt(o.az, o.el); return <Pressable key={o.id} onPress={() => onSelect(o.id)} style={{ position: 'absolute', left: p.x - 14, top: p.y - 14, width: 28, height: 28 }} />; }) : null}
    </View>
  );
}
