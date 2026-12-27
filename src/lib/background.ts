/**
 * Keeps the promises made while the app was open. Forecasts change after a notification is scheduled, so every few hours the
 * phone fetches a new one and moves or rewrites the evening briefing, the "it clears" reminder, the pass alerts and the widget.
 * The system decides when this runs (it needs a network and enough battery); the app also does it on every launch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { getSettings, hydrateSettings, setSettings } from '@/store/settings';
import { markNights } from '@/store/nights';
import { updateTonightWidget } from '@/widgets/TonightWidget';
import { resyncAlerts } from './alerts';
import { syncClearing } from './clearing';
import { savedCrew } from './crew';
import { DAYS, syncDigest } from './digest';
import { fmtClock } from './format';
import type { Observer } from './geo';
import { getLightPollution } from './lightpollution';
import { outlookLine, tonightOutlook } from './outlook';
import { predictPasses, type Pass, type SatDef } from './orbit';
import { alsoLine, compassWord, ISS, LONG_RANGE, lostToWeather, nextGood, nextLine, NO_PICK, pickName, planDays, toLite, worthSeeing, type PassLite } from './pick';
import { extras, skyAlerts, syncSkyAlerts } from './happenings';
import { refreshLaunches, refreshTransits, savedSpace } from '@/store/space';
import { nightKey } from './skylog';
import { getWeather, type Weather } from './weather';

const TASK = 'zenith-refresh';
const PLACE = 'zenith:place'; // the last place the sky was worked out for (stays on the phone)
const NEXT = 'zenith:nextpasses:v2'; // the coming passes you could see, for the briefing and the widget
const EVERY_MIN = 180;

/** Widget, briefing and clearing reminder, from whatever forecast is available. */
export async function refreshOutlook(observer: Observer, weather: Weather | null, bortle: number | null) {
  const s = getSettings(), now = Date.now();
  let passes: PassLite[] = [];
  try { const l = JSON.parse((await AsyncStorage.getItem(NEXT)) ?? '[]'); if (Array.isArray(l)) passes = l; } catch { /* none saved */ }
  const space = await savedSpace(), launches = space.launches.list, transits = space.transits.list;
  const days = planDays(observer, weather, passes, now, DAYS, bortle, extras(launches, transits, observer));
  const today = days[0];
  let from = now, to = now;
  if (today) {
    const { night, plan } = today, m = plan.main;
    const o = tonightOutlook(night, weather, { now, bortle, best: m && (m.kind === 'body' || m.kind === 'pass') ? m.name : null, hour12: s.hour12, imperial: s.units === 'imperial' });
    if (o) {
      from = o.from; to = o.to;
      const updated = `Updated ${fmtClock(now, s.hour12)}${weather?.stale ? ', old forecast' : ''}`;
      updateTonightWidget(m
        ? { level: o.verdict.level, title: pickName(m, s.hour12), line: [m.az != null ? `Look ${compassWord(m.az)}${m.alt != null ? `, ${m.alt}° up` : ''}` : null, outlookLine(night, o, s.hour12)].filter(Boolean).join(' · '), next: alsoLine(plan), updated }
        : { level: o.verdict.level, title: NO_PICK[plan.reason ?? 'quiet'], line: outlookLine(night, o, s.hour12), next: nextLine(nextGood(days, plan.from), s.hour12, now), updated });
    }
  }
  await syncSkyAlerts(skyAlerts(launches, transits, observer, { ...s.alerts, hour12: s.hour12 }, now));
  const marks: Record<string, boolean> = {};
  for (const d of days) { const lost = lostToWeather(d.night, weather); if (lost != null && d.night.sunset) marks[nightKey(d.night.sunset.getTime())] = lost; }
  await markNights(marks);
  if (await syncClearing(s.clearAlert, weather, from, to) === 'done') setSettings({ clearAlert: false });
  await syncDigest(s.digest ? { days, hour12: s.hour12, full: s.digestStyle === 'full', aboard: (await savedCrew())?.stations[ISS]?.length ?? null } : null);
}

export async function rememberPlace(o: Observer) { await AsyncStorage.setItem(PLACE, JSON.stringify(o)).catch(() => {}); }
/** Tonight's visible passes, and the big spacecraft for as many evenings as there are briefings. */
export async function rememberPasses(passes: Pass[], defs: Map<number, SatDef>, o: Observer, minElev: number) {
  const now = Date.now(), day = now + 24 * 3600e3;
  const later = LONG_RANGE.flatMap((n) => { const d = defs.get(n); try { return d ? predictPasses(d, o, day, (DAYS - 1) * 24, minElev) : []; } catch { return []; } });
  const known = new Set(passes.map((p) => p.id));
  const list = [...passes, ...later.filter((p) => p.riseT > day && !known.has(p.id))].filter(worthSeeing).map(toLite);
  await AsyncStorage.setItem(NEXT, JSON.stringify(list)).catch(() => {});
  await refreshTransits(defs.get(ISS), o);
}

// must be defined while the bundle loads: in the background there are no screens to do it
if (Platform.OS !== 'web') {
  TaskManager.defineTask(TASK, async () => {
    try {
      await hydrateSettings();
      const s = getSettings();
      const raw = await AsyncStorage.getItem(PLACE);
      const place: Observer | null = s.manualLocation ? { ...s.manualLocation, altM: 0 } : raw ? JSON.parse(raw) : null;
      if (!place) return BackgroundTask.BackgroundTaskResult.Success;
      const w = await getWeather(place.lat, place.lon, true);
      const bortle = s.sky.bortle || (await getLightPollution(place.lat, place.lon).catch(() => null))?.bortle || null;
      await refreshLaunches(place);
      await refreshOutlook(place, w, bortle);
      await resyncAlerts(w);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
  });
}

export async function startBackgroundRefresh() {
  if (Platform.OS === 'web') return;
  try { await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: EVERY_MIN }); } catch { /* not allowed on this phone: launches still refresh */ }
}
