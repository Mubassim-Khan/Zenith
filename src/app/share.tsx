import { useLocalSearchParams } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { CARD_H, CARD_W, RecapCard, SightingCard } from '@/components/ShareCard';
import { BackBar, Button, Empty, Screen, T } from '@/components/ui';
import { recap } from '@/lib/passport';
import { shareView } from '@/lib/shareImage';
import { useLog } from '@/store/log';
import { useLostNights } from '@/store/nights';
import { useSettings } from '@/store/settings';
import { useTheme } from '@/theme';

/** A picture to send: one sighting (?id=) or a month (?month=2026-12). */
export default function ShareScreen() {
  const { id, month } = useLocalSearchParams<{ id?: string; month?: string }>();
  const log = useLog(), lost = useLostNights(), s = useSettings();
  const { c } = useTheme();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const one = id ? log.find((x) => x.id === id) : undefined;
  const r = useMemo(() => (month ? recap(log, month, lost) : null), [month, log, lost]);
  const go = async () => {
    setBusy(true); setMsg(null);
    setMsg(await shareView(ref, { w: CARD_W, h: CARD_H }, month ? `my-sky-${month}` : 'i-saw-it'));
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <BackBar />
      <Screen padTop={false}>
        {one || r?.sightings ? (
          <>
            <View style={{ alignSelf: 'center', borderRadius: 20, overflow: 'hidden' }}>
              {/* the picture itself has square corners: every app rounds them in its own way */}
              <View ref={ref} collapsable={false} style={{ width: CARD_W, height: CARD_H }}>
                {one ? <SightingCard s={one} hour12={s.hour12} /> : <RecapCard r={r!} />}
              </View>
            </View>
            <Button big title="Share picture" icon="share-outline" loading={busy} onPress={go} />
            {msg ? <T v="small" color={c.warn}>{msg}</T> : null}
            <T v="small" style={{ textAlign: 'center' }}>The picture never says where you are.</T>
          </>
        ) : <Empty icon="image-outline" title="Nothing to share yet" body="Tap “I saw it” on something in the sky first." />}
      </Screen>
    </View>
  );
}
