/**
 * The light index: the faintest star you could see right now, from everything that brightens or veils the sky together
 * (light pollution, the Sun below the horizon, the Moon, haze). One number replaces a "dark-sky score" that only knew the Moon.
 *
 * Sky brightness is added up as light (not as magnitudes), then turned into a naked-eye limit:
 *  - light pollution: typical zenith brightness of each Bortle class
 *  - twilight: Patat (2006), V band, fitted for a Sun 5 to 18 degrees down
 *  - Moon: a full Moon high up gives about 18 mag/arcsec2; its phase dims it as in Krisciunas & Schaefer (1991)
 * It is an estimate, good to roughly half a magnitude. Clouds are not included: they hide things instead of dimming them.
 */
import { BORTLE_INFO } from './lightpollution';

const BORTLE_SB = [21.9, 22, 21.9, 21.6, 21.0, 20.0, 19.2, 18.7, 18.2, 17.8];
const D = Math.PI / 180;
const light = (mpsas: number) => 10 ** (-0.4 * mpsas);
const eye = (mpsas: number) => 7.93 - 5 * Math.log10(10 ** (4.316 - mpsas / 5) + 1);

export type SkyInputs = { bortle: number | null; sunAlt: number; moonAlt: number; /** 0..1 */ moonIllum: number; aod?: number | null };

export function skyBrightness({ bortle, sunAlt, moonAlt, moonIllum }: SkyInputs): number {
  let sum = light(BORTLE_SB[bortle ?? 4]);
  if (sunAlt > -18) {
    const p = -sunAlt - 5;
    sum += light(p > 0 ? 11.84 + 1.518 * p - 0.057 * p * p : Math.max(4, 11.84 + 1.518 * p));
  }
  if (moonAlt > 0 && moonIllum > 0.01) {
    const phase = Math.acos(Math.max(-1, Math.min(1, 2 * moonIllum - 1))) / D; // 0 = full
    const dim = 0.026 * phase + 4e-9 * phase ** 4;
    sum += light(18 + dim) * (0.25 + 0.75 * Math.sin(moonAlt * D)) * Math.min(1, moonAlt / 5);
  }
  return -2.5 * Math.log10(sum);
}

/** Faintest naked-eye magnitude. With no Sun, Moon or haze it is exactly the Bortle class's own limit. */
export function faintestStar(i: SkyInputs): number {
  const b = i.bortle ?? 4;
  const lost = eye(BORTLE_SB[b]) - eye(skyBrightness(i));
  const haze = Math.max(0, (i.aod ?? 0) - 0.1) * 1.086;
  return Math.round((BORTLE_INFO[b].limitMag - lost - haze) * 10) / 10;
}

/** What that number means, in words. */
export function lightWord(mag: number): { title: string; see: string } {
  if (mag >= 6.3) return { title: 'Very dark', see: 'the Milky Way and thousands of stars' };
  if (mag >= 5.4) return { title: 'Dark', see: 'hints of the Milky Way and the fainter constellations' };
  if (mag >= 4.4) return { title: 'Moderate', see: 'the main constellations' };
  if (mag >= 3) return { title: 'Bright', see: 'the brightest constellations and planets' };
  if (mag >= 0.5) return { title: 'Very bright', see: 'only the brightest stars and planets' };
  return { title: 'Daylight', see: 'the Moon, and little else' };
}
