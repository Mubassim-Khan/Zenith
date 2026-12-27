import React, { useState } from 'react';
import { View } from 'react-native';
import { useNow } from '@/hooks/clock';
import { space, useTheme } from '@/theme';
import { Button, Card, Row, T } from './ui';

const FULL_MS = 15 * 60e3;
// kept outside the component: leaving the screen and coming back must not lose the minutes already spent in the dark
let since: number | null = null;

/** How far your eyes have adapted to the dark since you stepped out, and a reset for when a car goes by. */
export function NightVision() {
  const now = useNow(5000);
  const { c } = useTheme();
  const [, redraw] = useState(0);
  const start = (at: number | null) => { since = at; redraw((n) => n + 1); };
  // a timer left over from an earlier night means nothing
  const on = since != null && now - since < 6 * 3600e3;
  const k = on ? Math.max(0, Math.min(1, (Math.max(now, since!) - since!) / FULL_MS)) : 0;
  const left = Math.ceil((FULL_MS * (1 - k)) / 60e3);
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="heading">Night vision</T>
        <T v="mono">{!on ? '15 min' : k >= 1 ? 'Ready' : `${left} min left`}</T>
      </Row>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(k * 100) }} style={{ height: 6, borderRadius: 3, backgroundColor: c.surface2, marginVertical: space.md, overflow: 'hidden' }}>
        <View style={{ width: `${k * 100}%`, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
      </View>
      <T v="small">{!on ? 'Start it once you are outside and away from lights.' : k >= 1 ? 'Your eyes are adapted. One look at a white light and it starts over.' : 'Faint stars appear as your eyes adjust. Avoid headlights and other screens.'}</T>
      <Button big title={on ? 'I saw a bright light' : 'I’m in the dark now'} icon={on ? 'refresh' : 'eye-outline'} kind="secondary" onPress={() => start(Date.now())} style={{ marginTop: space.md }} />
    </Card>
  );
}
