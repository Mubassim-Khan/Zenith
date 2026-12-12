import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { Platform, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useTracker } from '@/hooks/tracker';
import { addSighting, hasSeen, lastWeek, streak, uniqueSeen } from '@/lib/skylog';
import { getSettings, setSettings, useSettings } from '@/store/settings';
import { alpha, F, radius, space, useTheme } from '@/theme';
import { Button, Card, Row, T, tap } from './ui';

/** Success haptic: a slightly richer "you did it" than a tap. */
export const celebrate = () => { if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };

/** "I saw it": adds to the sky log. Once logged it turns into a quiet confirmation. */
export function SeenButton({ id, name, small, style }: { id: string; name: string; small?: boolean; style?: React.ComponentProps<typeof Button>['style'] }) {
  const s = useSettings();
  const { c } = useTheme();
  const seen = hasSeen(s.log, id);
  if (seen) {
    return (
      <Animated.View entering={ZoomIn.springify().damping(14)} style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: small ? 9 : 13, paddingHorizontal: 14, borderRadius: radius.sm, backgroundColor: alpha(c.good, 0.12), borderWidth: 1, borderColor: alpha(c.good, 0.4) }, style]}>
        <Ionicons name="checkmark-circle" size={small ? 15 : 17} color={c.good} />
        <Text style={{ fontFamily: F.sansSemi, fontSize: small ? 13.5 : 15, color: c.good }}>In your sky log</Text>
      </Animated.View>
    );
  }
  return (
    <Button title="I saw it" icon="eye-outline" kind="secondary" small={small} style={style}
      onPress={() => { setSettings({ log: addSighting(getSettings().log, { id, name, t: Date.now() }) }); celebrate(); }} />
  );
}

/** Your streak of nights, how much you have seen, and the last week at a glance. This is the reason to come back tomorrow. */
export function SkyLogCard() {
  const s = useSettings();
  const { c } = useTheme();
  const now = useTracker().now;
  const n = streak(s.log, now);
  const week = lastWeek(s.log, now);
  const today = new Date(now - 6 * 3600e3).getDay();
  const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ gap: 2 }}>
          <T v="label">Your sky log</T>
          {s.log.length ? (
            <Row gap={8} style={{ alignItems: 'baseline' }}>
              <Text style={{ fontFamily: F.serif, fontSize: 40, lineHeight: 44, color: n ? c.accent : c.text, fontVariant: ['tabular-nums'] }}>{n}</Text>
              <T v="body">{n === 1 ? 'night in a row' : 'nights in a row'}</T>
            </Row>
          ) : <T v="serif" style={{ marginTop: 4 }}>Nothing yet.</T>}
        </View>
        {s.log.length ? (
          <View style={{ alignItems: 'flex-end' }}>
            <T v="mono">{s.log.length} seen</T>
            <T v="small">{uniqueSeen(s.log)} different</T>
          </View>
        ) : null}
      </Row>
      {s.log.length ? (
        <Row gap={8} style={{ marginTop: space.md, justifyContent: 'space-between' }}>
          {week.map((on, i) => (
            <View key={i} style={{ alignItems: 'center', gap: 5, flex: 1 }}>
              <Animated.View entering={FadeIn.delay(120 + i * 60)} style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : 'transparent', borderWidth: on ? 0 : 1, borderColor: c.lineStrong }}>
                {on ? <Ionicons name="star" size={13} color={c.onAccent} /> : null}
              </Animated.View>
              <T v="label" style={{ fontSize: 9.5 }}>{letters[(today - (6 - i) + 7 * 2) % 7]}</T>
            </View>
          ))}
        </Row>
      ) : (
        <T v="small" style={{ marginTop: 4 }}>When you spot a satellite, a planet or the Moon, tap “I saw it” and it lands here. Keep a run of nights going.</T>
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
          <T v="small">One short note before sunset: how dark it gets, where the Moon is, what’s worth stepping out for. Nothing else.</T>
        </View>
      </Row>
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button title="Yes, tell me" kind="accent" small onPress={() => { setSettings({ digest: true }); celebrate(); }} style={{ flex: 1 }} />
        <Button title="Not now" kind="ghost" small onPress={() => { tap(); setSettings({ digestDismissed: true }); }} />
      </Row>
    </Card>
  );
}
