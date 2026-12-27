/** "Is tonight worth it?" One honest answer from storms, clouds, the Moon and light pollution. Safety always wins. Pure, unit-tested. */
import type { Night } from './astro';
import { skyWord, type Spell, type Storm } from './weather';

export type Verdict = { level: 'go' | 'maybe' | 'skip'; title: string; reason: string };
export type Hazards = {
  storm?: Storm | null;
  /** the best clear stretch of the night, if any */
  spell?: Spell | null;
  /** when it gets dark (or now, if it already is): lets the title say "now" instead of a time */
  now?: number;
  clock?: (t: number) => string;
};

/**
 * @param cloud average cloud % over the dark hours (null = no forecast)
 * @param bestTarget the best thing up tonight, if any (a bright satellite pass, a planet): it can rescue a bad dark-sky night
 * @param bortle light pollution where you are, 1 (pristine) .. 9 (inner city); null = unknown
 */
export function nightVerdict(n: Night, cloud: number | null, bestTarget?: string | null, bortle?: number | null, hz: Hazards = {}): Verdict {
  const clock = hz.clock ?? ((t: number) => new Date(t).toISOString().slice(11, 16));
  const { storm, spell } = hz;
  if (storm?.risk === 'likely') {
    const after = spell && spell.from >= storm.to + 30 * 60e3 && spell.to - spell.from >= 3600e3 ? ` It may clear from ${clock(spell.from)}.` : '';
    return { level: 'skip', title: 'Stay in, storm risk', reason: `Thunderstorms are forecast ${clock(storm.from)}–${clock(storm.to)}. If you hear thunder, stay indoors until 30 minutes after the last of it.${after}` };
  }
  const v = base(n, cloud, bestTarget, bortle, hz, clock);
  if (storm) return { level: v.level === 'skip' ? 'skip' : 'maybe', title: v.level === 'skip' ? v.title : 'Storms possible', reason: `Storms could form ${clock(storm.from)}–${clock(storm.to)}. Go in if you hear thunder. ${v.reason}` };
  return v;
}

function base(n: Night, cloud: number | null, bestTarget: string | null | undefined, bortle: number | null | undefined, hz: Hazards, clock: (t: number) => string): Verdict {
  const dark = n.darkScore;
  const { spell } = hz;
  const long = !!spell && spell.to - spell.from >= 3600e3;
  // a cloudy night with a real gap in it is about the gap, not about the average
  if (cloud != null && cloud >= 55 && long) {
    const faint = bortle != null && bortle >= 7 ? 'Go for planets, the Moon and satellites.' : dark >= 7 ? 'It should be dark enough for faint stars.' : 'Good for bright stars and planets.';
    return { level: 'maybe', title: `Best ${clock(spell!.from)}–${clock(spell!.to)}`, reason: `Mostly cloudy tonight, but that stretch looks clear (${spell!.cloud}% cloud). ${bestTarget ? `Look for ${bestTarget}.` : faint}` };
  }
  if (cloud != null && cloud >= 80) return { level: 'skip', title: 'Skip tonight', reason: `${skyWord(cloud)} (${cloud}% cloud), so you would be looking at a ceiling.` };
  if (cloud != null && cloud >= 55) {
    return bestTarget
      ? { level: 'maybe', title: 'Maybe', reason: `${skyWord(cloud)} (${cloud}%). ${bestTarget} is the one to try for if it breaks.` }
      : { level: 'maybe', title: 'Maybe', reason: `${skyWord(cloud)} (${cloud}%), patchy gaps at best.` };
  }
  const clear = cloud == null ? '' : `${skyWord(cloud)}, `;
  const go = long && hz.now != null ? (spell!.from <= hz.now + 10 * 60e3 ? `Go out until ${clock(spell!.to)}` : `Go out at ${clock(spell!.from)}`) : 'Go out';
  // light pollution decides what the clear sky is worth: the Moon and the weather cannot help a sky the city has washed out
  if (bortle != null && bortle >= 7) {
    const city = bortle >= 9 ? 'inner-city' : bortle === 8 ? 'city' : 'bright suburban';
    return bestTarget
      ? { level: 'maybe', title: 'Bright things only', reason: `${clear}but ${city} light (Bortle ${bortle}) hides faint stars and the Milky Way. ${bestTarget} is bright enough to still show.` }
      : { level: 'skip', title: 'Not worth it here', reason: `${clear}but ${city} light (Bortle ${bortle}) washes out everything faint, and nothing bright is up. Drive somewhere darker for stars.` };
  }
  if (bortle != null && bortle >= 5) {
    if (dark >= 7) return { level: 'go', title: go, reason: `${clear}dark Moon, but suburban light (Bortle ${bortle}). The brighter stars and constellations show, the Milky Way only from darker ground.` };
    return { level: 'maybe', title: 'Decent', reason: `${clear}suburban light (Bortle ${bortle}) plus the Moon, so planets, the Moon and bright stars only${bestTarget ? `; ${bestTarget} is up` : ''}.` };
  }
  if (dark >= 7) return { level: 'go', title: go, reason: `${clear}and a properly dark sky${bortle ? ` (Bortle ${bortle})` : ''}, so faint stars and the Milky Way are on.` };
  if (bestTarget) return { level: 'go', title: 'Worth a look', reason: `${clear}the Moon washes out faint stars, but ${bestTarget} is up.` };
  if (dark >= 4) return { level: 'maybe', title: 'Decent', reason: `${clear}fine for planets and the Moon; faint things will struggle.` };
  return { level: 'maybe', title: 'Bright night', reason: `${clear}a bright Moon, best for the Moon itself, planets and satellites.` };
}
