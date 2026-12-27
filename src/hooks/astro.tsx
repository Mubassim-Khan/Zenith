import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  bodyPositions, eventsCalendar, nextReturn, nightFor, PLANETS, visibilityWindows,
  type AstroEvent, type BodyId, type BodyPos, type Night, type Window,
} from '@/lib/astro';
import { useNow } from './clock';
import { useTracker } from './tracker';

type AstroState = {
  bodies: BodyPos[];
  night: Night | null;
  /** next ~30 nights of visibility windows per planet / Moon */
  windows: Partial<Record<BodyId, Window[]>>;
  /** for bodies with no window in 30 nights: when they come back */
  returns: Partial<Record<BodyId, { window: Window | null; reason: string }>>;
  calendar: AstroEvent[];
  ready: boolean;
};

const Ctx = createContext<AstroState>({ bodies: [], night: null, windows: {}, returns: {}, calendar: [], ready: false });
export const useAstro = () => useContext(Ctx);
const STEP = 15_000;
const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

export function AstroProvider({ children }: { children: React.ReactNode }) {
  const { observer } = useTracker();
  const now = useNow(STEP);
  const [night, setNight] = useState<Night | null>(null);
  const [windows, setWindows] = useState<AstroState['windows']>({});
  const [returns, setReturns] = useState<AstroState['returns']>({});
  const [calendar, setCalendar] = useState<AstroEvent[]>([]);
  const [ready, setReady] = useState(false);

  // positions: the sky turns 0.25° a minute, so four times a minute is finer than a hand-held phone can point
  const bodies = useMemo(() => (observer ? bodyPositions(new Date(now), observer) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [now, observer?.lat, observer?.lon]);

  // heavier work: once per place and per day, in small chunks so the UI stays responsive
  // (a night belongs to the evening it began, so the day turns over at 6 am)
  const day = new Date(now - 6 * 3600e3).toDateString();
  const placeKey = observer ? `${observer.lat.toFixed(1)},${observer.lon.toFixed(1)}` : '';
  useEffect(() => {
    if (!observer) return;
    let dead = false;
    (async () => {
      const from = new Date();
      // before ~noon, "tonight" still means the coming evening; after midnight it's the current night
      const nightDate = new Date(from.getTime() - (from.getHours() < 6 ? 86400e3 : 0));
      setNight(nightFor(nightDate, observer));
      await yieldUI();
      const w: AstroState['windows'] = {};
      const r: AstroState['returns'] = {};
      for (const p of [...PLANETS.map((x) => x.id), 'moon' as BodyId]) {
        if (dead) return;
        w[p] = visibilityWindows(p, observer, nightDate, 30).filter((x) => x.end.getTime() > from.getTime());
        if (!w[p]!.length && p !== 'moon') r[p] = nextReturn(p, observer, from);
        await yieldUI();
      }
      if (dead) return;
      setWindows(w); setReturns(r);
      await yieldUI();
      if (dead) return;
      setCalendar(eventsCalendar(observer, from, 120));
      setReady(true);
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey, day]);

  const value = useMemo(() => ({ bodies, night, windows, returns, calendar, ready }), [bodies, night, windows, returns, calendar, ready]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
