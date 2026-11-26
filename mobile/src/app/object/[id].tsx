import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { openAR, openPass } from '@/components/kit';
import { SkyChart } from '@/components/SkyChart';
import { BackBar, Button, Empty, Item, Row, Screen, Section, StatGrid, T, Tag } from '@/components/ui';
import { useTracker } from '@/hooks/tracker';
import { useTrail } from '@/hooks/useTrail';
import { lookupRoute, type Route } from '@/lib/adsb';
import { describeEvent, etaText, verdict } from '@/lib/describe';
import { flightLevel, fmtClock, fmtDist, fmtSpeedKmh } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { periodMinutes } from '@/lib/orbit';
import { useSettings } from '@/store/settings';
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
  const [route, setRoute] = useState<Route | null | undefined>(undefined);
  useEffect(() => {
    if (raw?.flight && raw.lat != null && raw.lon != null) lookupRoute(raw.flight, raw.lat, raw.lon).then(setRoute);
  }, [raw?.flight]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!o) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <BackBar />
        <Screen padTop={false}>
          <T v="title">{ev?.name ?? 'Out of range'}</T>
          <T v="body">{ev ? `${describeEvent(ev)} Clearly visible ${etaText(ev, t.now)}.` : 'This object is below your horizon or no longer in range.'}</T>
          {ev ? <Button title="Guide me to where it appears" icon="scan" onPress={() => openAR(id)} /> : <Empty icon="planet-outline" title="Nothing to show" body="Try again when it is above your horizon." />}
        </Screen>
      </View>
    );
  }

  const v = verdict(o, t.darkness, s.minElev);
  const tone = v.tone === 'good' ? c.good : v.tone === 'warn' ? c.warn : c.text3;
  const nextPass = def ? t.passes.find((p) => p.norad === def.norad && p.setT > t.now) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Row gap={8}><Tag label={o.kind === 'air' ? 'Aircraft' : 'Satellite'} color={kindColor(c, o.kind)} /><Tag label={v.label} color={tone} solid={v.tone === 'good'} /></Row>
          <T v="display" numberOfLines={1} adjustsFontSizeToFit>{o.name}</T>
          <T v="body">{o.kind === 'air' ? [raw?.desc ?? o.type, raw?.ownOp].filter(Boolean).join(' · ') || o.sub : o.sub}</T>
        </View>

        {o.kind === 'air' && route ? (
          <View style={{ gap: 6 }}>
            <Text style={{ fontFamily: F.serif, fontSize: 40, color: c.text, letterSpacing: 1 }}>{route.codes.split('-').join(' → ')}</Text>
            <T v="small">{route.airports.map((a) => a.name).filter(Boolean).join(' → ') || 'Route from the community database; may be inaccurate.'}</T>
          </View>
        ) : null}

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

        {nextPass ? (
          <Section label="Next pass">
            <Item title={`${fmtClock(nextPass.riseT, s.hour12)} · peak ${Math.round(nextPass.peakEl)}°`} sub={`${cardinal(nextPass.riseAz)} → ${cardinal(nextPass.setAz)} · ${nextPass.visibility}`} onPress={() => openPass(nextPass.id)} />
          </Section>
        ) : null}

        <Button title="Find it with the camera" icon="scan" onPress={() => openAR(o.id)} />
      </Screen>
    </View>
  );
}
