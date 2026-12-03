/**
 * Automatic pass alerts: notifications scheduled for you instead of one pass at a time.
 *  - every pass of the satellites you "watch" (bell on a satellite's page, or the list in Settings → Notifications)
 *  - optionally every pass that climbs nearly overhead (peak ≥ 60°), and every pass you can see with your eyes
 * The next 24 h are scheduled (Android and iOS cap pending notifications, so at most MAX), and the set is re-synced whenever
 * the predicted passes or your choices change. Alerts scheduled by hand from a pass page are left alone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { cardinal } from './geo';
import type { Pass } from './orbit';
import { configureNotifications, remindersSupported } from './reminders';

const KEY = 'zenith:alerts:scheduled'; // JSON { key, ids }
const MAX = 40;
export const OVERHEAD_EL = 60;

export type AlertPrefs = { watch: number[]; overhead: boolean; visible: boolean; lead: number; manual: string[] };

export type AlertReason = 'watched' | 'overhead' | 'visible';

/** Which upcoming passes get an alert, and why (pure: unit-tested). */
export function pickAlerts(passes: Pass[], prefs: AlertPrefs, now: number): { pass: Pass; why: AlertReason }[] {
  const watch = new Set(prefs.watch);
  const manual = new Set(prefs.manual);
  const out: { pass: Pass; why: AlertReason }[] = [];
  for (const p of passes) {
    const start = (p.visFrom ?? p.riseT) - prefs.lead * 60_000;
    if (start <= now + 5000 || start > now + 24 * 3600_000 || manual.has(p.id)) continue;
    const why: AlertReason | null = watch.has(p.norad) ? 'watched'
      : prefs.overhead && p.peakEl >= OVERHEAD_EL ? 'overhead'
      : prefs.visible && p.visibility === 'visible' ? 'visible' : null;
    if (why) out.push({ pass: p, why });
  }
  return out.sort((a, b) => a.pass.riseT - b.pass.riseT).slice(0, MAX);
}

const body = (p: Pass, lead: number, why: AlertReason) => {
  const look = `Look ${cardinal(p.riseAz)} in ${lead} min: it climbs to ${Math.round(p.peakEl)}° and sets in the ${cardinal(p.setAz)}.`;
  if (why === 'overhead') return `Passing almost straight overhead. ${look}`;
  if (why === 'visible') return `Visible to the naked eye. ${look}`;
  return look + (p.visibility === 'visible' ? ' You can see this one.' : p.visibility === 'daylight' ? ' (in daylight, not visible to the eye)' : ' (in Earth’s shadow, not visible to the eye)');
};

let running: Promise<number> = Promise.resolve(0);

/** Replace the automatic alerts with the ones `passes` and `prefs` call for. Returns how many are scheduled. */
export function syncAlerts(passes: Pass[], prefs: AlertPrefs): Promise<number> {
  running = running.catch(() => 0).then(() => doSync(passes, prefs));
  return running;
}

async function doSync(passes: Pass[], prefs: AlertPrefs): Promise<number> {
  if (!remindersSupported) return 0;
  const picks = pickAlerts(passes, prefs, Date.now());
  const key = `${prefs.lead}|${picks.map((x) => `${x.pass.id}:${x.why}`).join(',')}`;
  let saved: { key: string; ids: string[] } = { key: '', ids: [] };
  try { saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '') ?? saved; } catch { /* none yet */ }
  if (saved.key === key) return picks.length;
  for (const id of saved.ids) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* gone */ } }
  const ids: string[] = [];
  if (picks.length) {
    configureNotifications();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && !(await Notifications.requestPermissionsAsync()).granted) {
      await AsyncStorage.setItem(KEY, JSON.stringify({ key: '', ids: [] }));
      return 0;
    }
    for (const { pass: p, why } of picks) {
      const at = (p.visFrom ?? p.riseT) - prefs.lead * 60_000;
      try {
        ids.push(await Notifications.scheduleNotificationAsync({
          content: { title: why === 'overhead' ? `${p.name} overhead soon` : `${p.name} is coming`, body: body(p, prefs.lead, why), data: { passId: p.id, url: `/pass/${p.id}` } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'passes' },
        }));
      } catch { /* a past or invalid date: skip it */ }
    }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify({ key, ids }));
  return ids.length;
}
