/**
 * The evening briefing: one notification at sunset on each of the next few evenings, naming the one thing worth
 * going out for (see pick.ts).
 * Rescheduled whenever the app opens (and when the place or the setting changes), so the text is never stale for long.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { briefing, nextGood, type Day } from './pick';
import { configureNotifications, mayNotify, remindersSupported } from './reminders';

const KEY = 'zenith:digest:scheduled';
export const DAYS = 5;

let running: Promise<number> = Promise.resolve(0);

export type DigestInput = { days: Day[]; hour12: boolean; full: boolean; /** people aboard the ISS, if known */ aboard: number | null };

/** Replace the scheduled briefings. `plan` null just cancels them. Returns how many are scheduled. */
export function syncDigest(plan: DigestInput | null): Promise<number> {
  running = running.catch(() => 0).then(() => doSync(plan));
  return running;
}

async function doSync(plan: DigestInput | null): Promise<number> {
  if (!remindersSupported) return 0;
  let ids: string[] = [];
  try { ids = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '[]'); } catch { /* none yet */ }
  for (const id of ids) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* gone */ } }
  await AsyncStorage.setItem(KEY, '[]');
  if (!plan) return 0;

  configureNotifications();
  if (!(await mayNotify())) return 0;

  const out: string[] = [];
  for (const d of plan.days.slice(0, DAYS)) {
    if (!d.night.sunset) continue;
    const at = d.night.sunset.getTime() - 20 * 60_000; // a little before sunset: time to step outside
    if (at <= Date.now() + 5000) continue;
    try {
      const { title, body } = briefing(d, { hour12: plan.hour12, full: plan.full, next: nextGood(plan.days, d.plan.from), aboard: plan.aboard, now: at });
      out.push(await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { url: '/' } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'digest' },
      }));
    } catch { /* skip a night that will not schedule */ }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify(out));
  return out.length;
}
