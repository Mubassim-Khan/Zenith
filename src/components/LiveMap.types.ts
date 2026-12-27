import type { Obj } from '@/hooks/tracker';
import type { Observer } from '@/lib/geo';
import type { Palette } from '@/theme';
import type { MapState } from './map/mapHtml';

export type MapStyle = 'minimal' | 'satellite' | 'light';
export type Orbits = MapState['orbits'];
export const NO_ORBITS: Orbits = { t0: 0, dt: 1, ids: [], p: [] };
export type LatLon = { latitude: number; longitude: number };

export type LiveMapProps = {
  observer: Observer | null;
  objects: Obj[];
  /** satellites anywhere on Earth (Worldwide mode): two positions each, which the map glides between */
  orbits?: Orbits;
  /** draw the world as a globe */
  globe?: boolean;
  /** on screen now */
  live?: boolean;
  /** aircraft anywhere in the world (Worldwide mode); a lighter layer under the nearby ones */
  worldAir?: Obj[];
  scope: MapState['scope'];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** where the selected object has been (aircraft trail, with altitude in ft) */
  history?: (LatLon & { altFt?: number })[];
  /** where the selected object is going (sat ground track / plane projection) */
  ahead?: (LatLon & { altKm?: number })[];
  /** planned route of the selected aircraft (great circle origin to destination) */
  route?: { from: LatLon & { code: string }; to: LatLon & { code: string } } | null;
  /** `history` is the real flown track from take-off, so the map draws it instead of a straight line from the origin */
  flown?: boolean;
  style: MapStyle;
  c: Palette;
};

/** Flightradar-style altitude colour ramp for trails. */
export function altColor(ft: number) {
  if (ft < 2000) return '#E8D44D';
  if (ft < 10000) return '#9BD35A';
  if (ft < 20000) return '#4CC3A6';
  if (ft < 30000) return '#4C9BE8';
  if (ft < 38000) return '#8A6CE8';
  return '#D35AB8';
}

/** Props → the compact state the map page renders. */
export function toMapState(p: LiveMapProps): Omit<MapState, 'worldAir' | 'orbits'> {
  return {
    style: p.style,
    observer: p.observer ? { lat: p.observer.lat, lon: p.observer.lon } : null,
    scope: p.scope,
    globe: !!p.globe,
    live: p.live !== false,
    selSat: p.selectedId?.startsWith('sat-') ? p.selectedId : null,
    objects: p.objects.map((o) => ({ id: o.id, kind: o.kind, lat: +o.lat.toFixed(4), lon: +o.lon.toFixed(4), track: o.track ?? null, sel: o.id === p.selectedId })),
    history: (p.history ?? []).map((h) => ({ lat: h.latitude, lon: h.longitude, color: altColor(h.altFt ?? 0) })),
    ahead: (p.ahead ?? []).map((a) => ({ lat: +a.latitude.toFixed(3), lon: +a.longitude.toFixed(3), ...(a.altKm != null ? { alt: Math.round(a.altKm) } : null) })),
    route: p.route ? { from: { lat: p.route.from.latitude, lon: p.route.from.longitude, code: p.route.from.code }, to: { lat: p.route.to.latitude, lon: p.route.to.longitude, code: p.route.to.code }, flown: !!p.flown } : null,
    colors: { accent: p.c.accent, sat: p.c.sat, plane: p.c.plane, ahead: 'rgba(237,233,225,0.55)' },
  };
}

/**
 * The worldwide aircraft as JSON, built separately because it is large (~10,000 aircraft, ~300 kB): callers memoise it on
 * the array (which changes every ~10 s), not on every one-second render. The selected one is drawn with `objects` instead.
 */
export function worldAirJson(worldAir: Obj[] | undefined, selectedId: string | null): string {
  const rows: MapState['worldAir'] = (worldAir ?? []).filter((o) => o.id !== selectedId).map((o) => [o.id.slice(4), +o.lat.toFixed(2), +o.lon.toFixed(2), Math.round(o.track ?? 0)]);
  return JSON.stringify(rows);
}
