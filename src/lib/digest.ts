/**
 * The evening briefing: one notification at sunset on each of the next few evenings, saying what the sky has in store.
 * Rescheduled whenever the app opens (and when the place or the setting changes), so the text is never stale for long.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { nightFor } from './astro';
import { describeNight } from './describe';
import { fmtClock } from './format';
import { cloudBetween, getWeather, skyWord } from './weather';
import { configureNotifications, remindersSupported } from './reminders';
import type { Observer } from './geo';

const KEY = 'zenith:digest:scheduled';
const DAYS = 5;

let running: Promise<number> = Promise.resolve(0);

/** Replace the scheduled briefings. `enabled` false just cancels them. Returns how many are scheduled. */
export function syncDigest(enabled: boolean, observer: Observer | null, hour12: boolean): Promise<number> {
  running = running.catch(() => 0).then(() => doSync(enabled, observer, hour12));
  return running;
}

async function doSync(enabled: boolean, observer: Observer | null, hour12: boolean): Promise<number> {
  if (!remindersSupported) return 0;
  let ids: string[] = [];
  try { ids = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { /* none yet */ }
  for (const id of ids) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* gone */ } }
  await AsyncStorage.setItem(KEY, '[]');
  if (!enabled || !observer) return 0;

  configureNotifications();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && !(await Notifications.requestPermissionsAsync()).granted) return 0;

  const wx = await getWeather(observer.lat, observer.lon).catch(() => null);
  const out: string[] = [];
  for (let i = 0; i < DAYS; i++) {
    const day = new Date(Date.now() + i * 86400e3);
    try {
      const n = nightFor(day, observer);
      if (!n.sunset) continue;
      const at = n.sunset.getTime() - 20 * 60_000; // a little before sunset: time to step outside
      if (at <= Date.now() + 5000) continue;
      const dark = n.astroDusk ? ` Fully dark at ${fmtClock(n.astroDusk, hour12)}.` : '';
      const end = (n.astroDawn ?? n.sunrise)?.getTime();
      const cl = end ? cloudBetween(wx, (n.astroDusk ?? n.sunset).getTime(), end) : null;
      const sky = cl != null ? ` ${skyWord(cl)} overnight (${cl}% cloud).` : '';
      out.push(await Notifications.scheduleNotificationAsync({
        content: { title: 'Tonight’s sky', body: describeNight(n, hour12) + dark + sky, data: { url: '/' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'digest' },
      }));
    } catch { /* skip a night we cannot compute */ }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(out));
  return out.length;
}
