/**
 * Earth from above: satellite imagery layers and the facts about them (when each image was taken).
 *  - Detail: Esri World Imagery, sub-metre aerial/satellite photos (streets, buildings). Not live: each area is a mosaic of
 *    the best recent cloud-free photo, often months to a few years old. Its capture date comes from Esri's metadata service.
 *  - Today: NASA GIBS, VIIRS on NOAA-20, true colour, one global picture per day (~375 m per pixel).
 *  - Live clouds / Infrared: NASA GIBS, geostationary weather satellites every 10 minutes: GOES-East (Americas, Atlantic),
 *    GOES-West (Pacific) and Himawari-9 (East Asia, Australia, western Pacific). Infrared works by night too, best for storms.
 *  - Night lights: NASA GIBS, VIIRS NOAA-20 day/night band, last night's lights and moonlit clouds.
 * GIBS publishes, per layer, the times it has (DescribeDomains); the newest one is what we show.
 * Active tropical cyclones come from GDACS (UN / EU JRC), places from Photon (komoot, OpenStreetMap data).
 */

export type EarthLayerId = 'detail' | 'today' | 'live' | 'infrared' | 'night';
export type Cadence = 'photo' | 'daily' | 'live';

/** One raster tile source for the map page. */
export type TileSpec = { id: string; url: string; maxzoom: number; opacity?: number; attribution: string };

type GibsLayer = { layer: string; tms: string; ext: 'jpg' | 'png'; maxzoom: number; sat?: string };

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const GIBS_ATTR = 'Imagery: <a href="https://earthdata.nasa.gov/gibs">NASA GIBS</a> / ESDIS';

export const DAILY_TRUE: GibsLayer = { layer: 'VIIRS_NOAA20_CorrectedReflectance_TrueColor', tms: 'GoogleMapsCompatible_Level9', ext: 'jpg', maxzoom: 9, sat: 'NOAA-20 (VIIRS)' };
export const NIGHT: GibsLayer = { layer: 'VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance', tms: 'GoogleMapsCompatible_Level8', ext: 'png', maxzoom: 8, sat: 'NOAA-20 (VIIRS day/night band)' };
const BLUE_MARBLE = `${GIBS}/BlueMarble_NextGeneration/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`;

/** geostationary satellites: colour by day ("GeoColor"; Himawari only has a visible band in GIBS), and clean infrared */
export const GEO: { id: string; name: string; region: string; lon: number; nightIr?: boolean; visible: GibsLayer; infrared: GibsLayer }[] = [
  // Himawari has only a plain visible band in GIBS, which is black at night: there it switches to infrared (see geoLayerFor)
  { id: 'himawari', name: 'Himawari-9', region: 'East Asia, Australia, W. Pacific', lon: 140.7, nightIr: true,
    visible: { layer: 'Himawari_AHI_Band3_Red_Visible_1km', tms: 'GoogleMapsCompatible_Level7', ext: 'png', maxzoom: 7 },
    infrared: { layer: 'Himawari_AHI_Band13_Clean_Infrared', tms: 'GoogleMapsCompatible_Level6', ext: 'png', maxzoom: 6 } },
  { id: 'goes-west', name: 'GOES-West', region: 'Pacific, western Americas', lon: -137.2,
    visible: { layer: 'GOES-West_ABI_GeoColor', tms: 'GoogleMapsCompatible_Level7', ext: 'png', maxzoom: 7 },
    infrared: { layer: 'GOES-West_ABI_Band13_Clean_Infrared', tms: 'GoogleMapsCompatible_Level6', ext: 'png', maxzoom: 6 } },
  { id: 'goes-east', name: 'GOES-East', region: 'Americas, Atlantic', lon: -75.2,
    visible: { layer: 'GOES-East_ABI_GeoColor', tms: 'GoogleMapsCompatible_Level7', ext: 'png', maxzoom: 7 },
    infrared: { layer: 'GOES-East_ABI_Band13_Clean_Infrared', tms: 'GoogleMapsCompatible_Level6', ext: 'png', maxzoom: 6 } },
];

