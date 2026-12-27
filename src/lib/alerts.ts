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
import { configureNotifications, mayNotify, remindersSupported } from './reminders';
import { outlookAt, type Weather } from './weather';

const KEY = 'zenith:alerts:scheduled'; // JSON { key, ids, passes, prefs }: the last two let a background refresh redo it
const MAX = 40;
export const OVERHEAD_EL = 60;

export type AlertPrefs = { watch: number[]; overhead: boolean; visible: boolean; lead: number; manual: string[]; skipCloudy?: boolean };

export type AlertReason = 'watched' | 'overhead' | 'visible';

/** Which upcoming passes get an alert, and why (pure: unit-tested). */
export function pickAlerts(passes: Pass[], prefs: AlertPrefs, now: number, weather: Weather | null = null): { pass: Pass; why: AlertReason }[] {
  const watch = new Set(prefs.watch);
  const manual = new Set(prefs.manual);
  const out: { pass: Pass; why: AlertReason }[] = [];
  for (const p of passes) {
    const start = (p.visFrom ?? p.riseT) - prefs.lead * 60_000;
    if (start <= now + 5000 || start > now + 24 * 3600_000 || manual.has(p.id)) continue;
    const why: AlertReason | null = watch.has(p.norad) ? 'watched'
      : prefs.overhead && p.peakEl >= OVERHEAD_EL ? 'overhead'
      : prefs.visible && p.visibility === 'visible' ? 'visible' : null;
    if (!why) continue;
    // an alert that says "look up" is wrong when the forecast hides the sky; watched and overhead ones say so in their text instead
    const sky = why === 'visible' && prefs.skipCloudy ? outlookAt(weather, p.visFrom ?? p.peakT) : null;
    if (sky && (sky.level === 'hidden' || sky.level === 'storm')) continue;
    out.push({ pass: p, why });
  }
  return out.sort((a, b) => a.pass.riseT - b.pass.riseT).slice(0, MAX);
}

const body = (p: Pass, lead: number, why: AlertReason, w: Weather | null) => {
  const o = p.visibility === 'visible' ? outlookAt(w, p.visFrom ?? p.peakT) : null;
  const sky = o && o.level !== 'clear' ? ` ${o.text}` : '';
  return text(p, lead, why) + sky;
};

const text = (p: Pass, lead: number, why: AlertReason) => {
  const look = `Look ${cardinal(p.riseAz)} in ${lead} min: it climbs to ${Math.round(p.peakEl)}° and sets in the ${cardinal(p.setAz)}.`;
  if (why === 'overhead') return `Passing almost straight overhead. ${look}`;
  if (why === 'visible') return `Visible to the naked eye. ${look}`;
  return look + (p.visibility === 'visible' ? ' You can see this one.' : p.visibility === 'daylight' ? ' (in daylight, not visible to the eye)' : ' (in Earth’s shadow, not visible to the eye)');
};

let running: Promise<number> = Promise.resolve(0);

/** Replace the automatic alerts with the ones `passes` and `prefs` call for. Returns how many are scheduled. */
export function syncAlerts(passes: Pass[], prefs: AlertPrefs, weather: Weather | null = null): Promise<number> {
  running = running.catch(() => 0).then(() => doSync(passes, prefs, weather));
  return running;
}

/** The same again with a newer forecast, from the passes saved last time (used in the background, where no orbits are loaded). */
export async function resyncAlerts(weather: Weather | null): Promise<number> {
  try {
    const p = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null');
    return p?.passes && p?.prefs ? await syncAlerts(p.passes, p.prefs, weather) : 0;
  } catch { return 0; }
}

async function doSync(passes: Pass[], prefs: AlertPrefs, weather: Weather | null): Promise<number> {
  if (!remindersSupported) return 0;
  const picks = pickAlerts(passes, prefs, Date.now(), weather);
  // everything the choices call for, whatever the clouds: a later forecast may bring some of them back
  const keep = { passes: pickAlerts(passes, { ...prefs, skipCloudy: false }, Date.now()).map((x) => x.pass), prefs };
  const key = `${prefs.lead}|${picks.map((x) => `${x.pass.id}:${x.why}:${outlookAt(weather, x.pass.visFrom ?? x.pass.peakT)?.level ?? ''}`).join(',')}`;
  let saved: { key: string; ids: string[] } = { key: '', ids: [] };
  try { saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? '') ?? saved; } catch { /* none yet */ }
  if (saved.key === key) { await AsyncStorage.setItem(KEY, JSON.stringify({ ...saved, ...keep })); return picks.length; }
  for (const id of saved.ids) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* gone */ } }
  const ids: string[] = [];
  if (picks.length) {
    configureNotifications();
    if (!(await mayNotify())) {
      await AsyncStorage.setItem(KEY, JSON.stringify({ key: '', ids: [], ...keep }));
      return 0;
    }
    for (const { pass: p, why } of picks) {
      const at = (p.visFrom ?? p.riseT) - prefs.lead * 60_000;
      try {
        ids.push(await Notifications.scheduleNotificationAsync({
          content: { title: why === 'overhead' ? `${p.name} overhead soon` : `${p.name} is coming`, body: body(p, prefs.lead, why, weather), data: { passId: p.id, url: `/pass/${p.id}` } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'passes' },
        }));
      } catch { /* a past or invalid date: skip it */ }
    }
  }
  await AsyncStorage.setItem(KEY, JSON.stringify({ key, ids, ...keep }));
  return ids.length;
}
