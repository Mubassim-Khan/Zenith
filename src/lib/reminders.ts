import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { cardinal } from './geo';
import type { Pass } from './orbit';

let configured = false;
export function configureNotifications() {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    /* eslint-disable import/namespace -- AndroidImportance exists at runtime; the plugin cannot see it */
    Notifications.setNotificationChannelAsync('passes', { name: 'Pass reminders', importance: Notifications.AndroidImportance.HIGH }).catch(() => {});
    Notifications.setNotificationChannelAsync('digest', { name: 'Evening sky briefing', importance: Notifications.AndroidImportance.DEFAULT }).catch(() => {});
    /* eslint-enable import/namespace */
  }
}

export const remindersSupported = Platform.OS !== 'web';

/** True when notifications are allowed. Asks the user only while the app is open: a background refresh must not. */
export async function mayNotify(): Promise<boolean> {
  if (!remindersSupported) return false;
  if ((await Notifications.getPermissionsAsync()).granted) return true;
  return AppState.currentState === 'active' && (await Notifications.requestPermissionsAsync()).granted;
}

/** Schedule a local notification `minutesBefore` the pass becomes visible. Returns the notification id, or null if not possible. */
export async function scheduleReminder(p: Pass, minutesBefore: number): Promise<string | null> {
  if (!remindersSupported) return null;
  configureNotifications();
  if (!(await mayNotify())) return null;
  const start = p.visFrom ?? p.riseT;
  const at = start - minutesBefore * 60_000;
  if (at <= Date.now() + 5000) return null;
  return Notifications.scheduleNotificationAsync({
    content: {
      title: `${p.name} is coming`,
      body: `Look ${cardinal(p.riseAz)} in ${minutesBefore} min. It climbs to ${Math.round(p.peakEl)}° and sets in the ${cardinal(p.setAz)}.`,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'passes' },
  });
}

export async function cancelReminder(id: string) {
  if (!remindersSupported) return;
  try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* already gone */ }
}

/** Generic reminder for any dated event (eclipses, conjunctions, meteor peaks). */
export async function scheduleAt(title: string, body: string, at: Date, minutesBefore: number): Promise<string | null> {
  if (!remindersSupported) return null;
  configureNotifications();
  if (!(await mayNotify())) return null;
  const when = at.getTime() - minutesBefore * 60_000;
  if (when <= Date.now() + 5000) return null;
  return Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: 'passes' } });
}
