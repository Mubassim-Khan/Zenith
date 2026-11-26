import type { Obj, UpcomingEvent } from '@/hooks/tracker';
import { PLANE_MAX_RANGE_KM, PLANE_MIN_EL } from './adsb';
import type { Window } from './astro';
import { fmtClock, fmtCountdown } from './format';
import { cardinal } from './geo';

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
export function verdict(o: Obj, darkness: 'day' | 'twilight' | 'night', minElev: number): { label: string; tone: 'good' | 'warn' | 'muted'; why: string } {
  if (o.el < 0) return { label: 'Below horizon', tone: 'muted', why: 'It’s on the far side of the Earth from you right now.' };
  if (o.kind === 'sat') {
    if (o.sunlit === false) return { label: 'In Earth’s shadow', tone: 'warn', why: 'No sunlight is reaching it, so there is nothing to reflect.' };
    if (darkness === 'day') return { label: 'Sky too bright', tone: 'warn', why: 'It’s overhead, but daylight drowns it out.' };
    if (o.el < Math.max(minElev, 5)) return { label: 'Low', tone: 'warn', why: 'Close to the horizon; haze and buildings may hide it.' };
    return { label: 'Visible now', tone: 'good', why: 'Sunlit against a dark sky. Look for a steady star gliding across.' };
  }
  if (o.el < PLANE_MIN_EL) return { label: 'Low', tone: 'warn', why: 'Close to the horizon and hard to pick out.' };
  if (o.rangeKm > PLANE_MAX_RANGE_KM) return { label: 'Distant', tone: 'warn', why: 'Over ~45 km away: a speck or a contrail at best.' };
  return { label: 'Visible now', tone: 'good', why: darkness === 'day' ? 'Look for a small bright shape, maybe trailing a contrail.' : 'Look for blinking navigation lights.' };
}

export const moveDirection = (fromAz: number, toAz: number) => `${cardinal(fromAz)} → ${cardinal(toAz)}`;
