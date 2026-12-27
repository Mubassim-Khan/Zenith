import * as Linking from 'expo-linking';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { BackBar, Button, Card, Empty, Item, Loading, Screen, Section, T, Tag } from '@/components/ui';
import { useConditions } from '@/hooks/conditions';
import { useTracker } from '@/hooks/tracker';
import { findDarker, type DarkSite } from '@/lib/darksites';
import { nameOf } from '@/lib/earth';
import { fmtDist } from '@/lib/format';
import { BORTLE_INFO } from '@/lib/lightpollution';
import { useSettings } from '@/store/settings';
import { space, useTheme } from '@/theme';

type Named = DarkSite & { name: string; named: boolean };

/** The nearest places with a darker sky, each a clear step better than the one before. */
export default function Darker() {
  const { observer } = useTracker();
  const { bortle, bortleLoading } = useConditions();
  const s = useSettings();
  const { c } = useTheme();
  const [tries, setTries] = useState(0);
  const [res, setRes] = useState<{ key: string; sites: Named[] | null } | null>(null);
  const lat = observer?.lat, lon = observer?.lon;
  const key = `${lat?.toFixed(1)},${lon?.toFixed(1)},${bortle},${tries}`;
  useEffect(() => {
    if (lat == null || lon == null || !bortle) return;
    let dead = false;
    (async () => {
      const found = await findDarker(lat, lon, bortle).catch(() => null);
      const named = found && await Promise.all(found.map(async (d) => { const p = await nameOf(d.lat, d.lon); return { ...d, name: p?.name ?? BORTLE_INFO[d.bortle].label, named: !!p }; }));
      if (!dead) setRes({ key, sites: named });
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const mine = res?.key === key ? res : null;
  const open = (d: Named) => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${d.lat.toFixed(4)},${d.lon.toFixed(4)}`).catch(() => {});

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar title="Tonight" />
      <Screen padTop={false}>
        <View style={{ gap: 6 }}>
          <T v="title">Somewhere darker</T>
          <T v="body">{bortle ? `Your sky is Bortle ${bortle}, which shows stars to about magnitude ${BORTLE_INFO[bortle].limitMag}. These are the closest places that do better.` : bortleLoading ? 'Measuring your own sky first…' : 'Light pollution could not be measured here.'}</T>
        </View>
        {!bortle ? (bortleLoading ? <Loading label="Measuring light pollution…" /> : <Empty icon="cloud-offline-outline" title="No estimate" body="Set your location, or try again with a connection." />)
          : !mine ? <Loading label="Searching 150 km around you…" />
          : !mine.sites ? <Card><T v="body">The night-lights map did not load. Check your connection.</T><Button title="Try again" small kind="secondary" onPress={() => setTries(tries + 1)} style={{ marginTop: space.md }} /></Card>
          : !mine.sites.length ? <Empty icon="moon-outline" title={bortle <= 3 ? 'You are already there' : 'Nothing darker nearby'} body={bortle <= 3 ? 'Few places on Earth have a better sky than yours.' : 'No clearly darker land within 150 km.'} />
          : (
            <Section label="Nearest first">
              {mine.sites.map((d) => (
                <Item key={`${d.lat},${d.lon}`} icon="moon-outline" title={d.name} onPress={() => open(d)}
                  sub={`${fmtDist(d.km, s.units).replace('.0 ', ' ')} ${d.dir}${d.named ? '' : ' · no named place, check a map first'}\nStars to mag ${BORTLE_INFO[d.bortle].limitMag}`}
                  trailing={<Tag label={`Bortle ${d.bortle}`} color={d.bortle <= 4 ? c.good : c.warn} />} />
              ))}
            </Section>
          )}
        <T v="small">Estimated from NASA’s night-lights picture (2016, about ±1 class). Distances are straight lines. Tapping a place opens it in Google Maps. It shows where the sky is dark, not whether the spot is open or safe. Check access, tell someone where you are going, and look at the storm forecast.</T>
      </Screen>
    </View>
  );
}
