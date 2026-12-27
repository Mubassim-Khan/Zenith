import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BodyDot, Countdown, EventItem, Glyph, openAR, openBody, openObject, openPass, UpcomingRow } from '@/components/kit';
import { LiveDot, phaseFor, Reveal, SkyWindow } from '@/components/motion';
import { NightTimeline } from '@/components/NightTimeline';
import { PickCard } from '@/components/PickCard';
import { DuskNudge, SeenButton } from '@/components/SkyLog';
import { monthName } from '@/components/ShareCard';
import { StatusBanner } from '@/components/StatusBanner';
import { Button, Card, Empty, Header, Item, Loading, Row, Screen, Section, SettingsButton, SkeletonCard, StatGrid, T, Tag, tap, type IconName } from '@/components/ui';
import { useAstro } from '@/hooks/astro';
import { useConditions, type Best } from '@/hooks/conditions';
import { useNow } from '@/hooks/clock';
import { useLive } from '@/hooks/live';
import { useTracker } from '@/hooks/tracker';
import { describeEvent, describeNight, describeWindow } from '@/lib/describe';
import { flightLevel, fmtClock, fmtCountdown, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { earned, monthOf, passportPages, progress, shiftMonth } from '@/lib/passport';
import { SAT_TYPES } from '@/lib/satinfo';
import { lightWord } from '@/lib/skylight';
import { streak } from '@/lib/skylog';
import { stormRisk, type Advice } from '@/lib/weather';
import { useLog } from '@/store/log';
import { useLostNights } from '@/store/nights';
import { setSettings, useSettings } from '@/store/settings';
import { kindColor, space, useTheme } from '@/theme';

const ADVICE_ICON: Record<Advice['key'], IconName> = { rain: 'rainy-outline', fog: 'cloud-outline', haze: 'partly-sunny-outline', wind: 'flag-outline', dew: 'water-outline', cold: 'snow-outline' };

/** The sky outside, the one thing to see, whether to go out, the night on a line, and what else is up. Everything else is behind "More". */
export default function Tonight() {
  const t = useTracker();
  const a = useAstro();
  const s = useSettings();
  const { c } = useTheme();
  const k = useConditions();
  const [more, setMore] = useState(false);
  const n = a.night, o = k.outlook, v = o?.verdict;
  // the numbers that count seconds keep their own time (see Countdown); the page itself is happy with four looks a minute
  const now = useNow(15_000);
  const clock = (d: Date | number | null) => (d ? fmtClock(d, s.hour12) : '—');

  const sun = a.bodies.find((b) => b.id === 'sun'), moon = a.bodies.find((b) => b.id === 'moon');
  const hour = new Date(now).getHours();
  const phase = sun ? phaseFor(sun.alt, hour < 12) : null;
  const greeting = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const next = useMemo(() => {
    if (!n) return null;
    const list: [string, Date | null][] = [['Sunset', n.sunset], ['Truly dark', n.astroDusk], ['First light', n.astroDawn], ['Sunrise', n.sunrise]];
    const hit = list.filter(([, d]) => d && d.getTime() > now).sort((x, y) => x[1]!.getTime() - y[1]!.getTime())[0];
    return hit ? `${hit[0]} in ${fmtCountdown((hit[1]!.getTime() - now) / 1000)}` : null;
  }, [n, now]);

  const wxNow = k.weather?.hours.find((h) => now >= h.t && now < h.t + 3600e3) ?? null;
  const stormNow = !!wxNow && stormRisk(wxNow) !== 'none';
  const tone = v ? (v.level === 'go' ? c.good : v.level === 'skip' ? c.bad : c.warn) : c.lineStrong;
  const savedH = k.weather?.stale ? Math.max(1, Math.round((now - k.weather.fetchedAt) / 3600e3)) : 0;

  // something is happening right now (or in a few minutes): it goes first
  const urgent = t.events.find((e) => e.visibleNow && e.endT > now) ?? t.events.find((e) => e.kind === 'sat' && e.visibility === 'visible' && e.startT > now && e.startT - now < 15 * 60e3);
  const blocked = v?.level === 'skip' && urgent?.kind === 'sat';
  const pick = k.plan?.main;
  // named once: what the pick or the live card already shows is not repeated below
  const rows = k.best.filter((b) => b.key !== urgent?.key && b.key !== pick?.key && !(b.kind === 'pass' && b.event.passId === pick?.id));
  const urgentIsPick = !!urgent && !!pick && urgent.passId === pick.id;
  const marks = useMemo(() => t.passes.filter((p) => p.visibility === 'visible' && p.peakEl >= 25).map((p) => ({ t: p.visFrom ?? p.peakT, name: p.name })), [t.passes]);
  const inNight = k.slots.length ? marks.filter((m) => m.t > k.slots[0].t && m.t < k.slots[k.slots.length - 1].t) : [];
  const upcoming = a.calendar.filter((e) => e.date.getTime() > now).slice(0, 4);

  const row = (b: Best) => {
    if (b.kind === 'pass') return <UpcomingRow key={b.key} e={b.event} hour12={s.hour12} />;
    if (b.kind === 'event') return <EventItem key={b.key} e={b.event} hour12={s.hour12} />;
    const w = a.windows[b.id as keyof typeof a.windows]?.find((x) => x.end.getTime() > now);
    if (!w) return null;
    const cover = b.sky?.level === 'hidden' ? ' · likely clouded out' : b.sky?.level === 'storm' ? ' · storm risk' : b.sky?.level === 'patchy' ? ' · patchy cloud' : '';
    return <Item key={b.key} leading={<BodyDot id={b.id} />} title={b.name} sub={describeWindow(w, s.hour12) + cover} onPress={() => openBody(b.id)}
      trailing={<T v="mono" style={{ fontSize: 12 }}>{b.id === 'moon' ? `${Math.round((n?.moonIllum ?? 0) * 100)}%` : `mag ${w.mag.toFixed(1)}`}</T>} />;
  };

  return (
    <Screen>
      <Header
        eyebrow={`${new Date(now).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} · ${t.observer ? `${Math.abs(t.observer.lat).toFixed(1)}°${t.observer.lat >= 0 ? 'N' : 'S'} ${Math.abs(t.observer.lon).toFixed(1)}°${t.observer.lon >= 0 ? 'E' : 'W'}` : 'locating…'}`}
        title="Tonight" right={<SettingsButton />} />

      {!t.observer ? (
        <Card>
          {t.locStatus === 'loading' ? <Loading label="Finding your location…" rows={1} tile={false} /> : (
            <Empty icon="location-outline" title="Where are you?" body="Allow location access, or enter your coordinates, to see your sky."
              action={<Button title="Set location" small onPress={() => router.push({ pathname: '/settings/[section]', params: { section: 'location' } })} style={{ marginTop: space.md }} />} />
          )}
        </Card>
      ) : null}

      <StatusBanner />

      {/* 1. the sky outside */}
      {phase ? (
        <Reveal i={0}>
          <SkyWindow phase={phase} orb={sun && sun.alt > -4 ? sun.alt : moon && moon.alt > 0 ? moon.alt : null} orbKind={sun && sun.alt > -4 ? 'sun' : 'moon'}
            title={greeting} line={[next, k.faintest != null && k.faintest > 0 ? `stars to mag ${k.faintest.toFixed(1)}` : null].filter(Boolean).join(' · ')}
            cloud={wxNow?.cloud ?? null} haze={wxNow?.aod ?? null} storm={stormNow} bortle={k.bortle} faintest={k.faintest} />
        </Reveal>
      ) : null}

      {/* 2. the one thing worth seeing; while it is overhead the live card below takes its place */}
      {!urgentIsPick ? <Reveal i={1}><PickCard /></Reveal> : null}

      {/* 3. is it worth going out? */}
      {v && o ? (
        <Reveal i={1}>
          <Card tone={tone}>
            <Row gap={10} style={{ alignItems: 'flex-start' }}>
              <Ionicons name={o.storm ? 'thunderstorm-outline' : v.level === 'go' ? 'checkmark-circle-outline' : v.level === 'skip' ? 'close-circle-outline' : 'remove-circle-outline'} size={24} color={tone} style={{ marginTop: 4 }} />
              <T v="title" style={{ flex: 1, fontSize: 30, lineHeight: 34 }}>{v.title}</T>
            </Row>
            <T v="body" style={{ marginTop: space.sm }}>{v.reason}</T>
            {o.spell && !o.storm && !/\d/.test(v.title) && o.spell.to - o.spell.from >= 3600e3 && o.spell.to - o.spell.from < (o.to - o.from) * 0.9 ? <T v="heading" style={{ marginTop: space.sm }}>Clearest {clock(o.spell.from)}–{clock(o.spell.to)}</T> : null}
            {o.advice.slice(0, 3).map((x) => (
              <Row key={x.key} gap={10} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
                <Ionicons name={ADVICE_ICON[x.key]} size={16} color={c.text2} style={{ marginTop: 2 }} />
                <T v="small" color={c.text2} style={{ flex: 1 }}>{x.text}</T>
              </Row>
            ))}
            {k.aurora ? (
              <Row gap={10} style={{ marginTop: space.sm, alignItems: 'flex-start' }}>
                <Ionicons name="color-wand-outline" size={16} color={c.good} style={{ marginTop: 2 }} />
                <T v="small" color={c.text2} style={{ flex: 1 }}>Aurora possible {k.aurora.chance === 'overhead' ? 'high in the sky' : `low in the ${k.aurora.toward}`} around {clock(k.aurora.at)} (Kp {k.aurora.kp.toFixed(1)} forecast).</T>
              </Row>
            ) : null}
            {!k.weather ? <T v="small" style={{ marginTop: space.sm }}>No weather forecast yet, so this ignores clouds and storms. Check the sky first.</T> : savedH ? <T v="small" color={c.warn} style={{ marginTop: space.sm }}>Saved forecast, {savedH} h old.</T> : null}
            {v.level !== 'skip' || !o.storm ? <Button title="Start observing" icon="eye-outline" onPress={() => router.push('/observe')} style={{ marginTop: space.lg }} /> : null}
            {s.clearAlert ? (
              <Row gap={8} style={{ marginTop: space.md }}>
                <T v="small" color={c.good} style={{ flex: 1 }}>{o.clearAt ? `Forecast to clear around ${clock(o.clearAt)}. I’ll tell you, and move it if the forecast changes.` : 'No clear spell in the forecast yet. I’ll keep checking.'}</T>
                <Button title="Stop" kind="ghost" small onPress={() => setSettings({ clearAlert: false })} />
              </Row>
            ) : o.cloud != null && o.cloud >= 55 && !(o.clearAt && o.clearAt <= now + 60e3) ? (
              <Button title="Tell me when it should clear" icon="notifications-outline" kind="secondary" small onPress={() => setSettings({ clearAlert: true })} style={{ marginTop: space.sm }} />
            ) : null}
          </Card>
        </Reveal>
      ) : t.observer && !n ? <SkeletonCard lines={3} /> : null}

      {/* 4. the night on a line */}
      {n && k.slots.length ? <Reveal i={2}><NightTimeline slots={k.slots} marks={inNight} now={now} hour12={s.hour12} moonIllum={n.moonIllum} /></Reveal> : null}

      {/* 5. what to look at */}
      {urgent && !blocked ? (
        <Reveal i={3}>
          <Card tone={kindColor(c, urgent.kind)}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="label">{urgent.kind === 'sat' ? urgent.detail ?? 'Satellite' : 'Aircraft'}</T>
              {urgent.visibleNow ? <Row gap={2}><LiveDot color={c.good} size={7} /><Tag label={urgent.kind === 'sat' && (wxNow?.cloud ?? 0) >= 45 ? 'Up now, if the cloud breaks' : 'Visible now'} color={c.good} solid /></Row> : <Countdown startT={urgent.startT} endT={urgent.endT} />}
            </Row>
            <T v="serif" style={{ marginTop: space.sm }}>{urgent.name}</T>
            <T v="body">{describeEvent(urgent)}</T>
            <Row gap={space.sm} style={{ marginTop: space.md }}>
              <Button title="Guide me" icon="camera" onPress={() => openAR(urgent.id)} style={{ flex: 1 }} />
              <Button title="Details" kind="secondary" onPress={() => (urgent.passId ? openPass(urgent.passId) : openObject(urgent.id))} style={{ flex: 0.6 }} />
            </Row>
            {urgent.visibleNow ? <SeenButton id={urgent.passId ?? urgent.id} name={urgent.name} small style={{ marginTop: space.sm }} /> : null}
          </Card>
        </Reveal>
      ) : null}
      {rows.length ? <Reveal i={4}><Section label="Also up tonight">{rows.slice(0, 3).map(row)}</Section></Reveal> : t.observer && !a.ready ? <Loading label="Working out what’s visible…" /> : null}

      <LogRows now={now} />
      <DuskNudge />

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => { tap(); setMore(!more); }} hitSlop={8}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 }}>
        <T v="body">{more ? 'Less' : 'More about tonight'}</T>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={16} color={c.text2} />
      </Pressable>

      {more ? (
        <>
          {n ? (
            <View style={{ gap: space.sm }}>
              <T v="body">{describeNight(n, s.hour12, k.bortle)}</T>
              <StatGrid items={[
                { label: 'Sunset', value: clock(n.sunset) },
                { label: 'Truly dark', value: n.astroDusk ? clock(n.astroDusk) : 'never', color: n.astroDusk ? undefined : c.warn },
                { label: n.moonName, value: `${Math.round(n.moonIllum * 100)}%`, unit: 'lit' },
                { label: 'Light pollution', value: k.bortle ? `Bortle ${k.bortle}` : k.bortleLoading ? '…' : 'unknown', unit: k.bortleSource === 'estimate' ? '±1' : undefined },
              ]} />
              {k.faintest != null && k.faintest >= 0.5 ? <T v="small">Right now the sky here is {lightWord(k.faintest).title.toLowerCase()}: under a clear sky you could see {lightWord(k.faintest).see}. Worked out from light pollution, the Sun, the Moon and haze.</T> : null}
            </View>
          ) : null}
          {k.bortle && k.bortle >= 4 ? <Section><Item icon="car-outline" title="Find somewhere darker" sub="The nearest places with a better sky than here" onPress={() => router.push('/darker')} /></Section> : null}
          {rows.length > 3 ? <Section label="More tonight">{rows.slice(3).map(row)}</Section> : null}
          <Overhead />
          {upcoming.length ? <Section label="On the calendar" action="Almanac" onAction={() => router.push('/(tabs)/almanac')}>{upcoming.map((e) => <EventItem key={e.id} e={e} hour12={s.hour12} />)}</Section> : null}
          <View style={{ gap: 4 }}>
            <T v="label">Sources</T>
            <T v="small">Weather and haze from Open-Meteo (CAMS) · Aurora from NOAA SWPC · Night lights from NASA · Planets and Moon from astronomy-engine · Stars from Hipparcos · Crews and launches from The Space Devs · Satellites from CelesTrak, computed on device ({t.epochAgeH < 48 ? `${Math.round(t.epochAgeH)} h` : `${(t.epochAgeH / 24).toFixed(1)} d`} old) · Aircraft from live ADS-B{t.planeStatus === 'error' ? ' (offline)' : ''}. Storm risk is a forecast, not live lightning detection.</T>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

/** The way in to the passport, and at the start of a month, the look back at the last one. */
function LogRows({ now }: { now: number }) {
  const log = useLog(), lost = useLostNights(), s = useSettings();
  const { observer } = useTracker();
  const { c } = useTheme();
  const lat = observer ? Math.round(observer.lat) : null;
  const p = useMemo(() => progress(passportPages(lat), earned(log)), [lat, log]);
  const n = streak(log, now, lost);
  const last = shiftMonth(monthOf(now), -1);
  const look = new Date(now).getDate() <= 7 && s.recapSeen !== last && log.some((x) => monthOf(x.t) === last);
  return (
    <Section>
      {look ? <Item icon="calendar-outline" iconColor={c.accent} title={`${monthName(last)} in your sky`} sub="Your nights out, your best sighting, what’s next" onPress={() => { setSettings({ recapSeen: last }); router.push({ pathname: '/recap', params: { month: last } }); }} /> : null}
      <Item icon="ribbon-outline" title="Sky passport" sub={log.length ? `${p.got} of ${p.of} collected${n ? ` · ${n} ${n === 1 ? 'night' : 'nights'} in a row` : ''}` : 'Collect planets, stations and constellations'} onPress={() => router.push('/passport')} />
    </Section>
  );
}

/** What is highest in the sky this second. Its own component, so only this list redraws every second, and only while it is open. */
function Overhead() {
  const s = useSettings();
  const { c } = useTheme();
  const { objects } = useLive();
  const overhead = useMemo(() => objects.filter((x) => x.el >= s.minElev).sort((x, y) => y.el - x.el).slice(0, 6), [objects, s.minElev]);
  if (!overhead.length) return null;
  return (
    <Section label="Overhead now" action="Sky" onAction={() => router.push('/(tabs)/sky')}>
      {overhead.map((x) => {
        const meta = x.kind === 'sat' ? SAT_TYPES.find((y) => y.one === x.type) : undefined;
        const sub = x.kind === 'sat'
          ? `${[x.type ?? 'Satellite', `${fmtDist(x.altKm, s.units)} up`, `${fmtSpeedKmh(x.speedKmh, s.units)}`, x.sunlit ? 'sunlit' : 'in shadow', `${cardinal(x.az)}`].join(' · ')}${meta ? `\n${meta.purpose}` : ''}`
          : `${x.sub} · ${flightLevel(Math.round(x.altKm / 0.0003048))} · ${cardinal(x.az)}`;
        return <Item key={x.id} leading={<Glyph kind={x.kind} />} title={x.name} sub={sub} trailing={<T v="mono" color={kindColor(c, x.kind)}>{Math.round(x.el)}°</T>} onPress={() => openObject(x.id)} chevron={false} />;
      })}
    </Section>
  );
}
