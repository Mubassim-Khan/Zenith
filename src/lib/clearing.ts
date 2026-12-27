/**
 * "Tell me when it clears". A phone cannot watch the sky, so this is a notification at the time the forecast expects it to
 * clear. It is worked out again every time a newer forecast arrives, and its words never claim more than "forecast".
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { scheduleAt } from './reminders';
import { nextClear, type Weather } from './weather';

const KEY = 'zenith:clearing'; // JSON { id, at }

/** When it is expected to clear, 'done' once that has happened (switch the reminder off), or null: nothing in sight yet. */
export type Clearing = number | 'done' | null;
let running: Promise<Clearing> = Promise.resolve(null);
/** Move the reminder to wherever the forecast now puts the first clear hour between `from` and `to`. */
export function syncClearing(on: boolean, w: Weather | null, from: number, to: number): Promise<Clearing> {
  running = running.catch(() => null).then(() => doSync(on, w, from, to));
  return running;
}

async function doSync(on: boolean, w: Weather | null, from: number, to: number): Promise<Clearing> {
  let old: { id: string; at: number } | null = null;
  try { old = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null'); } catch { /* none */ }
  const at = on ? nextClear(w, from, to) : null;
  if (on && !w) return old?.at ?? null; // no forecast to go by: leave things as they are
  if (on && ((old && old.at <= Date.now()) || (at && at <= Date.now() + 60_000))) { await AsyncStorage.removeItem(KEY); return 'done'; }
  if (old && old.at === at) return at;
  if (old) { try { await Notifications.cancelScheduledNotificationAsync(old.id); } catch { /* fired or gone */ } }
  const id = at ? await scheduleAt('Forecast to clear now', 'Cloud should have dropped below 40%. Have a look outside before you set anything up.', new Date(at), 0) : null;
  await AsyncStorage.setItem(KEY, JSON.stringify(id && at ? { id, at } : null));
  return id ? at : null;
}
