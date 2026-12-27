import { useMemo } from 'react';
import { useNow } from './clock';
import { useTracker } from './tracker';
import { useWeather } from './weather';
import { useSettings } from '@/store/settings';

export type Issue = { key: string; level: 'warn' | 'info'; title: string; body: string; retry?: () => void };

/**
 * Everything that is not working, in one list, worst first, in plain words. The app keeps going on saved data when a feed
 * is down, so most of these are "still working, but…" rather than errors.
 */
export function useHealth(): Issue[] {
  const t = useTracker();
  const now = useNow(60_000);
  const s = useSettings();
  const { weather, refresh } = useWeather();
  return useMemo(() => {
    const out: Issue[] = [];
    const sats = t.satStatus === 'error' || !!t.satSync.note;
    const planes = s.planesOn && t.planeStatus === 'error';
    if (t.locStatus === 'denied') out.push({ key: 'loc', level: 'warn', title: 'No location', body: 'Allow location access, or enter your place by hand in Settings → Location.' });
    if (sats && planes) out.push({ key: 'offline', level: 'warn', title: 'You look offline', body: `Showing saved orbits${t.epochAgeH ? ` (${t.epochAgeH < 48 ? `${Math.round(t.epochAgeH)} h` : `${(t.epochAgeH / 24).toFixed(1)} days`} old)` : ''}. Satellites and the sky still work; aircraft and weather are paused.`, retry: t.refresh });
    else if (sats) out.push({ key: 'sats', level: 'warn', title: 'Using saved orbits', body: t.satSync.note ?? t.satError ?? 'The satellite download failed, so the copy on your phone is in use.', retry: t.refresh });
    else if (planes) out.push({ key: 'planes', level: 'info', title: 'Aircraft feed unavailable', body: t.planeError ? `${t.planeError}. Trying again shortly.` : 'Trying again shortly.', retry: t.refresh });
    if (t.epochAgeH > 96 && !sats) out.push({ key: 'old', level: 'warn', title: 'Orbit data is getting old', body: `${(t.epochAgeH / 24).toFixed(1)} days old, and satellite positions drift. Refresh when you are online.`, retry: t.refresh });
    if (weather?.stale) out.push({ key: 'wx', level: 'info', title: 'Old cloud forecast', body: `Saved ${Math.max(1, Math.round((now - weather.fetchedAt) / 3600e3))} h ago; it will update when you are back online.`, retry: refresh });
    return out;
  }, [t.satStatus, t.satSync.note, t.satError, t.planeStatus, t.planeError, t.locStatus, t.epochAgeH, now, t.refresh, s.planesOn, weather, refresh]);
}