export const EARTH_LAYERS: { id: EarthLayerId; label: string; icon: string; cadence: Cadence; blurb: string }[] = [
  { id: 'detail', label: 'Detail', icon: 'business-outline', cadence: 'photo', blurb: 'Sharpest photos: streets, buildings, mountains. Months to a few years old.' },
  { id: 'today', label: 'Daily', icon: 'earth-outline', cadence: 'daily', blurb: 'The whole planet in true colour, a new picture every day (NOAA-20).' },
  { id: 'live', label: 'Live clouds', icon: 'cloudy-outline', cadence: 'live', blurb: 'Weather satellites, a new picture every 10 minutes (daylight side).' },
  { id: 'infrared', label: 'Storms (IR)', icon: 'thunderstorm-outline', cadence: 'live', blurb: 'Cloud-top temperature, day and night: the coldest, brightest tops are the strongest storms.' },
  { id: 'night', label: 'Night lights', icon: 'moon-outline', cadence: 'daily', blurb: 'Cities, fires and moonlit clouds from last night (NOAA-20 day/night band).' },
];

export const layerMeta = (id: EarthLayerId) => EARTH_LAYERS.find((l) => l.id === id)!;

/** Is it night under a geostationary satellite at this time? (local solar time at its longitude outside 07–17 h) */
export function nightAt(lon: number, atMs: number) {
  const d = new Date(atMs);
  const solar = (((d.getUTCHours() + d.getUTCMinutes() / 60 + lon / 15) % 24) + 24) % 24;
  return solar < 7 || solar >= 17;
}

/** Which of a geostationary satellite's layers the "live" view uses at a given time. */
export function geoLayerFor(g: typeof GEO[number], mode: 'live' | 'infrared', atMs: number): GibsLayer {
  if (mode === 'infrared') return g.infrared;
  return g.nightIr && nightAt(g.lon, atMs) ? g.infrared : g.visible;
}

const gibsUrl = (g: GibsLayer, time: string) => `${GIBS}/${g.layer}/default/${time}/${g.tms}/{z}/{y}/{x}.${g.ext}`;

export const ESRI_IMAGERY = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const ESRI_LABELS = 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const ESRI_ATTR = 'Imagery: Esri, Vantor, Maxar, Earthstar Geographics and the GIS user community';

/** times: GIBS layer name → the time to show (ISO date for daily, ISO minute for live). Missing = layer not available. */
export function tilesFor(id: EarthLayerId, times: Record<string, string | undefined>, labels: boolean, now = Date.now()): TileSpec[] {
  const out: TileSpec[] = [];
  const daily = times[DAILY_TRUE.layer];
  if (id === 'detail') {
    out.push({ id: 'esri', url: ESRI_IMAGERY, maxzoom: 19, attribution: ESRI_ATTR });
  } else if (id === 'today') {
    if (daily) out.push({ id: 'viirs', url: gibsUrl(DAILY_TRUE, daily), maxzoom: DAILY_TRUE.maxzoom, attribution: GIBS_ATTR });
  } else if (id === 'night') {
    const t = times[NIGHT.layer];
    if (t) out.push({ id: 'dnb', url: gibsUrl(NIGHT, t), maxzoom: NIGHT.maxzoom, attribution: GIBS_ATTR });
  } else {
    // under the live disks: yesterday's daily picture (visible) or the Blue Marble (infrared), so uncovered regions are not empty
    if (id === 'live' && daily) out.push({ id: 'under', url: gibsUrl(DAILY_TRUE, daily), maxzoom: DAILY_TRUE.maxzoom, attribution: GIBS_ATTR });
    else out.push({ id: 'under', url: BLUE_MARBLE, maxzoom: 8, opacity: 0.85, attribution: GIBS_ATTR });
    for (const g of GEO) {
      const vis = times[g.visible.layer];
      const l = geoLayerFor(g, id, vis ? Date.parse(vis) : now);
      const t = times[l.layer];
      if (t) out.push({ id: g.id, url: gibsUrl(l, t), maxzoom: l.maxzoom, attribution: GIBS_ATTR });
    }
  }
  if (labels) {
    out.push({ id: 'labels', url: ESRI_LABELS, maxzoom: 19, attribution: 'Labels: Esri' });
  }
  return out;
}

