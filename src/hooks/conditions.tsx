import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { altitudeSeriesBody, bodyMeta, type AstroEvent } from '@/lib/astro';
import { auroraChance, auroraPossible, getKp, type Aurora, type KpSlot } from '@/lib/aurora';
import { tonightOutlook, type TonightOutlook } from '@/lib/outlook';
import { faintestStar } from '@/lib/skylight';
import { clarity, cloudAt, hourAt, outlookAt, stormRisk, type Outlook, type Risk, type Weather } from '@/lib/weather';
import { nextGood, planDays, planNight, toLite, worthSeeing, type Pick, type Plan } from '@/lib/pick';
import { extras } from '@/lib/happenings';
import { useSpace } from '@/store/space';
import { useSettings } from '@/store/settings';
import { useAstro } from './astro';
import { useNow } from './clock';
import { useLightPollution } from './lightpollution';
import { useTracker, type UpcomingEvent } from './tracker';
import { useWeather } from './weather';

/** Something worth going out for tonight. */
export type Best = { key: string; name: string; score: number; sky: Outlook | null } & (
  | { kind: 'body'; id: string }
  | { kind: 'pass'; event: UpcomingEvent }
  | { kind: 'event'; event: AstroEvent });

/** One half hour of the night, for the timeline. */
export type NightSlot = { t: number; sunAlt: number; moonAlt: number; mag: number; cloud: number | null; storm: Risk };

type Conditions = {
  weather: Weather | null; refreshWeather: () => void;
  bortle: number | null; bortleSource: 'manual' | 'estimate' | null; bortleLoading: boolean;
  /** faintest star visible right now (ignoring cloud) */
  faintest: number | null;
  slots: NightSlot[];
  outlook: TonightOutlook | null;
  best: Best[];
  /** tonight's one thing, and the rest in short (see lib/pick) */
  plan: Plan | null;
  /** when tonight has nothing to offer: the next night that does */
  nextUp: Pick | null;
  aurora: Aurora | null;
};

const Ctx = createContext<Conditions>({ weather: null, refreshWeather: () => {}, bortle: null, bortleSource: null, bortleLoading: true, faintest: null, slots: [], outlook: null, best: [], plan: null, nextUp: null, aurora: null });
/** Everything about "what is it like out there tonight", worked out once and shared by every screen. */
export const useConditions = () => useContext(Ctx);

const HALF = 30 * 60e3;

