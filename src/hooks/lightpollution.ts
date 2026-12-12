import { useEffect, useState } from 'react';
import { getLightPollution } from '@/lib/lightpollution';
import { useSettings } from '@/store/settings';
import { useTracker } from './tracker';

/**
 * How dark the sky can get where you are, as a Bortle class (1 dark .. 9 inner city).
 * The value you set by hand (Sky → light pollution) wins; otherwise it is estimated from NASA's night-lights picture.
 */
export function useLightPollution(): { bortle: number | null; source: 'manual' | 'estimate' | null; loading: boolean } {
  const { observer } = useTracker();
  const s = useSettings();
  const lat = observer?.lat, lon = observer?.lon;
  const [est, setEst] = useState<{ key: string; bortle: number | null } | null>(null);
  const key = lat != null && lon != null ? `${lat.toFixed(1)},${lon.toFixed(1)}` : '';
  useEffect(() => {
    if (lat == null || lon == null) return;
    let dead = false;
    Promise.race([getLightPollution(lat, lon), new Promise<null>((r) => setTimeout(() => r(null), 15000))]).catch(() => null).then((r) => { if (!dead) setEst({ key, bortle: r?.bortle ?? null }); });
    return () => { dead = true; };
  }, [lat, lon, key]);
  if (s.sky.bortle > 0) return { bortle: s.sky.bortle, source: 'manual', loading: false };
  const mine = est && est.key === key ? est : null;
  return { bortle: mine?.bortle ?? null, source: mine?.bortle ? 'estimate' : null, loading: !!key && !mine };
}
