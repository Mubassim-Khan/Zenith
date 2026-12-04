import { useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Image, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { openAR, openPass } from '@/components/kit';
import { PlaneGlyph } from '@/components/PlaneGlyph';
import { SkyChart } from '@/components/SkyChart';
import { BackBar, Button, Empty, Item, Row, Screen, Section, Skeleton, StatGrid, T, Tag, tap, type IconName } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { useTracker, type Obj } from '@/hooks/tracker';
import { useFlight } from '@/hooks/useFlight';
import { useTrail } from '@/hooks/useTrail';
import { flightProgress, type FlightInfo } from '@/lib/adsb';
import { describeEvent, etaText, verdict } from '@/lib/describe';
import { flightLevel, fmtClock, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { periodMinutes, type SatDef } from '@/lib/orbit';
import { classify, typeMeta, useSatcat } from '@/lib/satinfo';
import { remindersSupported } from '@/lib/reminders';
import { getSettings, setSettings, useSettings } from '@/store/settings';
import { F, kindColor, space, useTheme } from '@/theme';

export default function ObjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTracker();
  const s = useSettings();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const o = t.objects.find((x) => x.id === id);
  const ev = t.events.find((e) => e.id === id);
  const trail = useTrail(o, 900);
  const raw = id?.startsWith('air-') ? t.rawPlanes.get(id.slice(4)) : undefined;
  const def = id?.startsWith('sat-') ? t.satDefs.get(Number(id.slice(4))) : undefined;
  const info = useFlight(id?.startsWith('air-') ? id.slice(4) : undefined, raw?.flight);

  const type = def ? typeMeta(classify(def.name, def.group)) : null;
  const watched = def ? s.watch.includes(def.norad) : false;
  const toggleWatch = () => {
    if (!def) return;
    tap();
    const cur = getSettings().watch;
    setSettings({ watch: cur.includes(def.norad) ? cur.filter((x) => x !== def.norad) : [...cur, def.norad] });
  };

  if (!o) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <BackBar />
        <Screen padTop={false}>
          {type ? <Row gap={8}><Tag label={type.label} icon={type.icon as IconName} color={c.sat} /><Tag label="Below your horizon" color={c.text3} /></Row> : null}
          <T v="title">{ev?.name ?? 'Out of range'}</T>
          <T v="body">{ev ? `${describeEvent(ev)} Clearly visible ${etaText(ev, t.now)}.` : 'This object is below your horizon or no longer in range.'}</T>
          {ev ? <Button title="Guide me to where it appears" icon="camera" onPress={() => openAR(id)} /> : <Empty icon="planet-outline" title="Nothing to show" body="Try again when it is above your horizon." />}
          {def && type ? (
            <>
              <Button title={watched ? 'Watching: alerts on for every pass' : 'Alert me before every pass'} icon={watched ? 'notifications' : 'notifications-outline'} kind={watched ? 'accent' : 'secondary'} onPress={toggleWatch} />
              <SatFacts def={def} purpose={type.purpose} watched={watched} />
            </>
          ) : null}
        </Screen>
      </View>
    );
  }

  const v = verdict(o, t.darkness, s.minElev);
  const tone = v.tone === 'good' ? c.good : v.tone === 'warn' ? c.warn : c.text3;
  const nextPass = def ? t.passes.find((p) => p.norad === def.norad && p.setT > t.now) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar right={def ? (
        <Pressable onPress={toggleWatch} hitSlop={10} accessibilityRole="switch" accessibilityState={{ checked: watched }} accessibilityLabel={watched ? 'Stop pass alerts for this satellite' : 'Alert me before every pass'}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: watched ? c.accent : c.lineStrong, backgroundColor: watched ? c.accentSoft : 'transparent' }}>
          <Ionicons name={watched ? 'notifications' : 'notifications-outline'} size={15} color={watched ? c.accent : c.text2} />
          <T v="small" color={watched ? c.accent : c.text2}>{watched ? 'Watching' : 'Alert me'}</T>
        </Pressable>
      ) : undefined} />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Tag label={o.kind === 'air' ? 'Aircraft' : type?.label ?? 'Satellite'} icon={type ? type.icon as IconName : undefined} color={kindColor(c, o.kind)} />
            <Tag label={v.label} color={tone} solid={v.tone === 'good'} />
          </Row>
          <T v="display" numberOfLines={1} adjustsFontSizeToFit>{o.name}</T>
          <T v="body">{o.kind === 'air' ? [raw?.desc ?? o.type, raw?.ownOp].filter(Boolean).join(' · ') || o.sub : o.sub}</T>
        </View>

        {o.kind === 'air' ? <FlightCard info={info} o={o} now={t.now} hour12={s.hour12} /> : null}

        <T v="body">{v.why}</T>

        {o.kind === 'air' ? (
          <StatGrid cols={3} items={[
            { label: 'Altitude', value: flightLevel(Math.round(o.altKm / 0.0003048)) },
            { label: 'Vertical', value: o.vrFpm ? `${o.vrFpm > 0 ? '+' : ''}${Math.round(o.vrFpm)}` : '0', unit: 'ft/min' },
            { label: 'Speed', value: `${Math.round(o.speedKmh / 1.852)}`, unit: 'kt' },
            { label: 'Heading', value: o.track != null ? `${Math.round(o.track)}° ${cardinal(o.track)}` : '—' },
            { label: 'Squawk', value: raw?.squawk ?? '—', color: raw?.squawk === '7700' || raw?.squawk === '7600' || raw?.squawk === '7500' ? c.bad : undefined },
            { label: 'Reg', value: o.reg ?? '—' },
            { label: 'From you', value: fmtDist(o.rangeKm, s.units) },
            { label: 'Elevation', value: `${Math.round(o.el)}°` },
            { label: 'Look', value: cardinal(o.az) },
          ]} />
        ) : (
          <StatGrid cols={3} items={[
            { label: 'Altitude', value: fmtDist(o.altKm, s.units) },
            { label: 'Speed', value: fmtSpeedKmh(o.speedKmh, s.units) },
            { label: 'Orbit', value: def ? `${Math.round(periodMinutes(def.rec))}` : '—', unit: 'min' },
            { label: 'Lighting', value: o.sunlit ? 'Sunlit' : 'Shadow', color: o.sunlit ? c.sat : c.text3 },
            { label: 'Elevation', value: `${Math.round(o.el)}°` },
            { label: 'Look', value: cardinal(o.az) },
          ]} />
        )}

        <View style={{ alignItems: 'center' }}>
          <SkyChart size={Math.min(width - space.lg * 2, 380)} objects={[o]} selectedId={o.id} trail={trail.sky} minEl={s.minElev} />
          <T v="small" style={{ marginTop: 6 }}>Its path across your sky over the next {o.kind === 'air' ? 'few' : 'fifteen'} minutes</T>
        </View>

        {def && type ? <SatFacts def={def} purpose={type.purpose} watched={watched} /> : null}

        {nextPass ? (
          <Section label="Next pass">
            <Item title={`${fmtClock(nextPass.riseT, s.hour12)} · peak ${Math.round(nextPass.peakEl)}°`} sub={`${cardinal(nextPass.riseAz)} → ${cardinal(nextPass.setAz)} · ${nextPass.visibility}`} onPress={() => openPass(nextPass.id)} />
          </Section>
        ) : null}

        <Button title="Find it with the camera" icon="camera" onPress={() => openAR(o.id)} />
      </Screen>
    </View>
  );
}

