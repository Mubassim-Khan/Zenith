/**
 * "Somewhere darker": the nearest places with a clearly darker sky than yours, from the same night-lights picture as the
 * light-pollution estimate. A quick pass over a shrunken copy of the picture finds candidates; the real estimate then checks
 * the winners, so the class shown is worked out exactly like the one for your own place. Water is never suggested.
 */
import { bearing, cardinal, distanceKm } from './geo';
import { bortleFromGlow, nightLights, pxToLatLon, RADIUS_PX, skyGlow } from './lightpollution';

export type DarkSite = { lat: number; lon: number; bortle: number; km: number; dir: string };
type Lights = NonNullable<Awaited<ReturnType<typeof nightLights>>>;

const SEARCH_KM = 150;
const CELL = 6; // the shrunken picture: 6 x 6 pixels become one (about 6.5 km at the equator)
const pause = () => new Promise<void>((r) => setTimeout(r, 0));


/** Pure search over a night-lights picture (unit-tested with synthetic ones). Nearest first, each at least one class darker than the last. */
export async function searchDarker(L: Lights, lat: number, lon: number, here: number, breathe: () => Promise<void> = pause): Promise<DarkSite[]> {
  const reach = Math.ceil(SEARCH_KM / L.kmPerPx / CELL), pad = Math.ceil(RADIUS_PX / CELL), R = reach + pad, W = 2 * R + 1;
  // 1. shrink: average light above the background in each cell
  const g = new Float32Array(W * W);
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      let sum = 0;
      for (let b = 1; b < CELL; b += 2) for (let a = 1; a < CELL; a += 2) sum += Math.max(0, L.lum(L.cx + i * CELL + a, L.cy + j * CELL + b) - 75);
      g[(j + R) * W + i + R] = sum / 9 / 180;
    }
    if (j % 8 === 0) await breathe();
  }
  // 2. rough glow at every land cell within reach
  const ker: [number, number][] = [];
  for (let j = -pad; j <= pad; j++) for (let i = -pad; i <= pad; i++) if (Math.hypot(i, j) <= pad) ker.push([j * W + i, (CELL * CELL) / Math.pow(Math.max(0.4, Math.hypot(i, j)) * CELL * L.kmPerPx + 2, 2.5)]);
  const cand: { x: number; y: number; d: number; glow: number }[] = [];
  for (let j = -reach; j <= reach; j++) {
    for (let i = -reach; i <= reach; i++) {
      const d = Math.hypot(i, j) * CELL * L.kmPerPx;
      const x = L.cx + i * CELL + 3, y = L.cy + j * CELL + 3;
      if (d > SEARCH_KM || d < 5 || L.water(x, y) || L.water(x + 2, y) || L.water(x - 2, y) || L.water(x, y + 2) || L.water(x, y - 2)) continue;
      const o = (j + R) * W + i + R;
      let glow = 0;
      for (const [k, w] of ker) glow += g[o + k] * w;
      cand.push({ x, y, d, glow });
    }
    if (j % 4 === 0) await breathe();
  }
  cand.sort((a, b) => a.d - b.d);
  // 3. walk outwards; check properly whatever looks darker than the best so far
  const out: DarkSite[] = [];
  let best = here, checks = 0;
  for (const c of cand) {
    if (best <= 2 || out.length >= 4 || checks >= 60) break;
    if (bortleFromGlow(c.glow * 0.8, 0) >= best) continue;
    checks++;
    const { glow, center } = skyGlow(L.lum, c.x, c.y, L.kmPerPx);
    if (checks % 4 === 0) await breathe();
    const bortle = bortleFromGlow(glow, center);
    if (bortle >= best) continue;
    const p = pxToLatLon(c.x, c.y);
    out.push({ ...p, bortle, km: Math.round(distanceKm(lat, lon, p.lat, p.lon)), dir: cardinal(bearing(lat, lon, p.lat, p.lon)) });
    best = bortle;
  }
  return out;
}

export async function findDarker(lat: number, lon: number, here: number): Promise<DarkSite[] | null> {
  const kmPerPx = 1.223 * Math.cos((lat * Math.PI) / 180);
  const L = await nightLights(lat, lon, Math.ceil(SEARCH_KM / kmPerPx) + RADIUS_PX);
  return L ? searchDarker(L, lat, lon, here) : null;
}
