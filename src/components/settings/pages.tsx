/**
 * The settings, one page per category (Settings → Appearance, Location, …). Each page is a plain component; the hub in
 * src/app/settings/index.tsx lists them and src/app/settings/[section].tsx shows one.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, Share } from 'react-native';
import { openObject } from '@/components/kit';
import { useThemeChange } from '@/components/ThemeTransition';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { Button, Chip, Item, Meter, Row, Section, Segmented, Skeleton, SkeletonItem, T, Toggle, tap, type IconName } from '@/components/ui';
import { ageText } from '@/lib/earth';
import { DimChips } from '@/components/Dimmer';
import { API } from '@/lib/api';
import { clearReports, savedReports } from '@/lib/report';
import { useNow } from '@/hooks/clock';
import { useTracker } from '@/hooks/tracker';
import { DRIVE_KM } from '@/lib/happenings';
import { OVERHEAD_EL } from '@/lib/alerts';
import { remindersSupported } from '@/lib/reminders';
import { classify, SAT_TYPES, typeMeta } from '@/lib/satinfo';
import { GROUPS, type GroupId } from '@/lib/tle';
import { checkForUpdate, CURRENT_BUILD, CURRENT_VERSION, type UpdateInfo } from '@/lib/updater';
import { DEFAULTS, getSettings, setSettings, useSettings, type Settings } from '@/store/settings';
import { alpha, F, PALETTES, radius, space, useTheme, type Palette } from '@/theme';

export type SectionId = 'appearance' | 'location' | 'satellites' | 'map' | 'aircraft' | 'notifications' | 'camera' | 'units' | 'data';

type Meta = { id: SectionId; title: string; blurb: string; icon: IconName; tint?: (c: Palette) => string };
export const SECTIONS: { label: string; items: Meta[] }[] = [
  { label: 'Look and feel', items: [
    { id: 'appearance', title: 'Appearance', blurb: 'Colours for day, night and dark-adapted observing.', icon: 'color-palette-outline' },
    { id: 'units', title: 'Units & time', blurb: 'Distances and the clock format.', icon: 'speedometer-outline', tint: (c) => c.text2 },
  ] },
  { label: 'What to track', items: [
    { id: 'satellites', title: 'Satellites', blurb: 'Which satellite families to load and when they count as “in range”.', icon: 'planet-outline', tint: (c) => c.sat },
    { id: 'map', title: 'Map', blurb: 'What the Map tab draws.', icon: 'map-outline', tint: (c) => c.sat },
    { id: 'aircraft', title: 'Aircraft', blurb: 'Live planes from ADS-B receivers near you.', icon: 'airplane-outline', tint: (c) => c.plane },
    { id: 'notifications', title: 'Notifications', blurb: 'Alerts before satellites pass over you.', icon: 'notifications-outline', tint: (c) => c.good },
  ] },
  { label: 'Where and how', items: [
    { id: 'location', title: 'Location', blurb: 'GPS, or a place you type in.', icon: 'location-outline', tint: (c) => c.warn },
    { id: 'camera', title: 'Camera & motion', blurb: 'Pointing your phone at the sky.', icon: 'scan-outline', tint: (c) => c.text2 },
    { id: 'data', title: 'Data & updates', blurb: 'Orbit data, app updates and resets.', icon: 'cloud-download-outline', tint: (c) => c.text2 },
  ] },
];

/** Padded stack inside a section. Module level on purpose: a component declared inside a page would remount every second. */
function Box({ children }: { children: React.ReactNode }) {
  return <View style={{ padding: space.lg, gap: space.md }}>{children}</View>;
}

// ---------------------------------------------------------------- appearance
const THEMES: { value: Settings['theme']; label: string; note: string }[] = [
  { value: 'system', label: 'Auto', note: 'Follows the phone' },
  { value: 'night', label: 'Night', note: 'Warm graphite' },
  { value: 'day', label: 'Day', note: 'Paper white' },
  { value: 'red', label: 'Red', note: 'Night vision' },
];