const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')} m` : `${m} min`;
};

/** Flightradar-style card: airline, route, progress bar, estimated departure / arrival, airframe and photo. */
function FlightCard({ info, o, now, hour12 }: { info: FlightInfo | null | undefined; o: Obj; now: number; hour12: boolean }) {
  const { c } = useTheme();
  if (info === undefined) {
    return (
      <View style={{ gap: space.md }}>
        <Row gap={8}><Skeleton width={110} height={20} /><Skeleton width={70} height={20} /></Row>
        <Row style={{ justifyContent: 'space-between' }}><Skeleton width={90} height={40} r={8} /><Skeleton width={90} height={40} r={8} /></Row>
        <Skeleton height={3} />
        <Skeleton width="60%" height={11} />
      </View>
    );
  }
  if (!info) return <T v="small">No airline or route found for this callsign (private, charter or military flights are often missing).</T>;
  const prog = flightProgress(info, o.lat, o.lon, o.speedKmh / 1.852, now);
  const o1 = info.origin, d1 = info.destination;
  const code = (a?: { iata?: string; icao?: string }) => a?.iata || a?.icao || '—';
  const place = (a?: { city?: string; name: string }) => [a?.city, a?.name].filter(Boolean).filter((x, i, arr) => arr.indexOf(x) === i).join(' · ');
  return (
    <View style={{ gap: space.md }}>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {info.airline ? <Tag label={info.airline} color={c.accent} /> : null}
        {info.flightNo ? <Tag label={info.flightNo} /> : null}
      </Row>
      {o1 && d1 ? (
        <>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: F.serif, fontSize: 40, color: c.text, letterSpacing: 1 }}>{code(o1)}</Text>
              <T v="small" numberOfLines={2}>{place(o1)}</T>
            </View>
            <View style={{ flex: 1, alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: F.serif, fontSize: 40, color: c.text, letterSpacing: 1 }}>{code(d1)}</Text>
              <T v="small" numberOfLines={2} style={{ textAlign: 'right' }}>{place(d1)}</T>
            </View>
          </Row>
          {prog ? (
            <>
              <View style={{ height: 22, justifyContent: 'center' }}>
                <View style={{ height: 3, borderRadius: 2, backgroundColor: c.line }} />
                <View style={{ position: 'absolute', left: 0, width: `${prog.fraction * 100}%`, height: 3, borderRadius: 2, backgroundColor: c.accent }} />
                <View style={{ position: 'absolute', left: `${prog.fraction * 100}%`, marginLeft: -11, width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>
                  <PlaneGlyph size={22} color={c.accent} heading={90} />
                </View>
              </View>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <T v="label">DEPARTED (EST.)</T>
                  <T v="body">{prog.departedT ? `${fmtClock(prog.departedT, hour12)} · ${dur(now - prog.departedT)} ago` : '—'}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T v="label">ARRIVES (EST.)</T>
                  <T v="body">{prog.etaT ? `${fmtClock(prog.etaT, hour12)} · in ${dur(prog.etaT - now)}` : '—'}</T>
                </View>
              </Row>
              <T v="small">{Math.round(prog.flownKm).toLocaleString()} km flown · {Math.round(prog.remainingKm).toLocaleString()} km to go. Times are estimates from distance and current speed (device time zone); scheduled times are not available from free data sources.</T>
            </>
          ) : null}
        </>
      ) : <T v="small">Route not known for this callsign.</T>}
      {info.photo ? <Image source={{ uri: info.photo }} style={{ width: '100%', height: 170, borderRadius: 14, backgroundColor: c.surface2 }} resizeMode="cover" accessibilityLabel="Photo of this aircraft" /> : null}
      <T v="small">{[info.manufacturer && info.model ? `${info.manufacturer} ${info.model}` : info.model, info.owner ? `operated by ${info.owner}` : null].filter(Boolean).join(' · ')}</T>
    </View>
  );
}

