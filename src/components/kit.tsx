import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { useNow } from '@/hooks/clock';
import type { UpcomingEvent } from '@/hooks/tracker';
import { bodyMeta, type AstroEvent } from '@/lib/astro';
import { fmtClock, fmtCountdown, fmtDay } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { alpha, F, kindColor, useTheme } from '@/theme';
import { Item, Row, T, Tag } from './ui';

export const openObject = (id: string) => router.push({ pathname: '/object/[id]', params: { id } });
export const openBody = (id: string) => router.push({ pathname: '/body/[id]', params: { id } });
export const openPass = (id: string) => router.push({ pathname: '/pass/[id]', params: { id } });
export const openAR = (id?: string) => router.push({ pathname: '/ar', params: id ? { target: id } : {} });

/** Small square glyph identifying an object kind. */
export function Glyph({ kind, color, size = 32 }: { kind: 'sat' | 'air' | 'planet' | 'moon' | 'sun' | 'star' | 'event' | 'meteor'; color?: string; size?: number }) {
  const { c } = useTheme();
  const map = { sat: 'planet-outline', air: 'airplane-outline', planet: 'ellipse', moon: 'moon', sun: 'sunny', star: 'star', event: 'calendar-outline', meteor: 'flash-outline' } as const;
  const col = color ?? (kind === 'sat' ? c.sat : kind === 'air' ? c.plane : c.text2);
  return (
    <View style={{ width: size, height: size, borderRadius: 8, borderWidth: 1, borderColor: alpha(col.startsWith('#') ? col : '#888888', 0.35), backgroundColor: alpha(col.startsWith('#') ? col : '#888888', 0.08), alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={map[kind]} size={size * 0.48} color={col} />
    </View>
  );
}

/** A planet's colour dot used as a glyph. */
export function BodyDot({ id, size = 32 }: { id: string; size?: number }) {
  const { c, mode } = useTheme();
  const m = bodyMeta(id);
  if (id === 'moon' || id === 'sun') return <Glyph kind={id} color={mode === 'red' ? c.text : m?.color} size={size} />;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: size * 0.42, height: size * 0.42, borderRadius: size, backgroundColor: mode === 'red' ? c.text : m?.color ?? c.text2 }} />
    </View>
  );
}

/**
 * Live/soon countdown rendered as mono text, or a NOW tag. It keeps its own time, so a list of passes does not have to redraw
 * every second for the sake of its numbers; hours away it only shows minutes, and only updates that often.
 */
export function Countdown({ startT, endT }: { startT: number; endT?: number }) {
  const { c } = useTheme();
  const coarse = useNow(15_000);
  const now = useNow(startT - coarse > 3600e3 + 20_000 ? 15_000 : 1000);
  if (startT <= now && (!endT || endT >= now)) return <Tag label="Now" color={c.good} solid />;
  return <T v="mono" style={{ fontSize: 13 }}>{fmtCountdown((startT - now) / 1000)}</T>;
}

export function UpcomingRow({ e, hour12 }: { e: UpcomingEvent; hour12: boolean }) {
  const { c } = useTheme();
  return (
    <Item
      leading={<Glyph kind={e.kind} />}
      title={e.name}
      sub={`${e.detail ? `${e.detail} · ` : ''}${fmtClock(e.startT, hour12)} · ${cardinal(e.startAz)} → ${cardinal(e.endAz)} · peak ${Math.round(e.peakEl)}°${e.visibility === 'daylight' ? ' · daylight' : ''}`}
      trailing={<Countdown startT={e.startT} endT={e.endT} />}
      onPress={() => (e.passId ? openPass(e.passId) : openObject(e.id))}
      chevron={false}
    />
  );
}

/** Coloured legend line. */
export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <Row gap={14} style={{ flexWrap: 'wrap' }}>
      {items.map((i) => (
        <Row key={i.label} gap={6}><View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: i.color }} /><T v="small">{i.label}</T></Row>
      ))}
    </Row>
  );
}

export const openEvent = (id: string) => router.push({ pathname: '/event/[id]', params: { id } });

export const openLaunch = (id: string) => router.push({ pathname: '/launch/[id]', params: { id } });
export const openTransit = (id: string) => router.push({ pathname: '/transit/[id]', params: { id } });

export function EventItem({ e, hour12 }: { e: AstroEvent; hour12: boolean }) {
  const { c } = useTheme();
  const kind = e.kind === 'meteor' ? 'meteor' : e.kind === 'moon' ? 'moon' : e.kind === 'season' || e.bodies[0] === 'sun' ? 'sun' : 'event';
  return (
    <Item leading={<Glyph kind={kind} color={e.visibleHere === false ? c.text3 : undefined} />} title={e.title}
      sub={`${fmtDay(e.date.getTime())}, ${fmtClock(e.date, hour12)} · ${e.detail}`} onPress={() => openEvent(e.id)} />
  );
}

export { kindColor, F };
