import { useMemo } from 'react';
import { planeAt } from '@/lib/adsb';
import { groundTrack, trajectory } from '@/lib/orbit';
import { useNow } from './clock';
import type { Obj } from './tracker';
import { useTracker } from './tracker';

type Ground = { latitude: number; longitude: number; altKm?: number }[];
/** Upcoming path of an object across the sky (and over the ground), refreshed every ~15 s. */
export function useTrail(o: Obj | undefined, seconds = 600) {
  const { observer, satDefs, rawPlanes, planeFetchedAt } = useTracker();
  const bucket = useNow(15_000) / 15000;
  return useMemo(() => {
    if (!o || !observer) return { sky: [], ground: [] as Ground };
    const t0 = bucket * 15000;
    if (o.kind === 'sat') {
      const def = satDefs.get(Number(o.id.slice(4)));
      if (!def) return { sky: [], ground: [] };
      return {
        sky: trajectory(def, t0, seconds, 15, observer),
        ground: groundTrack(def, t0, 5400, 60),
      };
    }
    const raw = rawPlanes.get(o.id.slice(4));
    if (!raw) return { sky: [], ground: [] };
    const sky: { az: number; el: number }[] = [];
    const ground: Ground = [];
    for (let s = 0; s <= Math.min(seconds, 420); s += 10) {
      const l = planeAt(raw, planeFetchedAt, t0 + s * 1000, observer);
      if (!l) continue;
      sky.push({ az: l.az, el: l.el });
      ground.push({ latitude: l.lat, longitude: l.lon });
    }
    return { sky, ground };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o?.id, bucket, observer?.lat, observer?.lon, satDefs, rawPlanes, planeFetchedAt]);
}
