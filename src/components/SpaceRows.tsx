import { router } from 'expo-router';
import React from 'react';
import { useNow } from '@/hooks/clock';
import { fmtClock, fmtDay, fmtDist } from '@/lib/format';
import { cardinal, type Observer } from '@/lib/geo';
import { inSight, type Launch } from '@/lib/launches';
import type { Transit } from '@/lib/transit';
import { useLaunches, useSpace } from '@/store/space';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme';
import { Countdown, Glyph, openLaunch, openTransit } from './kit';
import { Item, Section } from './ui';

/** "Tomorrow, 07:24 pm", or as much of it as is known */
export function launchWhen(l: Launch, hour12: boolean) {
  if (l.status === 'hold') return 'On hold';
  if (l.known === 'day') return `${fmtDay(l.t)}, no time yet`;
  if (l.known === 'month') {
    // a whole month is given as its last day
    const d = new Date(l.t);
    return `Around ${d.toLocaleDateString([], { month: 'long', year: 'numeric' })}, no date yet`;
  }
  return `${fmtDay(l.t)}, ${l.known === 'hour' ? 'around ' : ''}${fmtClock(l.t, hour12)}`;
}

export function LaunchRow({ l, o }: { l: Launch; o: Observer | null }) {
  const s = useSettings();
  const { c } = useTheme();
  const seen = !!o && inSight(l, o);
  return (
    <Item icon="rocket-outline" iconColor={seen ? c.accent : c.text3} title={l.rocket + (l.mission ? ` · ${l.mission}` : '')}
      sub={`${launchWhen(l, s.hour12)} · ${l.place}${seen ? '\nYou might see this one' : ''}`}
      trailing={l.known === 'minute' && l.t - Date.now() < 48 * 3600e3 ? <Countdown startT={l.t} endT={l.t + 600e3} /> : undefined} onPress={() => openLaunch(l.id)} chevron={false} />
  );
}

export function TransitRow({ x }: { x: Transit }) {
  const s = useSettings();
  const { c } = useTheme();
  return <Item leading={<Glyph kind="moon" color={x.home ? c.accent : undefined} />} title="ISS across the Moon"
    sub={`${fmtDay(x.t)}, ${fmtClock(x.t, s.hour12)} · ${x.home ? 'from where you are' : `${fmtDist(x.km, s.units)} to the ${cardinal(x.dir)}`}`} onPress={() => openTransit(x.id)} />;
}

/** The top of the events list: the next launches (those in view first) and the next Moon crossings. */
export function SpaceSection({ observer }: { observer: Observer | null }) {
  const now = useNow(60_000);
  const { list } = useLaunches(observer);
  const { transits } = useSpace();
  const next = list.filter((l) => l.t > now - 600e3);
  const seen = observer ? next.filter((l) => inSight(l, observer)).slice(0, 3) : [];
  const show = [...seen, ...next.filter((l) => !seen.includes(l)).slice(0, Math.max(0, 2 - seen.length))].sort((a, b) => a.t - b.t);
  const cross = transits.list.filter((x) => x.t > now).slice(0, 3);
  return (
    <>
      {show.length ? <Section label="Rocket launches" action="All" onAction={() => router.push('/launches')}>{show.map((l) => <LaunchRow key={l.id} l={l} o={observer} />)}</Section> : null}
      <Section label="ISS across the Moon">
        {cross.length ? cross.map((x) => <TransitRow key={x.id} x={x} />)
          : <Item leading={<Glyph kind="moon" />} title="None near you this week" sub="It happens somewhere close by every few weeks. New orbits are checked every day." />}
      </Section>
    </>
  );
}
