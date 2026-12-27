import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { syncAlerts } from '@/lib/alerts';
import { getCrew } from '@/lib/crew';
import { refreshOutlook, rememberPasses, rememberPlace, startBackgroundRefresh } from '@/lib/background';
import { refreshLaunches } from '@/store/space';
import { useSettings } from '@/store/settings';
import { setDarkOutside } from '@/theme';
import { useConditions } from './conditions';
import { sunAltAz } from '@/lib/orbit';
import { useNow } from './clock';
import { useTracker } from './tracker';

/** Keeps the automatic pass alerts in step with the predicted passes and the user's choices. Mounted once, at the root. */
export function useAlertSync(enabled: boolean) {
  const t = useTracker();
  const s = useSettings();
  const { weather } = useConditions();
  const [count, setCount] = useState(0);
  const manual = Object.keys(s.reminders).join(',');
  const watch = s.watch.join(',');
  useEffect(() => {
    if (!enabled || t.passProgress < 1) return;
    // passes are recomputed in chunks and hourly: wait for them to settle before touching the schedule
    const h = setTimeout(() => {
      syncAlerts(t.passes, {
        watch: watch ? watch.split(',').map(Number) : [], overhead: s.alerts.overhead, visible: s.alerts.visible,
        lead: s.reminderMinutes, manual: manual ? manual.split(',') : [], skipCloudy: s.alerts.skipCloudy,
      }, weather).then(setCount).catch(() => {});
    }, 2500);
    return () => clearTimeout(h);
  }, [enabled, t.passes, t.passProgress, watch, manual, s.alerts.overhead, s.alerts.visible, s.alerts.skipCloudy, s.reminderMinutes, weather]);
  return count;
}

export function AlertSync({ enabled }: { enabled: boolean }) {
  useAlertSync(enabled);
  const { weather, bortle } = useConditions();
  // the briefing, the clearing reminder and the widget follow every new forecast; the background task does the same when the app is closed
  const t = useTracker();
  const s = useSettings();
  const lat = t.observer?.lat, lon = t.observer?.lon;
  useEffect(() => {
    if (!enabled || lat == null || lon == null) return;
    const h = setTimeout(async () => {
      const o = { ...t.observer!, lat, lon };
      try { await rememberPlace(o); if (t.passProgress >= 1) await rememberPasses(t.passes, t.satDefs, o, s.minElev); await getCrew(); await refreshLaunches(o); await refreshOutlook(o, weather, bortle); } catch { /* the next forecast tries again */ }
    }, 4000);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, s.digest, s.digestStyle, s.hour12, s.units, s.clearAlert, s.alerts.launches, s.alerts.transits, lat, lon, weather, bortle, t.passes, t.passProgress]);
  useEffect(() => { if (enabled) startBackgroundRefresh(); }, [enabled]);
  // "red after dark": nautical twilight, with a degree of slack so it cannot flicker at the boundary
  const minute = useNow(60_000), known = !!t.observer;
  const el = t.observer ? sunAltAz(new Date(minute), t.observer).el : -90;
  useEffect(() => { if (!known || el > -11) setDarkOutside(false); else if (el < -12) setDarkOutside(true); }, [el, known]);
  // tapping a pass alert opens that pass
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/pass/')) router.push({ pathname: '/pass/[id]', params: { id: url.slice(6) } });
      else if (typeof url === 'string' && url.startsWith('/launch/')) router.push({ pathname: '/launch/[id]', params: { id: url.slice(8) } });
      else if (typeof url === 'string' && url.startsWith('/transit/')) router.push({ pathname: '/transit/[id]', params: { id: url.slice(9) } });
      else if (url === '/') router.navigate('/(tabs)');
    });
    return () => sub.remove();
  }, [enabled]);
  return null;
}
