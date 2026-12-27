/**
 * Where everything is right now, second by second. Worked out only when a screen that shows it is open, once per tick however
 * many components ask, and only for satellites that could be above the horizon (see Sieve in lib/orbit).
 */
import { useContext } from 'react';
import { planeAt } from '@/lib/adsb';
import { KT_TO_KMH } from '@/lib/geo';
import { makeCtx, MIN_SUN_DEPRESSION, Sieve } from '@/lib/orbit';
import { useNow } from './clock';
import { LiveInputs, type LiveIn, type Obj } from './tracker';

export type Live = { now: number; objects: Obj[]; sun: { el: number; az: number }; darkness: 'day' | 'twilight' | 'night' };

let sieve: Sieve | null = null;
let last: { i: LiveIn; now: number; v: Live } | null = null;

export function liveAt(i: LiveIn, now: number): Live {
  if (last && last.i === i && last.now === now) return last.v;
  const v = compute(i, now);
  last = { i, now, v };
  return v;
}

function compute({ observer, sats, satTypes, feed, planesOn }: LiveIn, now: number): Live {
  if (!observer) return { now, objects: [], sun: { el: -90, az: 0 }, darkness: 'night' };
  const ctx = makeCtx(new Date(now), observer);
  if (!sieve?.fits(observer)) sieve = new Sieve(observer);
  const objects: Obj[] = sieve.looks(sats, ctx).map(({ s, l }) => ({
    kind: 'sat', id: `sat-${s.norad}`, name: s.name, sub: `${satTypes.get(s.norad) ?? 'Satellite'} · NORAD ${s.norad}`, type: satTypes.get(s.norad),
    az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600, lat: l.lat, lon: l.lon, sunlit: l.sunlit,
  }));
  if (planesOn) {
    for (const p of feed.planes) {
      const l = planeAt(p, feed.at, now, observer);
      if (!l || l.onGround) continue;
      const n = planeAt(p, feed.at, now + 5000, observer);
      objects.push({
        kind: 'air', id: `air-${l.id}`, name: l.call, sub: [l.type, l.reg].filter(Boolean).join(' · ') || 'Aircraft',
        az: l.az, el: l.el, rangeKm: l.rangeKm, altKm: l.altFt * 0.0003048, speedKmh: l.gsKt * KT_TO_KMH,
        lat: l.lat, lon: l.lon, track: l.track, vrFpm: l.vrFpm, type: l.type, reg: l.reg, next: n ? { az: n.az, el: n.el } : undefined,
      });
    }
  }
  return { now, objects, sun: { el: ctx.sunEl, az: ctx.sunAz }, darkness: ctx.sunEl <= MIN_SUN_DEPRESSION ? 'night' : ctx.sunEl < 0 ? 'twilight' : 'day' };
}

/** Everything in the sky above you, refreshed every second while this screen is showing. */
export function useLive(on = true): Live {
  const i = useContext(LiveInputs);
  return liveAt(i, useNow(1000, on));
}
