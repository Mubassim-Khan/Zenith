// Web / fallback map: Natural Earth coastlines (bundled, no tiles, no attribution banner), regional view around you.
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, G, Path, Polygon } from 'react-native-svg';
import landData from '@/data/land.json';
import { altColor, type LiveMapProps } from './LiveMap.types';

const LAND = landData as unknown as { coast: [number, number][][]; borders: [number, number][][] };

export function LiveMap({ observer, objects, selectedId, onSelect, history, ahead, c }: LiveMapProps) {
  const { width, height } = useWindowDimensions();
  const [span] = useState(14); // degrees of longitude visible
  const lat0 = observer?.lat ?? 25, lon0 = observer?.lon ?? 50;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const pxPerDeg = width / span;
  // local equirectangular projection, stretched in latitude by 1/cos(lat0) so shapes look right near you
  const X =(lon: number) => width / 2 + (((lon - lon0 + 540) % 360) - 180) * pxPerDeg;
  const Y = (lat: number) => height / 2 - (lat - lat0) * pxPerDeg / k;

  // stroke-only coastlines + borders; break a line where it jumps across the date line
  const lines = (set: [number, number][][]) => set.map((ring) => {
    let d = '', prev: [number, number] | null = null;
    for (const [lo, la] of ring) {
      const px = X(lo), py = Y(la);
      d += `${!prev || Math.abs(px - prev[0]) > width ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)} `;
      prev = [px, py];
    }
    return d;
  }).join(' ');
  const [coast, borders] = useMemo(() => [lines(LAND.coast), lines(LAND.borders)],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lat0, lon0, width, height]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0A' }]}>
      <Svg width={width} height={height}>
        <Path d={borders} fill="none" stroke="#2E2B26" strokeWidth={0.7} strokeDasharray="3 3" />
        <Path d={coast} fill="none" stroke="#5A554D" strokeWidth={1} />
        {observer ? <G><Circle cx={X(lon0)} cy={Y(lat0)} r={45 / 111 * pxPerDeg / k} fill={c.accent} fillOpacity={0.06} stroke={c.accent} strokeOpacity={0.4} /><Circle cx={X(lon0)} cy={Y(lat0)} r={5} fill={c.accent} stroke="#fff" strokeWidth={1.5} /></G> : null}
        {history && history.length > 1 ? history.slice(1).map((p, i) => (
          <Path key={i} d={`M${X(history[i].longitude)} ${Y(history[i].latitude)} L${X(p.longitude)} ${Y(p.latitude)}`} stroke={altColor(p.altFt ?? 0)} strokeWidth={2.5} />
        )) : null}
        {ahead && ahead.length > 1 ? <Path d={ahead.map((p, i) => `${i ? 'L' : 'M'}${X(p.longitude)} ${Y(p.latitude)}`).join(' ')} stroke={c.text3} strokeWidth={1.2} strokeDasharray="4 6" fill="none" /> : null}
        {objects.map((o) => {
          const sel = o.id === selectedId, px = X(o.lon), py = Y(o.lat);
          if (px < -20 || px > width + 20 || py < -20 || py > height + 20) return null;
          return o.kind === 'air'
            ? <G key={o.id} transform={`translate(${px} ${py}) rotate(${o.track ?? 0})`}><Polygon points="0,-9 6,7 0,3 -6,7" fill={sel ? c.accent : c.plane} /></G>
            : <Circle key={o.id} cx={px} cy={py} r={sel ? 6 : 4} fill={c.sat} stroke={sel ? c.accent : '#0B0B0A'} strokeWidth={1.5} />;
        })}
      </Svg>
      {objects.map((o) => {
        const px = X(o.lon), py = Y(o.lat);
        if (px < 0 || px > width || py < 0 || py > height) return null;
        return <Pressable key={o.id} onPress={() => onSelect(o.id)} style={{ position: 'absolute', left: px - 14, top: py - 14, width: 28, height: 28 }} />;
      })}
    </View>
  );
}
