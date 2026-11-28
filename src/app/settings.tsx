import { router } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';
import { Logo, Wordmark } from '@/components/Logo';
import { UpdatePrompt } from '@/components/UpdatePrompt';
import { checkForUpdate, CURRENT_BUILD, CURRENT_VERSION, type UpdateInfo } from '@/lib/updater';
import { BackBar, Button, Chip, Item, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { GROUPS, GroupId } from '@/lib/tle';
import { DEFAULTS, setSettings, useSettings } from '@/store/settings';
import { F, radius, space, useTheme } from '@/theme';

export default function Settings() {
  const s = useSettings();
  const t = useTracker();
  const { c } = useTheme();
  const [lat, setLat] = useState(s.manualLocation ? String(s.manualLocation.lat) : '');
  const [lon, setLon] = useState(s.manualLocation ? String(s.manualLocation.lon) : '');
  const [err, setErr] = useState<string | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const checkNow = async () => {
    setUpdateMsg('Checking…');
    const r = await checkForUpdate(true);
    if (r.status === 'available') { setUpdateMsg(`Version ${r.info.version} is available`); setUpdate(r.info); }
    else if (r.status === 'error') setUpdateMsg(r.message);
    else setUpdateMsg(CURRENT_BUILD > 0 ? 'You are up to date' : 'Development build: no installed version to compare');
  };
  const input = { flex: 1, minWidth: 0, borderWidth: StyleSheet.hairlineWidth, borderColor: c.lineStrong, borderRadius: radius.sm, color: c.text, backgroundColor: c.bg, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, fontFamily: F.mono } as const;

  const saveLoc = () => {
    const a = parseFloat(lat), b = parseFloat(lon);
    if (!isFinite(a) || !isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) { setErr('Latitude −90…90, longitude −180…180.'); return; }
    setErr(null); setSettings({ manualLocation: { lat: a, lon: b } });
  };
  const toggleGroup = (g: GroupId) => {
    const has = s.groups.includes(g);
    if (has && s.groups.length === 1) return;
    setSettings({ groups: has ? s.groups.filter((x) => x !== g) : [...s.groups, g] });
  };
  const Box = ({ children }: { children: React.ReactNode }) => <View style={{ padding: space.lg, gap: space.md }}>{children}</View>;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <T v="title">Settings</T>

        <Section label="Appearance">
          <Box>
            <Segmented value={s.theme} onChange={(v) => setSettings({ theme: v })} options={[
              { value: 'system', label: 'Auto' }, { value: 'night', label: 'Night' }, { value: 'day', label: 'Day' }, { value: 'red', label: 'Red' },
            ]} />
            <T v="small">Red mode keeps your eyes adapted to the dark while observing. It takes about 20 minutes to regain full night vision after bright light.</T>
          </Box>
        </Section>

        <Section label="Location">
          <Box>
            <T v="heading">{s.manualLocation ? 'Manual' : 'GPS'} · <T v="mono">{t.observer ? `${t.observer.lat.toFixed(3)}, ${t.observer.lon.toFixed(3)}` : '—'}</T></T>
            <Row gap={space.sm}>
              <TextInput value={lat} onChangeText={setLat} placeholder="Latitude" placeholderTextColor={c.text3} keyboardType="numbers-and-punctuation" style={input} />
              <TextInput value={lon} onChangeText={setLon} placeholder="Longitude" placeholderTextColor={c.text3} keyboardType="numbers-and-punctuation" style={input} />
            </Row>
            {err ? <T v="small" color={c.bad}>{err}</T> : null}
            <Row gap={space.sm}>
              <Button title="Use these" small kind="secondary" onPress={saveLoc} style={{ flex: 1 }} />
              <Button title="Use GPS" small kind="secondary" icon="locate" onPress={() => { setSettings({ manualLocation: null }); setLat(''); setLon(''); t.refresh(); }} style={{ flex: 1 }} />
            </Row>
          </Box>
        </Section>

        <Section label="Satellites">
          <Box>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {GROUPS.map((g) => <Chip key={g.id} label={g.label} active={s.groups.includes(g.id)} onPress={() => toggleGroup(g.id)} />)}
            </View>
            <T v="small">Count a satellite as “in range” above</T>
            <Row gap={8}>{[5, 10, 15, 20, 30].map((v) => <Chip key={v} label={`${v}°`} active={s.minElev === v} onPress={() => setSettings({ minElev: v })} />)}</Row>
          </Box>
        </Section>

        <Section label="Aircraft">
          <Item title="Live aircraft" sub="ADS-B from adsb.fi, adsb.lol as backup" trailing={<Switch value={s.planesOn} onValueChange={(v) => setSettings({ planesOn: v })} trackColor={{ true: c.accent, false: c.lineStrong }} thumbColor="#fff" />} />
          {s.planesOn ? <Box><T v="small">Search radius</T><Row gap={8}>{[50, 100, 150, 250].map((v) => <Chip key={v} label={`${v} nm`} active={s.planeRadiusNm === v} onPress={() => setSettings({ planeRadiusNm: v })} />)}</Row></Box> : null}
        </Section>

        <Section label="Camera guide">
          <Box>
            <T v="small">Field of view: change it if markers drift as you turn</T>
            <Row gap={8}>{[55, 63, 70, 78].map((v) => <Chip key={v} label={`${v}°`} active={s.fov === v} onPress={() => setSettings({ fov: v })} />)}</Row>
            <T v="small">Compass correction: <T v="mono">{s.compassOffset >= 0 ? '+' : ''}{s.compassOffset.toFixed(0)}°</T></T>
            <Row gap={8}>
              <Chip label="−5°" onPress={() => setSettings({ compassOffset: s.compassOffset - 5 })} />
              <Chip label="+5°" onPress={() => setSettings({ compassOffset: s.compassOffset + 5 })} />
              <Chip label="Reset" onPress={() => setSettings({ compassOffset: 0 })} />
            </Row>
          </Box>
        </Section>

        <Section label="Units & time">
          <Box>
            <Segmented value={s.units} onChange={(v) => setSettings({ units: v })} options={[{ value: 'metric', label: 'Kilometres' }, { value: 'imperial', label: 'Miles' }]} />
            <Segmented value={s.hour12 ? '12' : '24'} onChange={(v) => setSettings({ hour12: v === '12' })} options={[{ value: '12', label: '12-hour' }, { value: '24', label: '24-hour' }]} />
            <T v="small">Remind me before satellite passes</T>
            <Row gap={8}>{[5, 10, 15, 30].map((v) => <Chip key={v} label={`${v} min`} active={s.reminderMinutes === v} onPress={() => setSettings({ reminderMinutes: v })} />)}</Row>
          </Box>
        </Section>

        <Section label="Data">
          <Item title="Refresh satellite data" sub={t.satStatus === 'error' ? t.satError ?? 'Failed' : `Orbit data ${t.epochAgeH < 48 ? `${Math.round(t.epochAgeH)} h` : `${(t.epochAgeH / 24).toFixed(1)} days`} old`} onPress={t.refresh} />
          <Item title="Check for updates" sub={updateMsg ?? (CURRENT_BUILD > 0 ? `You have version ${CURRENT_VERSION}` : 'Development build')} onPress={checkNow} />
          <Item title="Replay the introduction" onPress={() => { setSettings({ onboarded: false }); router.replace('/onboarding'); }} />
          <Item title="Reset all settings" titleColor={c.bad} onPress={() => setSettings({ ...DEFAULTS, onboarded: true })} chevron={false} />
        </Section>

        <View style={{ alignItems: 'center', gap: 6, paddingTop: space.lg }}>
          <Logo size={56} ink={c.text} dot={c.accent} />
          <Wordmark size={22} color={c.text} />
          <T v="small" style={{ textAlign: 'center' }}>Satellites: CelesTrak · Aircraft: adsb.fi / adsb.lol · Planets: astronomy-engine · Stars: Hipparcos via d3-celestial · Coastlines: Natural Earth</T>
        </View>
      </Screen>
      {update ? <UpdatePrompt info={update} onClose={() => setUpdate(null)} /> : null}
    </View>
  );
}
