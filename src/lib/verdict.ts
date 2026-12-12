/** "Is tonight worth going out for?" — one honest answer from the dark, the Moon and the clouds. Pure, unit-tested. */
import type { Night } from './astro';
import { skyWord } from './weather';

export type Verdict = { level: 'go' | 'maybe' | 'skip'; title: string; reason: string };

/**
 * @param cloud average cloud % over the dark hours (null = no forecast)
 * @param bestTarget the best thing up tonight, if any (a bright satellite pass, a planet): it can rescue a bad dark-sky night
 * @param bortle light pollution where you are, 1 (pristine) .. 9 (inner city); null = unknown
 */
export function nightVerdict(n: Night, cloud: number | null, bestTarget?: string | null, bortle?: number | null): Verdict {
  const dark = n.darkScore;
  if (cloud != null && cloud >= 80) return { level: 'skip', title: 'Skip tonight', reason: `${skyWord(cloud)} (${cloud}% cloud): you would be looking at a ceiling.` };
  if (cloud != null && cloud >= 55) {
    return bestTarget
      ? { level: 'maybe', title: 'Maybe', reason: `${skyWord(cloud)} (${cloud}%). ${bestTarget} is the one to try for if it breaks.` }
      : { level: 'maybe', title: 'Maybe', reason: `${skyWord(cloud)} (${cloud}%): patchy gaps at best.` };
  }
  const clear = cloud == null ? '' : `${skyWord(cloud)}, `;
  // light pollution decides what the clear sky is worth: the Moon and the weather cannot help a sky the city has washed out
  if (bortle != null && bortle >= 7) {
    const city = bortle >= 9 ? 'inner-city' : bortle === 8 ? 'city' : 'bright suburban';
    return bestTarget
      ? { level: 'maybe', title: 'Bright things only', reason: `${clear}but ${city} light (Bortle ${bortle}) hides faint stars and the Milky Way. ${bestTarget} is bright enough to still show.` }
      : { level: 'skip', title: 'Not worth it here', reason: `${clear}but ${city} light (Bortle ${bortle}) washes out everything faint, and nothing bright is up. Drive somewhere darker for stars.` };
  }
  if (bortle != null && bortle >= 5) {
    if (dark >= 7) return { level: 'go', title: 'Go out', reason: `${clear}dark Moon, but suburban light (Bortle ${bortle}): the brighter stars and constellations show; the Milky Way only from darker ground.` };
    return { level: 'maybe', title: 'Decent', reason: `${clear}suburban light (Bortle ${bortle}) plus the Moon: planets, the Moon and bright stars only${bestTarget ? `; ${bestTarget} is up` : ''}.` };
  }
  if (dark >= 7) return { level: 'go', title: 'Go out', reason: `${clear}and a properly dark sky${bortle ? ` (Bortle ${bortle})` : ''}: faint stars and the Milky Way are on.` };
  if (bestTarget) return { level: 'go', title: 'Worth a look', reason: `${clear}the Moon washes out faint stars, but ${bestTarget} is up.` };
  if (dark >= 4) return { level: 'maybe', title: 'Decent', reason: `${clear}fine for planets and the Moon; faint things will struggle.` };
  return { level: 'maybe', title: 'Bright night', reason: `${clear}a bright Moon: best for the Moon itself, planets and satellites.` };
}
