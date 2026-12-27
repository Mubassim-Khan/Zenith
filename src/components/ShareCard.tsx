import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { fmtClock } from '@/lib/format';
import { D2R } from '@/lib/geo';
import { compassWord } from '@/lib/pick';
import { stampName, stampOf, type Recap } from '@/lib/passport';
import type { Sighting } from '@/lib/skylog';
import { F } from '@/theme';
import { PALETTES } from '@/palettes';
import { Logo, Wordmark } from './Logo';

/** The picture is always the night palette, whatever the app is wearing. Its size is fixed, so it looks the same from every phone. */
const c = PALETTES.night;
export const CARD_W = 340, CARD_H = 425;
const CX = CARD_W / 2, CY = 158, R = 118;

/** the same few stars for the same sighting, every time */
function stars(seed: string, n = 46) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9 | 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  return Array.from({ length: n }, () => ({ x: rnd() * CARD_W, y: rnd() * 300, r: 0.4 + rnd() ** 3 * 1.3, o: 0.25 + rnd() * 0.6 }));
}

function Frame({ seed, children }: { seed: string; children: React.ReactNode }) {
  return (
    <View style={{ width: CARD_W, height: CARD_H, overflow: 'hidden', backgroundColor: c.bg }}>
      <LinearGradient colors={['#070B16', '#131A2C', '#2A2024']} locations={[0, 0.62, 1]} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} />
      <Svg width={CARD_W} height={CARD_H} style={{ position: 'absolute' }}>
        {stars(seed).map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={c.star} fillOpacity={s.o} />)}
      </Svg>
      {children}
      <View style={{ position: 'absolute', right: 20, bottom: 18, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Logo size={17} ink={c.text2} dot={c.accent} /><Wordmark size={16} color={c.text2} />
      </View>
    </View>
  );
}

const label = { fontFamily: F.mono, fontSize: 10.5, letterSpacing: 1.2, color: c.text2, textTransform: 'uppercase' } as const;
/** "ISS", not "ISS (ZARYA)" */
export const sightingName = (s: Sighting) => { const k = stampOf(s); return (k && k !== 'sat-any' && !/^(meteor|conjunction|eclipse)$/.test(k) && stampName(k)) || s.name; };

/** One sighting: the sky overhead as a circle, and the path it took across. Never says where on Earth. */
export function SightingCard({ s, hour12 }: { s: Sighting; hour12: boolean }) {
  const pt = ([az, el]: [number, number]) => { const r = (R * (90 - Math.max(0, el))) / 90, a = az * D2R; return [CX + r * Math.sin(a), CY - r * Math.cos(a)] as const; };
  const path = s.path ?? [], pts = path.map(pt), last = pts[pts.length - 1];
  const top = path.length ? path.reduce((a, b) => (b[1] > a[1] ? b : a)) : null;
  const d = new Date(s.t);
  const where = !top ? null : path.length > 1 ? `${compassWord(path[0][0])} to ${compassWord(path[path.length - 1][0])}, ${Math.round(top[1])}° at its highest` : `${Math.round(top[1])}° up in the ${compassWord(top[0])}`;
  return (
    <Frame seed={s.id}>
      <Svg width={CARD_W} height={CARD_H} style={{ position: 'absolute' }}>
        <Circle cx={CX} cy={CY} r={R} fill="#05070D" fillOpacity={0.45} stroke={c.text2} strokeOpacity={0.5} strokeWidth={1} />
        {[30, 60].map((e) => <Circle key={e} cx={CX} cy={CY} r={(R * (90 - e)) / 90} fill="none" stroke={c.text2} strokeOpacity={0.18} strokeWidth={1} />)}
        <Line x1={CX - R} y1={CY} x2={CX + R} y2={CY} stroke={c.text2} strokeOpacity={0.12} />
        <Line x1={CX} y1={CY - R} x2={CX} y2={CY + R} stroke={c.text2} strokeOpacity={0.12} />
        {pts.length > 1 ? <Path d={pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')} fill="none" stroke={c.accent} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /> : null}
        {last ? <><Circle cx={last[0]} cy={last[1]} r={11} fill={c.accent} fillOpacity={0.22} /><Circle cx={last[0]} cy={last[1]} r={4.5} fill={c.star} /></> : null}
      </Svg>
      {([['N', CX, CY - R - 11], ['E', CX + R + 11, CY], ['S', CX, CY + R + 11], ['W', CX - R - 11, CY]] as const).map(([t, x, y]) => (
        <Text key={t} style={{ position: 'absolute', left: x - 10, top: y - 8, width: 20, textAlign: 'center', fontFamily: F.monoMedium, fontSize: 11, lineHeight: 16, color: c.text2 }}>{t}</Text>
      ))}
      <View style={{ position: 'absolute', left: 20, right: 20, bottom: 48, gap: 4 }}>
        <Text style={label}>I saw</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.serif, fontSize: 38, lineHeight: 42, color: c.text }}>{sightingName(s)}</Text>
        {where ? <Text numberOfLines={1} style={{ fontFamily: F.sans, fontSize: 13, color: c.text2 }}>{where.charAt(0).toUpperCase() + where.slice(1)}</Text> : null}
      </View>
      <Text style={[label, { position: 'absolute', left: 20, bottom: 20 }]}>{d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} · {fmtClock(d, hour12)}</Text>
    </Frame>
  );
}

export const monthName = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });

/** A month in numbers. */
export function RecapCard({ r }: { r: Recap }) {
  const cell = (n: number, t: string) => (
    <View key={t} style={{ flex: 1 }}>
      <Text style={{ fontFamily: F.serif, fontSize: 54, lineHeight: 58, color: c.text }}>{n}</Text>
      <Text style={label}>{t}</Text>
    </View>
  );
  return (
    <Frame seed={r.month}>
      <View style={{ position: 'absolute', left: 22, right: 22, top: 26, gap: 4 }}>
        <Text style={label}>My sky in</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.serif, fontSize: 40, lineHeight: 46, color: c.accent }}>{monthName(r.month)}</Text>
      </View>
      <View style={{ position: 'absolute', left: 22, right: 22, top: 142, flexDirection: 'row' }}>
        {[cell(r.nights, r.nights === 1 ? 'night out' : 'nights out'), cell(r.sightings, 'seen'), cell(r.fresh.length, r.fresh.length === 1 ? 'first time' : 'first times')]}
      </View>
      <View style={{ position: 'absolute', left: 22, right: 22, top: 262, gap: 10 }}>
        {r.best ? <View><Text style={label}>Best sighting</Text><Text numberOfLines={1} style={{ fontFamily: F.serif, fontSize: 25, lineHeight: 31, color: c.text }}>{sightingName(r.best)}</Text></View> : null}
        {r.fresh.length ? <Text numberOfLines={2} style={{ fontFamily: F.sans, fontSize: 13, lineHeight: 18, color: c.text2 }}>First sight of {r.fresh.slice(0, 6).join(', ')}{r.fresh.length > 6 ? ` and ${r.fresh.length - 6} more` : ''}</Text> : null}
      </View>
    </Frame>
  );
}
