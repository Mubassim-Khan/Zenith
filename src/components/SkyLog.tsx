import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { trajectory } from '@/lib/orbit';
import { hasSeen, lastWeek, streak, uniqueSeen, type Sighting } from '@/lib/skylog';
import { logSighting, useLog } from '@/store/log';
import { useLostNights } from '@/store/nights';
import { setSettings, useSettings } from '@/store/settings';
import { alpha, F, radius, space, useTheme } from '@/theme';
import { Button, Card, Row, T, tap } from './ui';

/** Success haptic: a slightly richer "you did it" than a tap. */
export const celebrate = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };

export const openShare = (q: { id: string } | { month: string }) => router.push({ pathname: '/share', params: q });

/** points kept of a satellite's path: enough for a smooth line on a picture */
const PATH_POINTS = 14;

/** "I saw it": adds to the sky log, with the path it took. Once logged it turns into a quiet confirmation that offers the picture. */
export function SeenButton({ id, name, spot, small, style }: { id: string; name: string; /** where it is now, for things that stand still */ spot?: { az: number; alt: number } | null; small?: boolean; style?: React.ComponentProps<typeof Button>['style'] }) {
  const log = useLog();
  const t = useTracker();
  const { c } = useTheme();
  const seen = hasSeen(log, id);
  if (seen) {
    return (
      <Animated.View entering={ZoomIn.springify().damping(14)} style={[{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.sm, backgroundColor: alpha(c.good, 0.12), borderWidth: 1, borderColor: alpha(c.good, 0.4) }, style]}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: small ? 9 : 13, paddingHorizontal: 14 }}>
          <Ionicons name="checkmark-circle" size={small ? 15 : 17} color={c.good} />
          <Text style={{ fontFamily: F.sansSemi, fontSize: small ? 13.5 : 15, color: c.good }}>In your sky log</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Share that you saw ${name}`} onPress={() => { tap(); openShare({ id }); }} hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: small ? 9 : 13, paddingHorizontal: 16, borderLeftWidth: 1, borderLeftColor: alpha(c.good, 0.4) }}>
          <Ionicons name="share-outline" size={small ? 15 : 17} color={c.good} />
          <Text style={{ fontFamily: F.sansSemi, fontSize: small ? 13.5 : 15, color: c.good }}>Share</Text>
        </Pressable>
      </Animated.View>
    );
  }
  const log1 = () => {
    let path: Sighting['path'] = spot ? [[Math.round(spot.az), Math.round(spot.alt)]] : undefined;
    const p = t.passes.find((x) => x.id === id), def = p && t.satDefs.get(p.norad);
    if (p && def && t.observer) {
      const secs = (p.setT - p.riseT) / 1000;
      path = trajectory(def, p.riseT, secs, Math.max(5, secs / PATH_POINTS), t.observer).filter((x) => x.el >= 0).map((x) => [Math.round(x.az), Math.round(x.el)]);
    }
    logSighting(id, name, Date.now(), path);
    celebrate();
  };
  return <Button title="I saw it" icon="eye-outline" kind="secondary" small={small} style={style} onPress={log1} />;
}

/** Your streak of nights, how much you have seen, and the last week at a glance. This is the reason to come back tomorrow. */
export function SkyLogCard() {
  const log = useLog();
  const { c } = useTheme();
  const now = useNow(60_000);
  const lost = useLostNights();
  const n = streak(log, now, lost);
  const week = lastWeek(log, now, lost);
  const today = new Date(now - 6 * 3600e3).getDay();
  const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ gap: 2 }}>
          <T v="label">Your sky log</T>
          {log.length ? (
            <Row gap={8} style={{ alignItems: 'baseline' }}>
              <Text style={{ fontFamily: F.serif, fontSize: 40, lineHeight: 44, color: n ? c.accent : c.text, fontVariant: ['tabular-nums'] }}>{n}</Text>
              <T v="body">{n === 1 ? 'night in a row' : 'nights in a row'}</T>
            </Row>
          ) : <T v="serif" style={{ marginTop: 4 }}>Nothing yet.</T>}
        </View>
        {log.length ? (
          <View style={{ alignItems: 'flex-end' }}>
            <T v="mono">{log.length} seen</T>
            <T v="small">{uniqueSeen(log)} different</T>
          </View>
        ) : null}
      </Row>
      {log.length ? (
        <Row gap={8} style={{ marginTop: space.md, justifyContent: 'space-between' }}>
          {week.map((mark, i) => (
            <View key={i} style={{ alignItems: 'center', gap: 5, flex: 1 }}>
              <Animated.View entering={FadeIn.delay(120 + i * 60)} style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: mark === 'seen' ? c.accent : 'transparent', borderWidth: mark === 'seen' ? 0 : 1, borderColor: c.lineStrong }} accessible accessibilityLabel={mark === 'seen' ? 'Seen something' : mark === 'lost' ? 'Lost to the weather' : 'Nothing logged'}>
                {mark === 'seen' ? <Ionicons name="star" size={13} color={c.onAccent} /> : mark === 'lost' ? <Ionicons name="cloud" size={13} color={c.text3} /> : null}
              </Animated.View>
              <T v="label">{letters[(today - (6 - i) + 7 * 2) % 7]}</T>
            </View>
          ))}
        </Row>
      ) : null}
      {log.length ? week.includes('lost') ? <T v="small" style={{ marginTop: space.md }}>Nights lost to cloud or storms don’t break your run.</T> : null : (
        <T v="small" style={{ marginTop: 4 }}>When you spot a satellite, a planet or the Moon, tap “I saw it” and it lands here. Keep a run of nights going; cloudy ones don’t count against you.</T>
      )}
    </Card>
  );
}

/** Asks once whether to send a briefing at dusk. The one notification worth turning on first. */
export function DuskNudge() {
  const s = useSettings();
  const { c } = useTheme();
  if (s.digest || s.digestDismissed || Platform.OS === 'web') return null;
  return (
    <Card tone={alpha(c.accent, 0.5)}>
      <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
        <Ionicons name="moon-outline" size={22} color={c.accent} style={{ marginTop: 2 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="heading">A nudge at dusk?</T>
          <T v="small">One short note before sunset with the best thing to see tonight, when, and which way to look. Nothing else.</T>
        </View>
      </Row>
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button title="Yes, tell me" kind="accent" small onPress={() => { setSettings({ digest: true }); celebrate(); }} style={{ flex: 1 }} />
        <Button title="Not now" kind="ghost" small onPress={() => { tap(); setSettings({ digestDismissed: true }); }} />
      </Row>
    </Card>
  );
}
