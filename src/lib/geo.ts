export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;
export const KT_TO_KMH = 1.852;
export const FT_TO_KM = 0.0003048;
export const EARTH_R = 6371;

export type Observer = { lat: number; lon: number; altM: number };

export const wrap360 = (a: number) => ((a % 360) + 360) % 360;
export const wrap180 = (a: number) => ((a + 540) % 360) - 180;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const POINTS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const POINTS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const cardinal = (az: number) => POINTS16[Math.round(wrap360(az) / 22.5) % 16];
export const cardinal8 = (az: number) => POINTS8[Math.round(wrap360(az) / 45) % 8];

/** Point reached by travelling distKm along a great circle from (lat, lon) on a bearing. */
export function destination(lat: number, lon: number, bearingDeg: number, distKm: number) {
  const d = distKm / EARTH_R;
  const la = lat * D2R, lo = lon * D2R, th = bearingDeg * D2R;
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(th));
  const lo2 = lo + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return { lat: la2 * R2D, lon: wrap180(lo2 * R2D) };
}

/** Circular low-pass filter for compass headings (degrees). */
export function smoothAngle(prev: number, next: number, k: number) {
  return wrap360(prev + wrap180(next - prev) * k);
}

/** Great-circle distance in km. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const p1 = lat1 * D2R, p2 = lat2 * D2R, dp = p2 - p1, dl = (lon2 - lon1) * D2R;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Compass direction to set out in from the first place to reach the second. */
export const bearing = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const D = Math.PI / 180, dl = (lon2 - lon1) * D, a = lat1 * D, b = lat2 * D;
  return (Math.atan2(Math.sin(dl) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)) / D + 360) % 360;
};
