import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Platform, Text, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { openAR, openObject } from '@/components/kit';
import { SeenButton } from '@/components/SkyLog';
import { BackBar, Button, Empty, Item, Screen, Section, StatGrid, T, Tag, Toggle } from '@/components/ui';
import { useConditions } from '@/hooks/conditions';
import { useNow } from '@/hooks/clock';
import { fmtClock, fmtCountdown, fmtDay, fmtDist } from '@/lib/format';
import { cardinal } from '@/lib/geo';
import { DRIVE_KM } from '@/lib/happenings';
import { compassWord, ISS } from '@/lib/pick';
import { isRough } from '@/lib/transit';
import { outlookAt } from '@/lib/weather';
import { useSpace } from '@/store/space';
import { getSettings, setSettings, useSettings } from '@/store/settings';
import { F, useTheme } from '@/theme';

export default function TransitDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSettings();
  const { c } = useTheme();
  const { weather } = useConditions();
  const now = useNow();
  const [msg, setMsg] = useState<string | null>(null);
  const x = useSpace().transits.list.find((y) => y.id === id);
  if (!x) return <View style={{ flex: 1, backgroundColor: c.bg }}><BackBar /><Screen padTop={false}><Empty icon="moon-outline" title="Crossing not found" body="It has passed, or a newer orbit moved it out of reach." /></Screen></View>;
  const sky = outlookAt(weather, x.t), rough = isRough(x, now);
  const openMap = () => {
    const at = `${x.spot.lat.toFixed(5)},${x.spot.lon.toFixed(5)}`;
    Linking.openURL(Platform.OS === 'ios' ? `https://maps.apple.com/?q=${at}` : Platform.OS === 'android' ? `geo:0,0?q=${at}` : `https://www.openstreetmap.org/?mlat=${x.spot.lat.toFixed(5)}&mlon=${x.spot.lon.toFixed(5)}#map=14/${at.replace(',', '/')}`).catch(() => setMsg(`No map app answered. The place is ${at}.`));
  };
  // the Moon as it looks from home, and the line the station takes past it
  const R = 54, W = 260, H = 160, off = Math.min(1.4, x.miss) * R;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        <View style={{ gap: 8 }}>
          <Tag label={x.home ? 'From where you are' : `${fmtDist(x.km, s.units)} away`} color={x.home ? c.accent : c.text2} />
          <T v="display">ISS across the Moon</T>
          <T v="label">{fmtDay(x.t)} · {fmtClock(x.t, s.hour12, !rough)}</T>
        </View>
        <Text style={{ fontFamily: F.serif, fontSize: 48, color: c.text, fontVariant: ['tabular-nums'] }}>{x.t > now ? fmtCountdown((x.t - now) / 1000) : 'Now'}</Text>
        {x.home ? (
          <View style={{ alignItems: 'center' }} accessible accessibilityLabel="The path of the station across the Moon, seen from home">
            <Svg width={W} height={H}>
              <Circle cx={W / 2} cy={H / 2} r={R} fill={c.text} opacity={0.16} stroke={c.text} strokeOpacity={0.6} strokeWidth={1} />
              <Line x1={10} x2={W - 10} y1={H / 2 - off + 26} y2={H / 2 - off - 26} stroke={c.accent} strokeWidth={2} strokeDasharray="5 5" />
              <Circle cx={W / 2} cy={H / 2 - off} r={4} fill={c.accent} />
            </Svg>
            <T v="small">How close it comes to the middle, from home. The slope is not to scale.</T>
          </View>
        ) : null}
        <T v="body">{x.home ? 'The space station crosses the face of the Moon, seen from your own place.' : `From home it just misses. ${fmtDist(x.km, s.units)} to the ${compassWord(x.dir)}, it goes right across the middle.`} It lasts {x.lasts < 10 ? x.lasts.toFixed(1) : Math.round(x.lasts)} seconds{x.sunlit ? ', a bright dot sliding over the Moon' : ', a small dark shape against the lit part of the Moon'}.</T>
        {rough ? <T v="body" color={c.warn}>This is still days away, and the station’s orbit changes a little every day. The place can move by several kilometres, so look again the day before.</T> : null}
        <StatGrid items={[
          { label: 'Moon', value: `${Math.round(x.moonAlt)}° up`, unit: cardinal(x.moonAz) },
          { label: 'Moon lit', value: `${Math.round(x.illum * 100)}%` },
          { label: 'Best place', value: x.km < 1 ? 'Here' : fmtDist(x.km, s.units), unit: x.km < 1 ? undefined : cardinal(x.dir) },
          { label: 'Your sky then', value: x.sunAlt > -4 ? 'Daylight' : x.sunAlt > -12 ? 'Twilight' : 'Dark' },
        ]} />
        {sky ? <T v="small" color={sky.level === 'clear' ? c.good : c.warn}>{sky.text}</T> : null}
        <Section label="How to catch it">
          <Item icon="eye-outline" title="Binoculars on something steady" sub="By eye alone it is easy to miss. Get the Moon sharp a few minutes early and do not look away." />
          <Item icon="videocam-outline" title="Film it, do not photograph it" sub="Start recording half a minute before. Nobody presses the button in time." />
          {!x.home ? <Item icon="car-outline" title="Pick the spot in daylight" sub="Anywhere on the line works, and the strip is only a few kilometres wide. Stay off private land and roads." /> : null}
        </Section>
        {!x.home ? <Button title="Show the place on a map" icon="map-outline" onPress={openMap} /> : <Button title="Find the Moon" icon="camera" onPress={() => openAR('body-moon')} />}
        {msg ? <T v="small" color={c.warn}>{msg}</T> : null}
        {x.t < now && now - x.t < 6 * 3600e3 ? <SeenButton id={`event-transit-${x.id}`} name="ISS across the Moon" spot={{ az: x.moonAz, alt: x.moonAlt }} /> : null}
        <Section>
          <Item title="Tell me about these" sub={`At home, or within ${DRIVE_KM} km`} trailing={<Toggle label="Moon crossing alerts" value={s.alerts.transits} onChange={(v) => setSettings({ alerts: { ...getSettings().alerts, transits: v } })} />} />
          <Item icon="home-outline" title="About the space station" onPress={() => openObject(`sat-${ISS}`)} />
        </Section>
      </Screen>
    </View>
  );
}
