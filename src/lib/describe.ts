import type { Obj, UpcomingEvent } from '@/hooks/tracker';
import { PLANE_MAX_RANGE_KM, PLANE_MIN_EL } from './adsb';
import type { Night, Window } from './astro';
import { fmtClock, fmtCountdown } from './format';
import { cardinal } from './geo';
import type { Outlook } from './weather';

const height = (el: number) => (el < 20 ? 'low' : el < 55 ? 'halfway up' : 'high');

/** "Rises in the NNE, peaks 29° up in the E, sets in the SE." */
export function describeEvent(e: UpcomingEvent) {
  if (e.kind === 'air') return `Comes into view ${height(e.startEl)} in the ${cardinal(e.startAz)}, closest toward the ${cardinal(e.peakAz)}, then heads ${cardinal(e.endAz)}.`;
  return `Rises in the ${cardinal(e.startAz)}, peaks ${Math.round(e.peakEl)}° up in the ${cardinal(e.peakAz)}, sets in the ${cardinal(e.endAz)}.`;
}

export function etaText(e: UpcomingEvent, now: number) {
  if (e.visibleNow || e.startT <= now) return e.endT > now ? `Visible now · ${fmtCountdown((e.endT - now) / 1000)} left` : 'Just passed';
  return `in ${fmtCountdown((e.startT - now) / 1000)}`;
}

export function describeWindow(w: Window, hour12: boolean) {
  const span = `${fmtClock(w.start, hour12)}–${fmtClock(w.end, hour12)}`;
  const when = w.when === 'all night' ? 'All night' : w.when === 'evening' ? 'Evening' : w.when === 'morning' ? 'Before dawn' : 'Late night';
  return `${when}, ${span} · highest ${Math.round(w.peakAlt)}° in the ${cardinal(w.peakAz)} at ${fmtClock(w.peakT, hour12)}`;
}

/** Plain-language "can I see it right now?" */
export function verdict(o: Obj, darkness: 'day' | 'twilight' | 'night', minElev: number, sky?: Outlook | null): { label: string; tone: 'good' | 'warn' | 'muted'; why: string } {
  if (o.el < 0) return { label: 'Below horizon', tone: 'muted', why: 'It’s on the far side of the Earth from you right now.' };
  if (o.kind === 'sat') {
    if (o.sunlit === false) return { label: 'In Earth’s shadow', tone: 'warn', why: 'No sunlight is reaching it, so there is nothing to reflect.' };
    if (darkness === 'day') return { label: 'Sky too bright', tone: 'warn', why: 'It’s overhead, but daylight drowns it out.' };
    if (o.el < Math.max(minElev, 5)) return { label: 'Low', tone: 'warn', why: 'Close to the horizon; haze and buildings may hide it.' };
    if (sky?.level === 'storm') return { label: 'Storm risk', tone: 'warn', why: 'It’s up there, but thunderstorms are forecast this hour: stay indoors.' };
    if (sky?.level === 'hidden') return { label: 'Likely clouded out', tone: 'warn', why: 'It’s up there and sunlit, but the forecast says cloud or fog is in the way.' };
    return { label: 'Visible now', tone: 'good', why: 'Sunlit against a dark sky. Look for a steady star gliding across.' };
  }
  if (o.el < PLANE_MIN_EL) return { label: 'Low', tone: 'warn', why: 'Close to the horizon and hard to pick out.' };
  if (o.rangeKm > PLANE_MAX_RANGE_KM) return { label: 'Distant', tone: 'warn', why: 'Over ~45 km away: a speck or a contrail at best.' };
  return { label: 'Visible now', tone: 'good', why: darkness === 'day' ? 'Look for a small bright shape, maybe trailing a contrail.' : 'Look for blinking navigation lights.' };
}

export const moveDirection = (fromAz: number, toAz: number) => `${cardinal(fromAz)} → ${cardinal(toAz)}`;

/** The night in one sentence: the Moon, then how good the dark will be. */
export function describeNight(n: Night, hour12: boolean, bortle?: number | null) {
  const moon = n.moonIllum > 0.75 ? `A bright ${n.moonName.toLowerCase()}` : n.moonIllum > 0.35 ? `A ${n.moonName.toLowerCase()}` : n.moonIllum > 0.05 ? `A thin ${n.moonName.toLowerCase()}` : 'No Moon';
  const sunrise = n.sunrise?.getTime() ?? Infinity, sunset = n.sunset?.getTime() ?? 0;
  const moonWhen = n.moonIllum <= 0.05 ? 'to spoil the dark'
    : n.moonrise && n.moonrise.getTime() > sunset && n.moonrise.getTime() < sunrise ? `rises at ${fmtClock(n.moonrise, hour12)}`
    : n.moonset && n.moonset.getTime() < sunrise && n.moonset.getTime() > sunset ? `sets at ${fmtClock(n.moonset, hour12)}`
    : 'is up for most of the night';
  const quality = bortle != null && bortle >= 7 ? 'city light hides faint stars, so planets, the Moon and satellites it is' : bortle != null && bortle >= 5 && n.darkScore >= 5 ? 'good for bright stars and planets from here' : n.darkScore >= 8 ? 'an excellent night for faint stars' : n.darkScore >= 5 ? 'a decent night once the Moon is low' : 'best for planets, the Moon and satellites';
  return `${moon} ${moonWhen}: ${quality}.`;
}
