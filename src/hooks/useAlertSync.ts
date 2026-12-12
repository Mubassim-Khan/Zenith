import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { syncAlerts } from '@/lib/alerts';
import { syncDigest } from '@/lib/digest';
import { useSettings } from '@/store/settings';
import { useTracker } from './tracker';

/** Keeps the automatic pass alerts in step with the predicted passes and the user's choices. Mounted once, at the root. */
export function useAlertSync(enabled: boolean) {
  const t = useTracker();
  const s = useSettings();
  const [count, setCount] = useState(0);
  const manual = Object.keys(s.reminders).join(',');
  const watch = s.watch.join(',');
  useEffect(() => {
    if (!enabled || t.passProgress < 1) return;
    // passes are recomputed in chunks and hourly: wait for them to settle before touching the schedule
    const h = setTimeout(() => {
      syncAlerts(t.passes, {
        watch: watch ? watch.split(',').map(Number) : [], overhead: s.alerts.overhead, visible: s.alerts.visible,
        lead: s.reminderMinutes, manual: manual ? manual.split(',') : [],
      }).then(setCount).catch(() => {});
    }, 2500);
    return () => clearTimeout(h);
  }, [enabled, t.passes, t.passProgress, watch, manual, s.alerts.overhead, s.alerts.visible, s.reminderMinutes]);
  return count;
}

export function AlertSync({ enabled }: { enabled: boolean }) {
  useAlertSync(enabled);
  // the evening briefing is rescheduled on every launch so its text is fresh
  const t = useTracker();
  const s = useSettings();
  const lat = t.observer?.lat, lon = t.observer?.lon;
  useEffect(() => {
    if (!enabled || lat == null || lon == null) return;
    const h = setTimeout(() => { syncDigest(s.digest, { ...t.observer!, lat, lon }, s.hour12).catch(() => {}); }, 4000);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, s.digest, s.hour12, lat, lon]);
  // tapping a pass alert opens that pass
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/pass/')) router.push({ pathname: '/pass/[id]', params: { id: url.slice(6) } });
    });
    return () => sub.remove();
  }, [enabled]);
  return null;
}
