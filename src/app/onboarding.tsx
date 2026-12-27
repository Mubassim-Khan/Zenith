import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera } from 'expo-camera';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { DeviceMotion } from 'expo-sensors';
import React, { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Polygon } from 'react-native-svg';
import { Logo } from '@/components/Logo';
import { Button, Row, T, tap } from '@/components/ui';
import { setSettings } from '@/store/settings';
import { F, radius, space, useTheme } from '@/theme';

type PermKey = 'location' | 'camera' | 'motion' | 'notifications';
type PermState = 'idle' | 'ok' | 'no';

/** Minimal line illustrations, one per slide. */
function Art({ kind, size }: { kind: number; size: number }) {
  const { c } = useTheme();
  const ink = c.text, dim = c.lineStrong;
  return (
    <Svg width={size} height={size * 0.7} viewBox="0 0 100 70">
      <Line x1={6} y1={58} x2={94} y2={58} stroke={dim} strokeWidth={0.8} />
      {kind === 0 && (<>
        <Path d="M 14 58 A 40 40 0 0 1 70 21" stroke={ink} strokeWidth={1.4} fill="none" />
        <Path d="M 70 21 A 40 40 0 0 1 86 36" stroke={ink} strokeOpacity={0.4} strokeWidth={1} strokeDasharray="0.5 4" strokeLinecap="round" fill="none" />
        <Circle cx={70} cy={21} r={3} fill={c.accent} />
        <Polygon points="30,30 34,33 30,32 26,33" fill={c.plane} transform="rotate(20 30 31)" />
        {[[20, 12], [48, 8], [86, 14], [60, 40], [40, 46]].map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={0.7} fill={ink} fillOpacity={0.7} />)}
      </>)}
      {kind === 1 && (<>
        {[[18, 20, 1.6], [30, 14, 1.1], [44, 22, 1.3], [56, 12, 1.8], [70, 26, 1.1], [82, 16, 1.4]].map(([x, y, r], i) => <Circle key={i} cx={x} cy={y} r={r} fill={ink} />)}
        <Path d="M 18 20 L 30 14 L 44 22 L 56 12 L 70 26 L 82 16" stroke={ink} strokeOpacity={0.35} strokeWidth={0.6} fill="none" />
        <Circle cx={36} cy={42} r={4.5} fill="#E9C9A0" />
        <Circle cx={62} cy={46} r={2.6} fill="#E07A5F" />
      </>)}
      {kind === 2 && (<>
        <Path d="M 10 58 Q 50 -6 90 58" stroke={ink} strokeOpacity={0.25} strokeWidth={0.8} fill="none" strokeDasharray="1.5 2.5" />
        <Circle cx={50} cy={26} r={2.5} fill={c.accent} />
        <Circle cx={50} cy={26} r={8} stroke={c.accent} strokeWidth={0.9} fill="none" />
        <Line x1={50} y1={14} x2={50} y2={17} stroke={c.accent} strokeWidth={0.9} />
        <Line x1={50} y1={35} x2={50} y2={38} stroke={c.accent} strokeWidth={0.9} />
        <Line x1={38} y1={26} x2={41} y2={26} stroke={c.accent} strokeWidth={0.9} />
        <Line x1={59} y1={26} x2={62} y2={26} stroke={c.accent} strokeWidth={0.9} />
        <Path d="M 58 30 L 68 37" stroke={c.accent} strokeWidth={1.2} /><Polygon points="70,38.5 65.5,37.5 67.8,34.5" fill={c.accent} />
      </>)}
      {kind === 3 && (<>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <Line key={i} x1={14 + i * 12} y1={18} x2={14 + i * 12} y2={52} stroke={dim} strokeWidth={0.5} />)}
        <Path d="M 14 50 C 30 46, 40 22, 52 20 S 76 40, 86 48" stroke={c.accent} strokeWidth={1.4} fill="none" />
        <Circle cx={52} cy={20} r={2} fill={c.accent} />
      </>)}
      {kind === 4 && (<>
        <Circle cx={50} cy={34} r={14} stroke={ink} strokeWidth={1} fill="none" />
        <Circle cx={50} cy={34} r={2} fill={c.accent} />
      </>)}
    </Svg>
  );
}

const SLIDES = [
  { eyebrow: 'Welcome', title: 'Everything above you, explained.', body: 'Satellites, the space station, aircraft, planets and stars. See what they are, where they are, and when you can see them from exactly where you stand.' },
  { eyebrow: 'The sky', title: 'A planetarium in your pocket.', body: 'Drag around a realistic sky with 5,000 stars, constellations, the Milky Way, the Moon and planets. Scrub through time to see tonight before it happens.' },
  { eyebrow: 'Look', title: 'Point your phone, find it.', body: 'The camera guide overlays the sky on what you see, with an arrow to turn toward, which way it travels, and a countdown until it’s clearly visible.' },
  { eyebrow: 'The almanac', title: 'Know when, not just what.', body: 'The next good night for each planet, the best month for every constellation, satellite passes, meteor showers, eclipses and conjunctions, all for your location.' },
  { eyebrow: 'Permissions', title: 'A few things, all optional.', body: 'Each one unlocks a feature. You can change them any time, or enter your location by hand.' },
];

