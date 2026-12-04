import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { fetchWorldPlanes, openSkyBlockedUntil, WORLD_MIN_MS, worldPlanesCached, type PlaneFeed } from '@/lib/adsb';

export type WorldPlanesState = {
  feed: PlaneFeed | null;
  status: 'off' | 'loading' | 'ok' | 'limited' | 'error';
  /** when status is 'limited': when OpenSky's free daily allowance lets us ask again */
  until?: number;
};

/**
 * Every aircraft in the world, refreshed every ~90 s, but only while `on` (the Live map is on screen, in Worldwide mode,
 * with aircraft shown) and the app is in the foreground: each download spends 4 of OpenSky's 400 free daily credits.
 */
export function useWorldPlanes(on: boolean): WorldPlanesState {
  const [st, setSt] = useState<WorldPlanesState>(() => ({ feed: worldPlanesCached(), status: 'off' }));
  useEffect(() => {
    if (!on) return;
    let dead = false;
    const load = () => {
      if (AppState.currentState !== 'active') return;
      const until = openSkyBlockedUntil();
      if (until) { setSt((p) => ({ ...p, status: 'limited', until })); return; }
      setSt((p) => ({ ...p, status: p.feed ? p.status : 'loading' }));
      fetchWorldPlanes()
        .then((feed) => { if (!dead) setSt({ feed, status: 'ok' }); })
        .catch(() => {
          if (dead) return;
          const u = openSkyBlockedUntil();
          setSt((p) => ({ ...p, status: u ? 'limited' : 'error', until: u || undefined }));
        });
    };
    const first = setTimeout(load, 0);
    const h = setInterval(load, WORLD_MIN_MS);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') load(); });
    return () => { dead = true; clearTimeout(first); clearInterval(h); sub.remove(); };
  }, [on]);
  return on ? st : { ...st, status: 'off' };
}
