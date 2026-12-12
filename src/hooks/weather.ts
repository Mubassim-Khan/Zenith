import { useCallback, useEffect, useState } from 'react';
import { getWeather, type Weather } from '@/lib/weather';
import { useTracker } from './tracker';

/** Tonight's cloud forecast for the observer's place. Refreshes every half hour and whenever the place changes. */
export function useWeather() {
  const { observer } = useTracker();
  const lat = observer?.lat, lon = observer?.lon;
  const [state, setState] = useState<{ w: Weather | null; loading: boolean }>({ w: null, loading: true });
  const load = useCallback((force: boolean) => {
    if (lat == null || lon == null) return Promise.resolve();
    return getWeather(lat, lon, force).then((w) => setState({ w, loading: false }));
  }, [lat, lon]);
  useEffect(() => {
    load(false);
    const h = setInterval(() => load(false), 30 * 60_000);
    return () => clearInterval(h);
  }, [load]);
  return { weather: state.w, loading: state.loading && !state.w, refresh: () => load(true) };
}
