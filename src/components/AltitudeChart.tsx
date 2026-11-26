import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { AltSample, Night } from '@/lib/astro';
import { fmtClock } from '@/lib/format';
import { alpha, F, space, useTheme } from '@/theme';

/**
 * Altitude through the night (Stellarium-style graph): twilight bands, the object's height above the
 * horizon, its peak, the visibility threshold and "now".
 */
export function AltitudeChart({ samples, night, color, hour12, now, minAlt = 10 }: {
  samples: AltSample[]; night: Night; color: string; hour12: boolean; now: number; minAlt?: number;
}) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const W = width - space.lg * 2, H = 170, padL = 30, padB = 22, padT = 10;
  if (samples.length < 2) return null;
  const t0 = samples[0].t, t1 = samples[samples.length - 1].t;
  const x = (t: number) => padL + ((t - t0) / (t1 - t0)) * (W - padL - 6);
  const y = (alt: number) => padT + (1 - (Math.max(-10, Math.min(90, alt)) + 10) / 100) * (H - padT - padB);
  const band = (a: Date | null, b: Date | null, op: number) => (a && b ? <Rect x={x(Math.max(t0, a.getTime()))} y={padT} width={Math.max(0, x(Math.min(t1, b.getTime())) - x(Math.max(t0, a.getTime())))} height={H - padT - padB} fill={c.text} fillOpacity={op} /> : null);
  const d = samples.map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(s.alt).toFixed(1)}`).join(' ');
  const peak = samples.reduce((m, s) => (s.alt > m.alt ? s : m), samples[0]);
  const ticks: number[] = [];
  const firstHour = Math.ceil(t0 / 3600e3) * 3600e3;
  for (let t = firstHour; t < t1; t += 3 * 3600e3) ticks.push(t);

  return (
    <View>
      <Svg width={W} height={H}>
        {/* darkness bands: civil, nautical, astronomical */}
        {band(night.civilDusk, night.civilDawn, 0.035)}
        {band(night.nauticalDusk, night.nauticalDawn, 0.045)}
        {band(night.astroDusk, night.astroDawn, 0.06)}
        {[0, 30, 60, 90].map((a) => (
          <React.Fragment key={a}>
            <Line x1={padL} x2={W - 6} y1={y(a)} y2={y(a)} stroke={a === 0 ? c.lineStrong : c.line} strokeWidth={a === 0 ? 1 : 0.6} />
            <SvgText x={4} y={y(a) + 3.5} fontSize={9.5} fill={c.text3} fontFamily={F.mono}>{a}°</SvgText>
          </React.Fragment>
        ))}
        <Line x1={padL} x2={W - 6} y1={y(minAlt)} y2={y(minAlt)} stroke={c.accent} strokeOpacity={0.45} strokeWidth={0.8} strokeDasharray="3 4" />
        <Path d={d} stroke={color} strokeWidth={2} fill="none" />
        <Path d={`${d} L${x(t1)} ${y(-10)} L${x(t0)} ${y(-10)} Z`} fill={alpha(color.startsWith('#') ? color : '#888888', 0.08)} />
        {peak.alt > 0 ? <Circle cx={x(peak.t)} cy={y(peak.alt)} r={3.5} fill={color} /> : null}
        {peak.alt > 0 ? <SvgText x={Math.min(W - 60, x(peak.t) + 6)} y={y(peak.alt) - 6} fontSize={10} fill={c.text2} fontFamily={F.mono}>{`${Math.round(peak.alt)}° ${fmtClock(peak.t, hour12)}`}</SvgText> : null}
        {now > t0 && now < t1 ? <Line x1={x(now)} x2={x(now)} y1={padT} y2={H - padB} stroke={c.text} strokeOpacity={0.6} strokeWidth={1} /> : null}
        {ticks.map((t) => <SvgText key={t} x={x(t) - 14} y={H - 6} fontSize={9.5} fill={c.text3} fontFamily={F.mono}>{fmtClock(t, hour12)}</SvgText>)}
      </Svg>
    </View>
  );
}