/** The GIBS layers whose newest time a view needs. */
export function layersNeeded(id: EarthLayerId): GibsLayer[] {
  if (id === 'today') return [DAILY_TRUE];
  if (id === 'night') return [NIGHT];
  if (id === 'live') return [DAILY_TRUE, ...GEO.map((g) => g.visible), ...GEO.filter((g) => g.nightIr).map((g) => g.infrared)];
  if (id === 'infrared') return GEO.map((g) => g.infrared);
  return [];
}

// ---------------------------------------------------------------- newest available time per layer

/**
 * Newest time in a GIBS DescribeDomains answer. The domain lists ranges "start/end/period" separated by commas, e.g.
 * "2026-12-01/2026-12-02T14:40:00Z/PT10M,2026-12-02T15:00:00Z/2026-12-03T16:50:00Z/PT10M"; the newest is the latest end.
 */
export function parseLatest(xml: string): string | null {
  const dom = xml.match(/<Domain>([^<]+)<\/Domain>/)?.[1];
  if (!dom) return null;
  let best: string | null = null;
  for (const range of dom.split(',')) {
    const parts = range.trim().split('/');
    const end = parts.length >= 2 ? parts[1] : parts[0];
    if (end && (!best || Date.parse(end) > Date.parse(best))) best = end;
  }
  return best;
}

const isDaily = (g: GibsLayer) => g.tms.endsWith('Level9') || g.layer.includes('DayNight');
const ymd = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const latestCache = new Map<string, { at: number; v: string | null }>();

/** Newest time GIBS has for a layer (cached 5 min for live layers, 1 h for daily ones). */
export async function latestTime(g: GibsLayer, now = Date.now()): Promise<string | null> {
  const ttl = isDaily(g) ? 3600_000 : 300_000;
  const hit = latestCache.get(g.layer);
  if (hit && now - hit.at < ttl) return hit.v;
  const from = ymd(now - (isDaily(g) ? 20 : 2) * 864e5);
  const url = `${GIBS}/1.0.0/${g.layer}/default/${g.tms}/all/${from}--${ymd(now + 864e5)}.xml`;
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(`GIBS ${res.status}`);
    let v = parseLatest(await res.text());
    if (v && isDaily(g)) v = v.slice(0, 10);
    else if (v) v = new Date(Date.parse(v)).toISOString().replace('.000Z', 'Z');
    latestCache.set(g.layer, { at: now, v });
    return v;
  } finally { clearTimeout(to); }
}

/**
 * Step a time back from the newest one: daily layers by whole days, live layers by `step` minutes (snapped to the 10-minute
 * slots the satellites publish on). Never later than `latest`.
 */
export function stepTime(latest: string, back: number, cadence: Cadence, stepMin = 60): string {
  if (cadence === 'daily') return ymd(Date.parse(`${latest}T00:00:00Z`) - back * 864e5);
  const t = Date.parse(latest) - back * stepMin * 60_000;
  const snapped = Math.floor(t / 600_000) * 600_000;
  return new Date(snapped).toISOString().replace('.000Z', 'Z');
}

/** "today" / "yesterday" / "3 days ago" / "25 min ago" / "2 h 10 min ago" / "1.4 years ago" */
export function ageText(whenMs: number, now = Date.now()) {
  const m = Math.round((now - whenMs) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) { const h = Math.floor(m / 60); return `${h} h${m % 60 ? ` ${m % 60} min` : ''} ago`; }
  const d = Math.round(m / 1440);
  if (d === 1) return 'yesterday';
  if (d < 60) return `${d} days ago`;
  if (d < 730) return `${Math.round(d / 30.4)} months ago`;
  return `${(d / 365.25).toFixed(1)} years ago`;
}

// ---------------------------------------------------------------- Detail layer: when was this photo taken?
export type PhotoInfo = { date: string | null; resolutionM: number | null; source: string | null; provider: string | null };

