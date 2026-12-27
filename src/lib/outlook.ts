/**
 * Tonight in one object: the verdict and what it rests on. The Tonight screen, the observing screen, the widget and the
 * background refresh all use this, so they can never disagree. Pure.
 */
import type { Night } from './astro';
import { fmtClock } from './format';
import { nightVerdict, type Verdict } from './verdict';
import { bestSpell, cloudBetween, nextClear, nightAdvice, skyWord, stormBetween, type Advice, type Spell, type Storm, type Weather } from './weather';

export type TonightOutlook = {
  /** the hours this is about: from dusk (or now) to dawn */
  from: number; to: number;
  cloud: number | null; storm: Storm | null; spell: Spell | null; clearAt: number | null; advice: Advice[]; verdict: Verdict;
};

export function tonightOutlook(n: Night, w: Weather | null, o: { now: number; bortle: number | null; best: string | null; hour12: boolean; imperial: boolean }): TonightOutlook | null {
  const dusk = (n.astroDusk ?? n.nauticalDusk ?? n.sunset)?.getTime(), dawn = (n.astroDawn ?? n.nauticalDawn ?? n.sunrise)?.getTime();
  if (!dusk || !dawn || dawn <= o.now) return null;
  const from = Math.max(dusk, o.now), clock = (t: number) => fmtClock(t, o.hour12);
  const cloud = cloudBetween(w, from, dawn);
  // storms count from sunset: people are already outside at dusk
  const storm = stormBetween(w, Math.max(n.sunset?.getTime() ?? dusk, o.now), dawn);
  const spell = bestSpell(w, from, dawn);
  return {
    from, to: dawn, cloud, storm, spell,
    clearAt: cloud != null && cloud >= 55 ? nextClear(w, from, dawn) : null,
    // nobody stays out until dawn: advise on the clear stretch, or the first few dark hours
    advice: nightAdvice(w, spell?.from ?? from, Math.min(spell?.to ?? dawn, (spell?.from ?? from) + 5 * 3600e3), { clock, imperial: o.imperial, now: o.now }),
    verdict: nightVerdict(n, cloud, o.best, o.bortle, { storm, spell, now: o.now, clock }),
  };
}

/** The conditions in a few words, for the widget. */
export function outlookLine(n: Night, o: TonightOutlook, hour12: boolean): string {
  return [o.cloud != null ? skyWord(o.cloud) : null, n.astroDusk ? `truly dark ${fmtClock(n.astroDusk, hour12)}` : 'never fully dark'].filter(Boolean).join(' · ');
}