function Swatch({ p, half }: { p: Palette; half?: Palette }) {
  return (
    <View style={{ height: 64, borderRadius: 10, overflow: 'hidden', flexDirection: 'row' }}>
      {[p, half].filter(Boolean).map((q, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: q!.bg, padding: 8, gap: 5 }}>
          <View style={{ height: 6, width: '70%', borderRadius: 3, backgroundColor: q!.text }} />
          <View style={{ height: 5, width: '45%', borderRadius: 3, backgroundColor: q!.text3 }} />
          <View style={{ flex: 1 }} />
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: q!.accent }} />
        </View>
      ))}
    </View>
  );
}

function Appearance() {
  const s = useSettings();
  const { c } = useTheme();
  const change = useThemeChange();
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {THEMES.map((th) => {
          const on = s.theme === th.value;
          return (
            <Pressable key={th.value} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${th.label} theme`}
              onPress={(e) => { tap(); change(th.value, { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }); }}
              style={({ pressed }) => ({ width: '47%', flexGrow: 1, padding: 8, gap: 8, borderRadius: radius.md, borderWidth: on ? 2 : StyleSheet.hairlineWidth, borderColor: on ? c.accent : c.lineStrong, backgroundColor: c.surface, opacity: pressed ? 0.85 : 1 })}>
              <Swatch p={th.value === 'system' ? PALETTES.day : PALETTES[th.value]} half={th.value === 'system' ? PALETTES.night : undefined} />
              <Row style={{ justifyContent: 'space-between', paddingHorizontal: 4 }}>
                <View>
                  <Text style={{ fontFamily: F.sansSemi, fontSize: 14.5, color: c.text }}>{th.label}</Text>
                  <T v="small">{th.note}</T>
                </View>
                {on ? <Ionicons name="checkmark-circle" size={20} color={c.accent} /> : null}
              </Row>
            </Pressable>
          );
        })}
      </View>
      <Section>
        <Item title="Red after dark" sub="Switch the whole app to red while it is dark outside, and back at dawn"
          trailing={<Toggle label="Red after dark" value={s.redAfterDark} onChange={(v) => setSettings({ redAfterDark: v })} />} />
        <Box>
          <T v="small">Extra dimming on red screens, below your phone’s lowest brightness</T>
          <DimChips />
        </Box>
      </Section>
      <T v="small">Red mode keeps your eyes adapted to the dark while observing. It takes about 20 minutes to regain full night vision after bright light.</T>
    </>
  );
}

// ---------------------------------------------------------------- location
function Location() {
  const s = useSettings();
  const t = useTracker();
  const { c } = useTheme();
  const [lat, setLat] = useState(s.manualLocation ? String(s.manualLocation.lat) : '');
  const [lon, setLon] = useState(s.manualLocation ? String(s.manualLocation.lon) : '');
  const [err, setErr] = useState<string | null>(null);
  const [gps, setGps] = useState(false);
  const input = { flex: 1, minWidth: 0, borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.sm, color: c.text, backgroundColor: c.bg, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, fontFamily: F.mono } as const;
  const save = () => {
    const a = parseFloat(lat), b = parseFloat(lon);
    if (!isFinite(a) || !isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) { setErr('Latitude −90…90, longitude −180…180.'); return; }
    setErr(null); setSettings({ manualLocation: { lat: a, lon: b } });
  };
  const locating = gps && t.locStatus === 'loading';
  return (
    <Section>
      <Box>
        <T v="heading">{s.manualLocation ? 'Manual' : t.locStatus === 'denied' ? 'GPS (permission denied)' : 'GPS'} · <T v="mono">{t.observer ? `${t.observer.lat.toFixed(3)}, ${t.observer.lon.toFixed(3)}` : '—'}</T></T>
        <Row gap={space.sm}>
          <TextInput value={lat} onChangeText={setLat} placeholder="Latitude" placeholderTextColor={c.text3} keyboardType="numbers-and-punctuation" style={input} />
          <TextInput value={lon} onChangeText={setLon} placeholder="Longitude" placeholderTextColor={c.text3} keyboardType="numbers-and-punctuation" style={input} />
        </Row>
        {err ? <T v="small" color={c.bad}>{err}</T> : null}
        <Row gap={space.sm}>
          <Button title="Use these" small kind="secondary" onPress={save} style={{ flex: 1 }} />
          <Button title={locating ? 'Locating…' : 'Use GPS'} small kind="secondary" icon="locate" loading={locating}
            onPress={() => { setGps(true); setSettings({ manualLocation: null }); setLat(''); setLon(''); t.refresh(); }} style={{ flex: 1 }} />
        </Row>
      </Box>
    </Section>
  );
}

// ---------------------------------------------------------------- satellites
function Satellites() {
  const s = useSettings();
  const t = useTracker();
  // read the store at tap time (not this render's copy), so quick taps on several groups all count
  const toggleGroup = (g: GroupId) => {
    const cur = getSettings().groups;
    const has = cur.includes(g);
    if (has && cur.length === 1) return;
    setSettings({ groups: has ? cur.filter((x) => x !== g) : [...cur, g] });
  };
  const loading = t.satStatus === 'loading';
  return (
    <>
      <Section label="Load these families">
        {GROUPS.map((g) => (
          <Item key={g.id} title={g.label} sub={g.blurb} loading={loading && s.groups.includes(g.id)}
            trailing={<Toggle label={g.label} value={s.groups.includes(g.id)} onChange={() => toggleGroup(g.id)} />} />
        ))}
      </Section>
      <Section label="In range">
        <Box>
          <T v="small">Count a satellite as “in range” once it is this high above your horizon</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>{[5, 10, 15, 20, 30].map((v) => <Chip key={v} label={`${v}°`} active={s.minElev === v} onPress={() => setSettings({ minElev: v })} />)}</Row>
        </Box>
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- map
function MapPage() {
  const s = useSettings();
  const t = useTracker();
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of t.satDefs.values()) { const k = classify(d.name, d.group); m.set(k, (m.get(k) ?? 0) + 1); }
    return m;
  }, [t.satDefs]);
  const types = SAT_TYPES.filter((x) => counts.get(x.id));
  const toggle = (id: string) => {
    const cur = getSettings().mapSatTypes;
    setSettings({ mapSatTypes: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  return (
    <>
      <Section label="What the map shows">
        <Box>
          <Segmented value={s.mapScope} onChange={(v) => setSettings({ mapScope: v })} options={[
            { value: 'world', label: 'World', icon: 'globe-outline' }, { value: 'nearby', label: 'Near me', icon: 'navigate-outline' }, { value: 'street', label: 'Street 3D', icon: 'business-outline' },
          ]} />
          <T v="small">{s.mapScope === 'world'
            ? 'Every satellite, and every aircraft in the air (about 10,000), wherever they are. Aircraft near you keep full details; the rest come from OpenSky, refreshed every 90 seconds while the map is open. OpenSky allows about 100 worldwide refreshes a day per connection; after that, the map shows only aircraft near you until the next day.'
            : s.mapScope === 'street' ? 'The streets around you with their buildings standing up, tilted so you can see what blocks your sky. Turn and tilt it with two fingers.'
            : 'Only satellites above your horizon and aircraft within your aircraft range.'}</T>
        </Box>
      </Section>
      <Section label="Satellite types" action={s.mapSatTypes.length ? 'Show all' : undefined} onAction={() => setSettings({ mapSatTypes: [] })}>
        <Box>
          <T v="small">{s.mapSatTypes.length ? 'Only the ticked types are drawn.' : 'Every type is drawn. Tick some to show only those.'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {types.map((x) => (
              <Chip key={x.id} icon={x.icon as IconName} label={`${x.label} · ${counts.get(x.id)}`} active={s.mapSatTypes.includes(x.id)} onPress={() => toggle(x.id)} />
            ))}
          </View>
          {!types.length ? <Row gap={8}>{[70, 96, 84].map((w) => <Skeleton key={w} width={w} height={30} r={999} />)}</Row> : null}
        </Box>
      </Section>
      <Section label="Map style">
        <Box>
          <Segmented value={s.mapStyle} onChange={(v) => setSettings({ mapStyle: v })} options={[
            { value: 'minimal', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'satellite', label: 'Satellite' },
          ]} />
        </Box>
      </Section>
    </>
  );
}

// ---------------------------------------------------------------- aircraft
function Aircraft() {
  const s = useSettings();
  const t = useTracker();
  return (
    <Section>
      <Item title="Live aircraft" sub={s.planesOn && t.planeSource ? `ADS-B from ${t.planeSource}` : 'ADS-B from adsb.fi, adsb.lol and OpenSky, merged'}
        trailing={<Toggle label="Live aircraft" value={s.planesOn} onChange={(v) => setSettings({ planesOn: v })} />} />
      {s.planesOn ? (
        <Box>
          <T v="small">Search radius around you</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>{[50, 100, 150, 250].map((v) => <Chip key={v} label={`${v} nm`} active={s.planeRadiusNm === v} onPress={() => setSettings({ planeRadiusNm: v })} />)}</Row>
        </Box>
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------- notifications
function Notifications() {
  const s = useSettings();
  const t = useTracker();
  const now = useNow(15_000);
  const { c } = useTheme();
  const [q, setQ] = useState('');
  const toggleWatch = (n: number) => {
    const cur = getSettings().watch;
    setSettings({ watch: cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n] });
  };
  const minute = Math.floor(now / 60000);
  const nextOf = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of t.passes) if (p.riseT > minute * 60000 && !m.has(p.norad)) m.set(p.norad, p.riseT);
    return m;
  }, [t.passes, minute]);
  const list = useMemo(() => {
    const all = [...t.satDefs.values()];
    const needle = q.trim().toUpperCase();
    const hits = needle ? all.filter((d) => d.name.toUpperCase().includes(needle) || String(d.norad) === needle) : all;
    // watched first, then the ones passing soonest
    return hits.sort((a, b) => Number(s.watch.includes(b.norad)) - Number(s.watch.includes(a.norad))
      || (nextOf.get(a.norad) ?? Infinity) - (nextOf.get(b.norad) ?? Infinity)).slice(0, 40);
  }, [t.satDefs, q, s.watch, nextOf]);
  const input = { borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.sm, color: c.text, backgroundColor: c.bg, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: F.sans } as const;
  const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: s.hour12 });
  const missing = s.watch.filter((n) => !t.satDefs.has(n));

  return (
    <>
      {!remindersSupported ? <T v="small" color={c.warn}>Notifications need the Android or iOS app; on the web these choices are saved but nothing is scheduled.</T> : null}
      <Section label="Automatic alerts">
        <Item title="Evening sky briefing" sub="A note a little before sunset with the best thing to see tonight, when, and which way to look"
          trailing={<Toggle label="Evening sky briefing" value={s.digest} onChange={(v) => setSettings({ digest: v, digestDismissed: true })} />} />
        {s.digest ? (
          <Box>
            <Segmented value={s.digestStyle} onChange={(v) => setSettings({ digestStyle: v })} options={[{ value: 'one', label: 'Just the highlight' }, { value: 'full', label: 'Full list' }]} />
          </Box>
        ) : null}
        <Item title="Passing overhead" sub={`Any loaded satellite that climbs above ${OVERHEAD_EL}°, nearly straight up`}
          trailing={<Toggle label="Passing overhead" value={s.alerts.overhead} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, overhead: v } })} />} />
        <Item title="Visible passes" sub="Any pass you can see with your eyes (sunlit satellite, dark sky)"
          trailing={<Toggle label="Visible passes" value={s.alerts.visible} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, visible: v } })} />} />
        <Item title="Skip clouded-out passes" sub="No visible-pass alert when cloud, fog or storms are forecast. Watched satellites still alert, with a note."
          trailing={<Toggle label="Skip clouded-out passes" value={s.alerts.skipCloudy} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, skipCloudy: v } })} />} />
        <Item title="Rocket launches" sub="20 minutes before a launch you might see from here. Most places are too far from a launch site to get any."
          trailing={<Toggle label="Rocket launches" value={s.alerts.launches} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, launches: v } })} />} />
        <Item title="ISS across the Moon" sub={`Rare. When it crosses the Moon seen from home, or within ${DRIVE_KM} km`}
          trailing={<Toggle label="ISS across the Moon" value={s.alerts.transits} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, transits: v } })} />} />
        <Box>
          <T v="small">Notify me this long before a pass starts</T>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>{[2, 5, 10, 15, 30].map((v) => <Chip key={v} label={`${v} min`} active={s.reminderMinutes === v} onPress={() => setSettings({ reminderMinutes: v })} />)}</Row>
        </Box>
      </Section>
      <Section label={`Satellites to watch${s.watch.length ? ` · ${s.watch.length}` : ''}`}>
        <Box>
          <T v="small">Turn one on to be told before every pass of it over you, day or night. You can also tap the bell on any satellite’s page.</T>
          <TextInput value={q} onChangeText={setQ} placeholder="Search by name or NORAD number" placeholderTextColor={c.text3} style={input} autoCorrect={false} autoCapitalize="characters" />
        </Box>
        {list.map((d) => {
          const type = typeMeta(classify(d.name, d.group));
          const next = nextOf.get(d.norad);
          return (
            <Item key={d.norad} icon={type.icon as IconName} iconColor={c.sat} title={d.name}
              sub={`${type.one}${next ? ` · next pass ${hhmm(next)}` : ' · no pass in the next 24 h'}`}
              onPress={() => openObject(`sat-${d.norad}`)} chevron={false}
              trailing={<Toggle label={`Watch ${d.name}`} value={s.watch.includes(d.norad)} onChange={() => toggleWatch(d.norad)} />} />
          );
        })}
        {!t.satDefs.size ? <>{[0, 1, 2, 3].map((i) => <SkeletonItem key={i} />)}</> : null}
        {missing.length ? <Box><T v="small" color={c.warn}>{missing.length} watched satellite{missing.length > 1 ? 's are' : ' is'} in a family that is not loaded (Settings → Satellites), so no alerts are scheduled for {missing.length > 1 ? 'them' : 'it'}.</T></Box> : null}
      </Section>
      {Object.keys(s.reminders).length ? (
        <Section label="Single reminders">
          <Item title={`${Object.keys(s.reminders).length} set by hand`} sub="From a pass or event page. Open it again to cancel." />
        </Section>
      ) : null}
    </>
  );
}

// ---------------------------------------------------------------- camera
function Camera() {
  const s = useSettings();
  return (
    <Section>
      <Box>
        <T v="small">Motion smoothing when pointing your phone at the sky</T>
        <Segmented value={s.gyroSmoothing} onChange={(v) => setSettings({ gyroSmoothing: v })} options={[
          { value: 'responsive', label: 'Quick' }, { value: 'balanced', label: 'Balanced' }, { value: 'steady', label: 'Steady' },
        ]} />
        <T v="small">Field of view. Change it if markers drift as you turn</T>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>{[55, 63, 70, 78].map((v) => <Chip key={v} label={`${v}°`} active={s.fov === v} onPress={() => setSettings({ fov: v })} />)}</Row>
        <T v="small">Compass correction <T v="mono">{s.compassOffset >= 0 ? '+' : ''}{s.compassOffset.toFixed(0)}°</T></T>
        <Row gap={8}>
          <Chip label="−5°" onPress={() => setSettings({ compassOffset: getSettings().compassOffset - 5 })} />
          <Chip label="+5°" onPress={() => setSettings({ compassOffset: getSettings().compassOffset + 5 })} />
          <Chip label="Reset" onPress={() => setSettings({ compassOffset: 0 })} />
        </Row>
      </Box>
    </Section>
  );
}

// ---------------------------------------------------------------- units
function Units() {
  const s = useSettings();
  return (
    <Section>
      <Box>
        <T v="small">Distances and speeds</T>
        <Segmented value={s.units} onChange={(v) => setSettings({ units: v })} options={[{ value: 'metric', label: 'Kilometres' }, { value: 'imperial', label: 'Miles' }]} />
        <T v="small">Clock</T>
        <Segmented value={s.hour12 ? '12' : '24'} onChange={(v) => setSettings({ hour12: v === '12' })} options={[{ value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }]} />
      </Box>
    </Section>
  );
}

// ---------------------------------------------------------------- data
const shareReports = async () => {
  const list = await savedReports();
  Share.share({ message: list.length ? JSON.stringify(list, null, 1) : 'No reports yet. Nothing has gone wrong.' }).catch(() => {});
};

function Data() {
  const t = useTracker();
  const s = useSettings();
  const now = useNow(15_000);
  const { c } = useTheme();
  const [checking, setChecking] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const checkNow = async () => {
    setChecking(true); setMsg(null);
    try {
      const r = await checkForUpdate(true);
      if (r.status === 'available') { setMsg(`Version ${r.info.version} is available`); setUpdate(r.info); }
      else if (r.status === 'error') setMsg(r.message);
      else setMsg(CURRENT_BUILD > 0 ? `You are up to date (version ${CURRENT_VERSION})` : 'Development build, so there is no installed version to compare');
    } finally { setChecking(false); }
  };
  const sync = t.satSync;
  const predicting = !sync.busy && t.passProgress < 1 && sync.count > 0;
  const busy = sync.busy || predicting;
  // one bar for the whole refresh: downloading the families is the first half, predicting tonight's passes the second
  const progress = sync.busy ? (sync.total ? sync.done / sync.total : 0) * 0.5 : predicting ? 0.5 + t.passProgress * 0.5 : 1;
  const age = t.epochAgeH < 48 ? `${Math.round(t.epochAgeH)} h` : `${(t.epochAgeH / 24).toFixed(1)} days`;
  const status = sync.busy ? `Downloading orbits · ${sync.done} of ${sync.total} families`
    : predicting ? `Predicting passes over you · ${Math.round(t.passProgress * 100)}%`
    : t.satStatus === 'error' ? t.satError ?? 'Failed'
    : sync.updatedAt ? `${sync.source === 'network' ? 'Downloaded' : 'Saved copy from'} ${ageText(sync.updatedAt, now)} · ${sync.count} satellites · orbit data ${age} old`
    : `Orbit data ${age} old`;
  return (
    <>
      <Section>
        <Item icon="refresh" iconColor={c.sat} title={busy ? 'Refreshing satellite data…' : 'Refresh satellite data'} loading={busy}
          sub={status} onPress={t.refresh} />
        {busy || sync.note ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: 6 }}>
            {busy ? <Meter value={progress} color={c.sat} /> : null}
            {sync.note ? <T v="small" color={c.warn}>{sync.note}</T> : null}
          </View>
        ) : null}
        <Item icon="cloud-offline-outline" iconColor={c.good} title="Ready for no signal"
          sub={`${t.satSync.updatedAt ? `Orbits saved (${age} old). The sky, passes and your sky log work offline. ` : 'Orbits not saved yet. Connect once. '}Aircraft, weather and Earth imagery need a connection.`} />
        <Item icon="cloud-download-outline" title={checking ? 'Checking for updates…' : 'Check for updates'} loading={checking}
          sub={msg ?? (CURRENT_BUILD > 0 ? `You have version ${CURRENT_VERSION}` : 'Development build')} onPress={checkNow} />
        <Item icon="pulse-outline" iconColor={c.text2} title="Crash and speed reports"
          sub={s.reports ? (API ? 'On. Sends what broke and how long the app took to start, never where you are.' : 'On. Kept on this phone until you share them; never includes where you are.') : 'Off. Helps fix what breaks. Never includes where you are.'}
          trailing={<Toggle label="Crash and speed reports" value={s.reports} onChange={(v) => { setSettings({ reports: v }); if (!v) clearReports(); }} />} />
        {s.reports && !API ? <Item icon="share-outline" iconColor={c.text2} title="Share saved reports" onPress={shareReports} /> : null}
        <Item icon="play-circle-outline" iconColor={c.text2} title="Replay the introduction" onPress={() => { setSettings({ onboarded: false }); router.replace('/onboarding'); }} />
        <Item icon="trash-outline" iconColor={c.bad} title={confirmReset ? 'Tap again to reset everything' : 'Reset all settings'} titleColor={c.bad} chevron={false}
          sub={confirmReset ? 'Theme, location, satellites, alerts and camera settings go back to their defaults. Your sky log is kept.' : undefined}
          onPress={() => { if (!confirmReset) { setConfirmReset(true); return; } setSettings({ ...DEFAULTS, onboarded: true }); setConfirmReset(false); }} />
      </Section>
      <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: alpha(c.text3.startsWith('#') ? c.text3 : '#888888', 0.08) }}>
        <T v="small">Satellites from CelesTrak (orbits and SATCAT) · Aircraft from adsb.fi / adsb.lol / OpenSky · Crews and launches from The Space Devs (Launch Library 2) · Planets from astronomy-engine · Stars from Hipparcos via d3-celestial, distances from SIMBAD · Coastlines from Natural Earth</T>
      </View>
      {update ? <UpdatePrompt info={update} onClose={() => setUpdate(null)} /> : null}
    </>
  );
}

export const PAGES: Record<SectionId, () => React.ReactElement> = {
  appearance: Appearance, location: Location, satellites: Satellites, map: MapPage, aircraft: Aircraft,
  notifications: Notifications, camera: Camera, units: Units, data: Data,
};