const fmtLaunch = (d: string) => {
  if (!d) return '—';
  const t = new Date(`${d}T00:00:00Z`);
  if (!Number.isFinite(t.getTime())) return d;
  const years = (Date.now() - t.getTime()) / (365.25 * 864e5);
  return `${t.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })} · ${years < 1 ? `${Math.max(1, Math.round(years * 12))} months` : `${years.toFixed(years < 10 ? 1 : 0)} years`} ago`;
};

/** What the satellite is for, who owns it, where and when it was launched (CelesTrak SATCAT, cached). */
function SatFacts({ def, purpose, watched }: { def: SatDef; purpose: string; watched: boolean }) {
  const { c } = useTheme();
  const s = useSettings();
  const cat = useSatcat(def.norad);
  const size = cat?.rcsM2 == null ? null : cat.rcsM2 > 1 ? 'Large (over 1 m² radar size)' : cat.rcsM2 > 0.1 ? 'Medium' : 'Small';
  return (
    <Section label="About this satellite">
      <View style={{ padding: 16, gap: 12 }}>
        <T v="body">{purpose}</T>
        {cat === undefined ? (
          <View style={{ gap: 10 }}>
            {[0, 1, 2].map((i) => <Row key={i} style={{ justifyContent: 'space-between' }}><Skeleton width="30%" height={11} /><Skeleton width="45%" height={13} /></Row>)}
          </View>
        ) : cat ? (
          <View style={{ gap: 9 }}>
            <Fact k="Owner / country" v={cat.owner} />
            <Fact k="Launched" v={fmtLaunch(cat.launchDate)} />
            <Fact k="Launch site" v={cat.launchSite} />
            <Fact k="Object" v={cat.objectType} />
            <Fact k="Status" v={cat.status} />
            <Fact k="Int’l designator" v={`${cat.objectId} · NORAD ${def.norad}`} mono />
            {cat.perigeeKm != null && cat.apogeeKm != null ? <Fact k="Orbit height" v={`${fmtDist(cat.perigeeKm, s.units)} – ${fmtDist(cat.apogeeKm, s.units)}${cat.inclination != null ? ` · ${cat.inclination.toFixed(1)}° tilt` : ''}`} /> : null}
            {size ? <Fact k="Size" v={size} /> : null}
          </View>
        ) : <T v="small">Owner and launch details could not be loaded (offline?). NORAD {def.norad}.</T>}
        {watched ? <T v="small" color={c.accent}>{remindersSupported ? `You will be notified ${s.reminderMinutes} min before each of its passes.` : 'Watched: alerts are scheduled in the Android / iOS app.'}</T> : null}
      </View>
    </Section>
  );
}

function Fact({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={12}>
      <T v="small">{k}</T>
      <T v={mono ? 'mono' : 'body'} style={{ flex: 1, textAlign: 'right' }}>{v}</T>
    </Row>
  );
}