export function ConditionsProvider({ children }: { children: React.ReactNode }) {
  const t = useTracker();
  const a = useAstro();
  const s = useSettings();
  const { weather, refresh } = useWeather();
  const lp = useLightPollution();
  const { bortle } = lp;
  const n = a.night, o = t.observer;
  // nothing here changes faster than a minute
  const minute = useNow(60_000);

  const faintest = useMemo(() => {
    const sun = a.bodies.find((b) => b.id === 'sun'), moon = a.bodies.find((b) => b.id === 'moon');
    return sun && moon ? faintestStar({ bortle, sunAlt: sun.alt, moonAlt: moon.alt, moonIllum: moon.illum, aod: hourAt(weather, minute)?.aod }) : null;
  }, [a.bodies, bortle, weather, minute]);

  const slots = useMemo(() => {
    if (!n?.sunset || !n.sunrise || !o) return [];
    const from = new Date(Math.floor(n.sunset.getTime() / HALF) * HALF), to = new Date(Math.ceil(n.sunrise.getTime() / HALF) * HALF);
    const sun = altitudeSeriesBody('sun', o, from, to, 30), moon = altitudeSeriesBody('moon', o, from, to, 30);
    return sun.map((x, i): NightSlot => {
      const h = hourAt(weather, x.t), moonAlt = moon[i]?.alt ?? -10;
      return { t: x.t, sunAlt: x.alt, moonAlt, mag: faintestStar({ bortle, sunAlt: x.alt, moonAlt, moonIllum: n.moonIllum, aod: h?.aod }), cloud: h?.cloud ?? null, storm: h ? stormRisk(h) : 'none' };
    });
  }, [n, o, weather, bortle]);

  const best = useMemo(() => {
    const noon = new Date(minute); noon.setDate(noon.getDate() + (noon.getHours() >= 6 ? 1 : 0)); noon.setHours(12, 0, 0, 0);
    const end = noon.getTime(), out: Best[] = [];
    for (const [id, ws] of Object.entries(a.windows)) {
      const w = ws?.find((x) => x.end.getTime() > minute && x.start.getTime() < end), meta = bodyMeta(id)!;
      if (!w || (!meta.nakedEye && id !== 'moon')) continue;
      const at = Math.max(w.peakT.getTime(), minute);
      out.push({ kind: 'body', id, key: id, name: meta.name, score: (10 - w.mag + w.peakAlt / 30) * clarity(cloudAt(weather, at)), sky: outlookAt(weather, at) });
    }
    for (const e of t.events.filter((x) => x.kind === 'sat' && x.visibility === 'visible' && x.startT < end).slice(0, 6)) {
      out.push({ kind: 'pass', event: e, key: e.key, name: e.name, score: (6 + e.peakEl / 20) * clarity(cloudAt(weather, e.peakT)), sky: outlookAt(weather, e.peakT) });
    }
    for (const e of a.calendar.filter((x) => (x.kind === 'meteor' ? Math.abs(x.date.getTime() - minute) < 2 * 86400e3 // a shower lasts several nights around its peak
      : (x.kind === 'conjunction' || x.kind === 'eclipse') && x.date.getTime() > minute - 6 * 3600e3 && x.date.getTime() < end))) {
      out.push({ kind: 'event', event: e, key: e.id, name: e.title, score: 9, sky: null });
    }
    // at most three passes, so a busy evening does not push out the planets
    let passes = 0;
    return out.sort((x, y) => y.score - x.score).filter((x) => x.kind !== 'pass' || passes++ < 3).slice(0, 7);
  }, [a.windows, a.calendar, t.events, minute, weather]);

  const five = Math.floor(minute / 300e3) * 300e3;
  const lite = useMemo(() => t.passes.filter(worthSeeing).map(toLite), [t.passes]);
  const space = useSpace();
  const extra = useMemo(() => (o ? extras(space.launches.list, space.transits.list, o) : []), [space, o]);
  const plan = useMemo(() => (n && o && a.ready && t.passProgress >= 1 ? planNight(n, { observer: o, windows: a.windows, events: a.calendar, passes: lite, weather, now: five, bortle, extra }) : null),
    [n, o, a.ready, a.windows, a.calendar, t.passProgress, lite, weather, five, bortle, extra]);
  const empty = !!plan && !plan.main, dayOf = plan?.to;
  const nextUp = useMemo(() => (empty && o && dayOf ? nextGood(planDays(o, weather, lite, dayOf - 6 * 3600e3, 4, bortle, extra), dayOf) : null), [empty, o, dayOf, weather, lite, bortle, extra]);

  const top = ((plan?.main?.kind === 'body' || plan?.main?.kind === 'pass') && plan?.main?.name) || (best.find((b) => b.score >= 7 && b.kind !== 'event')?.name.replace(/^Moon$/, 'The Moon') ?? null);
  const outlook = useMemo(() => (n && !lp.loading ? tonightOutlook(n, weather, { now: minute, bortle, best: top, hour12: s.hour12, imperial: s.units === 'imperial' }) : null),
    [n, lp.loading, weather, minute, bortle, top, s.hour12, s.units]);

  // the lights: NOAA is only asked where they could ever appear
  const can = !!o && auroraPossible(o.lat, o.lon);
  const [kp, setKp] = useState<KpSlot[]>([]);
  const threeHours = Math.floor(minute / (3 * 3600e3));
  useEffect(() => {
    if (!can) return;
    let dead = false;
    getKp().then((v) => { if (!dead) setKp(v); });
    return () => { dead = true; };
  }, [can, threeHours]);
  const aurora = useMemo(() => {
    const from = (n?.nauticalDusk ?? n?.sunset)?.getTime(), to = (n?.nauticalDawn ?? n?.sunrise)?.getTime();
    return can && o && from && to && to > minute ? auroraChance(kp, o.lat, o.lon, Math.max(from, minute), to) : null;
  }, [can, o, kp, n, minute]);

  const value = useMemo<Conditions>(() => ({
    weather, refreshWeather: refresh, bortle, bortleSource: lp.source, bortleLoading: lp.loading, faintest, slots, outlook, best, plan, nextUp, aurora,
  }), [weather, refresh, bortle, lp.source, lp.loading, faintest, slots, outlook, best, plan, nextUp, aurora]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
