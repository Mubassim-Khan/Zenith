import React from 'react';
import { View } from 'react-native';
import { useNow } from '@/hooks/clock';
import { useConditions } from '@/hooks/conditions';
import { useCrew } from '@/lib/crew';
import { alsoLine, compassWord, ISS, nextLine, NO_PICK, pickName, type Pick } from '@/lib/pick';
import { useSettings } from '@/store/settings';
import { space, useTheme } from '@/theme';
import { Countdown, openAR, openBody, openEvent, openLaunch, openPass, openTransit } from './kit';
import { SeenButton } from './SkyLog';
import { Button, Card, Row, T } from './ui';

const open = (p: Pick) => (p.kind === 'pass' ? openPass(p.id) : p.kind === 'body' ? openBody(p.id) : p.kind === 'launch' ? openLaunch(p.id) : p.kind === 'transit' ? openTransit(p.id) : openEvent(p.id));

/** Tonight's one thing: what, when, which way to look. The notification at dusk and the widget say the same. */
export function PickCard() {
  const { plan, nextUp } = useConditions();
  const s = useSettings();
  const { c } = useTheme();
  const now = useNow(15_000);
  const m = plan?.main;
  const crew = useCrew(m?.norad === ISS);
  if (!plan) return null;
  if (!m) {
    const next = nextLine(nextUp, s.hour12, now);
    return (
      <Card>
        <T v="label">Tonight’s one thing</T>
        <T v="serif" style={{ marginTop: space.sm }}>{NO_PICK[plan.reason ?? 'quiet']}</T>
        <T v="body" style={{ marginTop: 4 }}>{next || (plan.reason === 'quiet' ? 'Nothing stands out, so it is a good night for just looking up.' : 'No clear night in the forecast yet.')}</T>
      </Card>
    );
  }
  const aboard = m.norad === ISS ? crew?.stations[ISS]?.length : 0;
  const up = m.t != null && m.t <= now && m.end > now;
  const look = [m.az != null ? `Look ${compassWord(m.az)}` : null, m.kind === 'pass' ? `it climbs to ${m.alt}°` : m.alt != null ? `${m.alt}° up` : null].filter(Boolean).join(', ');
  const also = alsoLine(plan);
  return (
    <Card tone={c.accent} onPress={() => open(m)}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label">Tonight’s one thing</T>
        {m.t != null ? <Countdown startT={m.t} endT={m.kind === 'event' ? undefined : m.end} /> : null}
      </Row>
      <T v="title" style={{ marginTop: space.sm, fontSize: 32, lineHeight: 37 }}>{up ? m.name : pickName(m, s.hour12)}</T>
      {look ? <T v="heading" style={{ marginTop: 4 }}>{look}.</T> : null}
      <T v="body" style={{ marginTop: 4 }}>{m.why}{aboard ? ` ${aboard} people are aboard.` : ''}{m.sky?.level === 'patchy' ? ' Some cloud is forecast, so be patient.' : ''}</T>
      {also ? <T v="small" style={{ marginTop: space.sm }}>{also}</T> : null}
      {up && (m.kind === 'pass' || m.kind === 'body') ? (
        <View style={{ gap: space.sm, marginTop: space.md }}>
          {m.id.startsWith('con-') ? <Button title="Learn to find it" icon="star-outline" onPress={() => open(m)} /> : <Button title="Guide me" icon="camera" onPress={() => openAR(m.kind === 'pass' ? `sat-${m.norad}` : `body-${m.id}`)} />}
          {m.kind === 'pass' ? <SeenButton id={m.id} name={m.name} small /> : null}
        </View>
      ) : null}
    </Card>
  );
}
