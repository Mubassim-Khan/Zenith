import type { Obj } from '@/hooks/tracker';
import type { Observer } from '@/lib/geo';
import type { Palette } from '@/theme';

export type MapStyle = 'minimal' | 'satellite' | 'hybrid';
export type LatLon = { latitude: number; longitude: number };

export type LiveMapProps = {
  observer: Observer | null;
  objects: Obj[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** where the selected object has been (aircraft trail, with altitude in ft) */
  history?: (LatLon & { altFt?: number })[];
  /** where the selected object is going (sat ground track / plane projection) */
  ahead?: LatLon[];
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
