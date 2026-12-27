/**
 * Light pollution at your location, estimated from NASA's night-lights picture of the Earth (VIIRS "Black Marble", cloud-free
 * composite). Sky glow comes from every light within ~100 km, falling off steeply with distance, so the estimate adds up the
 * brightness of the surrounding pixels weighted by 1/distance^2.5, then maps that to the Bortle scale (1 = pristine, 9 = inner city).
 *
 * It is an estimate: the picture is a few years old, cannot tell a pristine sky from a merely dark one (the first three Bortle
 * classes come out together), and is good to about ±1 class. It was checked against well-known places (see __tests__/smart.ts):
 * the big cities come out 9, Death Valley, the Sahara and Paranal come out 1–2. A value you set by hand always wins.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadTilePixels } from './tilePixels';

const Z = 7;
const N = 2 ** Z;
export const RADIUS_PX = 90; // ~100 km at 1.1 km per pixel
const FLOOR = 75; // the picture has a dim background even over empty desert: anything at or under this is "no light"
const KEY = 'zenith:lightpollution:v1';

export type LightPollution = { bortle: number; glow: number; lat: number; lon: number };

/** The sum that drives the estimate. `pixel(x, y)` gives 0..255 brightness at world-pixel coordinates; `kmPerPx` is the ground size of a pixel. */
export function skyGlow(pixel: (x: number, y: number) => number, cx: number, cy: number, kmPerPx: number): { glow: number; center: number } {
  let glow = 0;
  for (let dy = -RADIUS_PX; dy <= RADIUS_PX; dy++) {
    for (let dx = -RADIUS_PX; dx <= RADIUS_PX; dx++) {
      const r = Math.hypot(dx, dy);
      if (r > RADIUS_PX) continue;
      const b = pixel(cx + dx, cy + dy);
      if (b <= FLOOR) continue;
      glow += ((b - FLOOR) / (255 - FLOOR)) / Math.pow(r * kmPerPx + 2, 2.5);
    }
  }
  return { glow, center: pixel(cx, cy) };
}

/** Sky glow → Bortle class (calibrated on the reference places in the tests). */
export function bortleFromGlow(glow: number, center: number): number {
  if (glow >= 2.4 || (center >= 250 && glow >= 1.5)) return 9;
  if (glow >= 1.5) return 8;
  if (glow >= 0.6) return 7;
  if (glow >= 0.25) return 6;
  if (glow >= 0.12) return 5;
  if (glow >= 0.03) return 4;
  if (glow >= 0.008) return 3;
  return 2;
}

export const BORTLE_INFO: { label: string; limitMag: number; milkyWay: string }[] = [
  { label: '', limitMag: 0, milkyWay: '' },
  { label: 'Pristine dark sky', limitMag: 7.6, milkyWay: 'casts shadows' },
  { label: 'Truly dark sky', limitMag: 7.1, milkyWay: 'vivid' },
  { label: 'Rural sky', limitMag: 6.6, milkyWay: 'clear' },
  { label: 'Rural/suburban transition', limitMag: 6.2, milkyWay: 'visible' },
  { label: 'Suburban sky', limitMag: 5.6, milkyWay: 'faint' },
  { label: 'Bright suburban sky', limitMag: 5.1, milkyWay: 'only hints' },
  { label: 'Suburban/urban transition', limitMag: 4.6, milkyWay: 'not visible' },
  { label: 'City sky', limitMag: 4.3, milkyWay: 'not visible' },
  { label: 'Inner-city sky', limitMag: 4.0, milkyWay: 'not visible' },
];

const worldPx = (lat: number, lon: number): [number, number] => [
  ((lon + 180) / 360) * N * 256,
  ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * N * 256,
];

const tiles = new Map<string, Promise<Uint8Array | null>>();
const tileAt = (tx: number, ty: number) => {
  tx = ((tx % N) + N) % N;
  if (ty < 0 || ty >= N) return Promise.resolve(null);
  const k = `${tx}/${ty}`;
  let p = tiles.get(k);
  if (!p) {
    p = loadTilePixels(`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${Z}/${ty}/${tx}.png`);
    p.then((v) => { if (!v) tiles.delete(k); });
    tiles.set(k, p);
  }
  return p;
};

/** The night-lights picture around a place. `lum` is 0..255 brightness and `water` tells sea and lakes (one flat dark blue) from land. */
export async function nightLights(lat: number, lon: number, radiusPx: number) {
  const [wx, wy] = worldPx(lat, lon);
  const cx = Math.floor(wx), cy = Math.floor(wy);
  const x0 = Math.floor((cx - radiusPx) / 256), x1 = Math.floor((cx + radiusPx) / 256);
  const y0 = Math.floor((cy - radiusPx) / 256), y1 = Math.floor((cy + radiusPx) / 256);
  const got = new Map<string, Uint8Array | null>();
  const jobs: Promise<void>[] = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push(tileAt(tx, ty).then((v) => { got.set(`${tx}/${ty}`, v); }));
  await Promise.all(jobs);
  // the centre tile is essential; a missing neighbour just counts as dark (and as water, so nobody is sent there)
  if (!got.get(`${Math.floor(cx / 256)}/${Math.floor(cy / 256)}`)) return null;
  const at = (x: number, y: number): [Uint8Array, number] | null => {
    const t = got.get(`${Math.floor(x / 256)}/${Math.floor(y / 256)}`);
    return t ? [t, ((((y % 256) + 256) % 256) * 256 + (((x % 256) + 256) % 256)) * 4] : null;
  };
  return {
    cx, cy, kmPerPx: (156.54303 * Math.cos((lat * Math.PI) / 180)) / N,
    lum: (x: number, y: number) => { const p = at(x, y); return p ? Math.max(p[0][p[1]], p[0][p[1] + 1], p[0][p[1] + 2]) : 0; },
    water: (x: number, y: number) => { const p = at(x, y); return !p || (p[0][p[1]] + p[0][p[1] + 1] <= 10 && p[0][p[1] + 2] <= 16); },
  };
}

/** World pixel (the grid `nightLights` uses) back to latitude and longitude. */
export const pxToLatLon = (x: number, y: number) => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / (N * 256)))) * 180) / Math.PI,
  lon: ((x + 0.5) / (N * 256)) * 360 - 180,
});

let memo: LightPollution | null = null;
const near = (m: LightPollution, lat: number, lon: number) => Math.abs(m.lat - lat) < 0.1 && Math.abs(m.lon - lon) < 0.1;

/** Bortle estimate for a place (cached on the phone: the picture never changes, so it is only ever worked out once per place). */
export async function getLightPollution(lat: number, lon: number): Promise<LightPollution | null> {
  if (memo && near(memo, lat, lon)) return memo;
  try { const raw = await AsyncStorage.getItem(KEY); const s = raw ? (JSON.parse(raw) as LightPollution) : null; if (s && near(s, lat, lon)) { memo = s; return s; } } catch { /* none saved */ }

  const v = await nightLights(lat, lon, RADIUS_PX);
  if (!v) return null;
  const { glow, center } = skyGlow(v.lum, v.cx, v.cy, v.kmPerPx);
  const out: LightPollution = { bortle: bortleFromGlow(glow, center), glow: Math.round(glow * 1000) / 1000, lat, lon };
  memo = out;
  AsyncStorage.setItem(KEY, JSON.stringify(out)).catch(() => {});
  return out;
}