export default function Onboarding() {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const ref = useRef<any>(null);
  const [page, setPage] = useState(0);
  const [perm, setPerm] = useState<Record<PermKey, PermState>>({ location: 'idle', camera: 'idle', motion: 'idle', notifications: 'idle' });
  const last = page === SLIDES.length - 1;
  const go = (p: number) => { ref.current?.scrollTo({ x: p * width, animated: true }); setPage(p); };
  const finish = () => { setSettings({ onboarded: true }); router.replace('/(tabs)'); };

  const ask = async (k: PermKey) => {
    tap();
    try {
      let ok = false;
      if (k === 'location') ok = (await Location.requestForegroundPermissionsAsync()).granted;
      if (k === 'camera') ok = (await Camera.requestCameraPermissionsAsync()).granted;
      if (k === 'motion') ok = (await DeviceMotion.requestPermissionsAsync()).granted;
      if (k === 'notifications') ok = Platform.OS === 'web' ? false : (await Notifications.requestPermissionsAsync()).granted;
      setPerm((p) => ({ ...p, [k]: ok ? 'ok' : 'no' }));
    } catch { setPerm((p) => ({ ...p, [k]: 'no' })); }
  };
  const PERMS: { k: PermKey; icon: React.ComponentProps<typeof Ionicons>['name']; title: string; why: string; without: string }[] = [
    { k: 'location', icon: 'location-outline', title: 'Location', why: 'Works out which satellites and planets are above you', without: 'Without it, type your coordinates in Settings → Location.' },
    { k: 'camera', icon: 'scan-outline', title: 'Camera', why: 'Draws the sky guide over what you see', without: 'Without it, the Look button is off; the Sky tab still works.' },
    { k: 'motion', icon: 'compass-outline', title: 'Motion & compass', why: 'Knows which way you are pointing the phone', without: 'Without it, you drag the sky with a finger instead.' },
    { k: 'notifications', icon: 'notifications-outline', title: 'Notifications', why: 'A heads-up before a pass, and a note at dusk', without: 'Without it, nothing is sent and you check the app yourself.' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ justifyContent: 'space-between', paddingTop: insets.top + space.sm, paddingHorizontal: space.xl, height: 56 + insets.top }}>
        <Logo size={44} ink={c.text} dot={c.accent} />
        {!last ? <Pressable onPress={finish} hitSlop={12}><T v="label">Skip</T></Pressable> : null}
      </Row>
      <ScrollView ref={ref} horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {SLIDES.map((sl, i) => (
          <View key={i} style={{ width, paddingHorizontal: space.xl, justifyContent: 'center' }}>
            <View style={{ alignItems: 'center', marginBottom: space.xl }}><Art kind={i} size={Math.min(width - 64, 300)} /></View>
            <T v="label" color={c.accent}>{`0${i + 1} · ${sl.eyebrow}`}</T>
            <Text style={{ fontFamily: F.serif, fontSize: 38, lineHeight: 42, color: c.text, marginTop: space.sm, letterSpacing: -0.4 }}>{sl.title}</Text>
            <T v="body" style={{ marginTop: space.md }}>{sl.body}</T>
            {i === SLIDES.length - 1 ? (
              <View style={{ marginTop: space.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.md, overflow: 'hidden' }}>
                {PERMS.map((p, j) => (
                  <Pressable key={p.k} accessibilityRole="button" accessibilityLabel={`${p.title}. ${p.why}`} onPress={() => ask(p.k)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderTopWidth: j ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line, backgroundColor: c.surface }}>
                    <Ionicons name={p.icon} size={20} color={perm[p.k] === 'ok' ? c.good : perm[p.k] === 'no' ? c.warn : c.text} />
                    <View style={{ flex: 1 }}><T v="heading" style={{ fontSize: 15 }}>{p.title}</T><T v="small" color={perm[p.k] === 'no' ? c.warn : undefined}>{perm[p.k] === 'no' ? p.without : p.why}</T></View>
                    {perm[p.k] === 'ok' ? <Ionicons name="checkmark" size={18} color={c.good} /> : <T v="label" color={c.accent}>{perm[p.k] === 'no' ? 'Retry' : 'Allow'}</T>}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: space.xl, paddingBottom: insets.bottom + space.lg, gap: space.lg }}>
        <Row gap={6}>
          {SLIDES.map((_, i) => <View key={i} style={{ height: 2, flex: 1, borderRadius: 1, backgroundColor: i <= page ? c.text : c.line }} />)}
        </Row>
        <Row gap={space.sm}>
          {page > 0 ? <Button title="Back" kind="secondary" onPress={() => go(page - 1)} style={{ flex: 0.45 }} /> : null}
          <Button title={last ? 'Start exploring' : 'Continue'} onPress={() => (last ? finish() : go(page + 1))} style={{ flex: 1 }} />
        </Row>
      </View>
    </View>
  );
}