/** Parse Esri World Imagery's identify answer: the finest-resolution layer that covers the point wins. */
export function parsePhotoInfo(json: any): PhotoInfo | null {
  const rs: any[] = Array.isArray(json?.results) ? json.results : [];
  const rows = rs.map((r) => r?.attributes ?? {}).map((a) => {
    const raw = String(a['DATE (YYYYMMDD)'] ?? a.SRC_DATE ?? '');
    const date = /^\d{8}$/.test(raw) ? `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}` : null;
    const res = parseFloat(a['RESOLUTION (M)']);
    return { date, resolutionM: Number.isFinite(res) ? res : null, source: a.SOURCE_INFO && a.SOURCE_INFO !== 'Null' ? String(a.SOURCE_INFO) : null, provider: a.SOURCE && a.SOURCE !== 'Null' ? String(a.SOURCE) : null };
  }).filter((r) => r.resolutionM != null);
  if (!rows.length) return null;
  rows.sort((a, b) => (a.resolutionM! - b.resolutionM!) || Number(!!b.date) - Number(!!a.date));
  return rows[0];
}

const photoCache = new Map<string, PhotoInfo | null>();
export async function photoInfo(lat: number, lon: number, zoom: number): Promise<PhotoInfo | null> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${Math.round(zoom)}`;
  if (photoCache.has(key)) return photoCache.get(key)!;
  const d = 0.02;
  const url = 'https://services.arcgisonline.com/arcgis/rest/services/World_Imagery/MapServer/identify'
    + `?geometry=${lon},${lat}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1`
    + `&mapExtent=${lon - d},${lat - d},${lon + d},${lat + d}&imageDisplay=256,256,96&returnGeometry=false&f=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Esri ${res.status}`);
  const v = parsePhotoInfo(await res.json());
  photoCache.set(key, v);
  return v;
}

// ---------------------------------------------------------------- places and storms
export type Place = { name: string; detail: string; lat: number; lon: number; zoom: number };

const ZOOM_BY_KIND: Record<string, number> = {
  country: 5, state: 7, county: 9, city: 11, town: 12, village: 13, district: 13, locality: 13, street: 16, house: 18,
  peak: 12, volcano: 12, mountain_range: 8, island: 10, water: 9, natural: 11,
};

export function parsePlaces(json: any): Place[] {
  const fs: any[] = Array.isArray(json?.features) ? json.features : [];
  return fs.map((f) => {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [];
    const kind = String(p.type ?? p.osm_value ?? '');
    return {
      name: String(p.name ?? p.street ?? '—'),
      detail: [p.city !== p.name ? p.city : null, p.state, p.country].filter(Boolean).join(', '),
      lat, lon, zoom: ZOOM_BY_KIND[kind] ?? ZOOM_BY_KIND[String(p.osm_value)] ?? 12,
    };
  }).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
}

/** Place search (Photon / OpenStreetMap), biased towards `near` so "Lahore" finds the one in Pakistan, not Virginia. */
export async function searchPlaces(q: string, near?: { lat: number; lon: number } | null): Promise<Place[]> {
  const bias = near ? `&lat=${near.lat.toFixed(2)}&lon=${near.lon.toFixed(2)}&location_bias_scale=0.3` : '';
  const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en${bias}`);
  if (!res.ok) throw new Error(`Search failed (${res.status})`);
  return parsePlaces(await res.json());
}

export type Storm = { id: string; name: string; lat: number; lon: number; level: 'Green' | 'Orange' | 'Red'; country: string; to: string };

export function parseStorms(json: any): Storm[] {
  const fs: any[] = Array.isArray(json?.features) ? json.features : [];
  const out = new Map<string, Storm>();
  for (const f of fs) {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const id = String(p.eventid ?? p.name);
    const level = (['Green', 'Orange', 'Red'].includes(p.alertlevel) ? p.alertlevel : 'Green') as Storm['level'];
    const s: Storm = { id, name: String(p.name ?? p.eventname ?? 'Storm').replace(/^Tropical Cyclone /, ''), lat, lon, level, country: String(p.country ?? ''), to: String(p.todate ?? '') };
    // the list can hold several episodes of one storm: keep the latest
    const prev = out.get(id);
    if (!prev || Date.parse(s.to) >= Date.parse(prev.to)) out.set(id, s);
  }
  return [...out.values()];
}

/** Tropical cyclones active in the last few days (GDACS). */
export async function activeStorms(now = Date.now()): Promise<Storm[]> {
  const url = `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC&alertlevel=green;orange;red&fromDate=${ymd(now - 4 * 864e5)}&toDate=${ymd(now + 864e5)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GDACS ${res.status}`);
  return parseStorms(await res.json()).filter((s) => !s.to || now - Date.parse(s.to) < 3 * 864e5);
}
