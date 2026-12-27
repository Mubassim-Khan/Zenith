/** Launches and Moon crossings as things to go out for tonight, and as alerts. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { cardinal, type Observer } from './geo';
import { inSight, sightOf, type Launch } from './launches';
import { shortClock, type Extra } from './pick';
import { configureNotifications, mayNotify, remindersSupported } from './reminders';
import { isRough, type Transit } from './transit';

export function extras(launches: Launch[], transits: Transit[], o: Observer): Extra[] {
  return [
    ...launches.filter((l) => inSight(l, o)).map((l): Extra => {
      const s = sightOf(l, o);
      return { key: `launch-${l.id}`, kind: 'launch', id: l.id, name: `${l.rocket} launch`, t: l.t, end: l.t + 10 * 60e3, az: Math.round(s.dir), alt: null, base: s.chance === 'good' ? 100 : 60, why: s.text };
    }),
    // only when it can be seen without going anywhere: a drive across town is a plan, not tonight's one thing
    ...transits.filter((x) => x.home).map((x): Extra => ({ key: `transit-${x.id}`, kind: 'transit', id: x.id, name: 'ISS across the Moon', t: x.t, end: x.t + 60e3, az: Math.round(x.moonAz), alt: Math.round(x.moonAlt), base: 120, why: 'It takes about a second. Watch the Moon through binoculars, and start early.' })),
  ];
}

export type SkyAlert = { id: string; at: number; title: string; body: string; url: string };
/** how far somebody might go for a one-second crossing */
export const DRIVE_KM = 25;

/** Which alerts the coming days call for (pure: unit-tested). */
export function skyAlerts(launches: Launch[], transits: Transit[], o: Observer, p: { launches: boolean; transits: boolean; hour12: boolean }, now: number): SkyAlert[] {
  const out: SkyAlert[] = [];
  if (p.launches) for (const l of launches) {
    // a time known only to the hour would send people out for nothing
    if (l.known !== 'minute' || l.t > now + 48 * 3600e3 || !inSight(l, o)) continue;
    const s = sightOf(l, o);
    out.push({ id: `launch-${l.id}`, at: l.t - 20 * 60e3, title: `${l.rocket} launches at ${shortClock(l.t, p.hour12)}`, body: `${s.text} Launch times often slip, so open the app to check.`, url: `/launch/${l.id}` });
  }
  if (p.transits) for (const x of transits) {
    if (x.km > DRIVE_KM || isRough(x, now)) continue;
    const when = shortClock(x.t, p.hour12);
    out.push(x.home
      ? { id: `transit-${x.id}`, at: x.t - 30 * 60e3, title: `The ISS crosses the Moon at ${when}`, body: `From where you live, for about a second. The Moon is ${Math.round(x.moonAlt)}° up in the ${cardinal(x.moonAz)}.`, url: `/transit/${x.id}` }
      : { id: `transit-${x.id}`, at: x.t - 3 * 3600e3, title: `The ISS crosses the Moon at ${when}`, body: `Not from home, but ${x.km < 10 ? x.km.toFixed(1) : Math.round(x.km)} km to the ${cardinal(x.dir)} it does.`, url: `/transit/${x.id}` });
  }
  return out.filter((a) => a.at > now + 5000).sort((a, b) => a.at - b.at).slice(0, 8);
}

const KEY = 'zenith:skyalerts:scheduled';
let running: Promise<void> = Promise.resolve();
/** Replace the scheduled ones. Called with every new list, so a launch that slips takes its alert with it. */
export function syncSkyAlerts(want: SkyAlert[]): Promise<void> {
  running = running.catch(() => {}).then(async () => {
    if (!remindersSupported) return;
    let saved: { key: string; ids: string[] } = { key: '', ids: [] };
    try { saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? 'null') ?? saved; } catch { /* none yet */ }
    const key = want.map((a) => `${a.id}:${a.at}:${a.title}:${a.body}`).join('|');
    if (saved.key === key) return;
    for (const id of saved.ids) { try { await Notifications.cancelScheduledNotificationAsync(id); } catch { /* gone */ } }
    const ids: string[] = [];
    let ok = true;
    if (want.length) {
      configureNotifications();
      ok = await mayNotify();
      if (ok) for (const a of want) try {
        ids.push(await Notifications.scheduleNotificationAsync({ content: { title: a.title, body: a.body, data: { url: a.url } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: a.at, channelId: 'passes' } }));
      } catch { /* a past date: skip it */ }
    }
    await AsyncStorage.setItem(KEY, JSON.stringify({ key: ok ? key : '', ids }));
  });
  return running;
}
