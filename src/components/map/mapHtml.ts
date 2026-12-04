/**
 * Free, key-less map page rendered with MapLibre GL JS:
 *  - vector basemaps from OpenFreeMap (free, no key, no usage limits; attribution required)
 *  - satellite imagery: EOX Sentinel-2 cloudless (free for non-commercial use; attribution required)
 * Hosted in a WebView on iOS/Android and an <iframe> on web. The app sends state with `update(json)` / postMessage,
 * the page reports taps back ({type:'select', id} | {type:'clear'}).
 */
import { PLANE_POINTS } from '../../lib/planeShape';

export const MAPLIBRE_VERSION = '5.6.0';

export type MapState = {
  style: 'minimal' | 'satellite' | 'light';
  observer: { lat: number; lon: number } | null;
  scope: 'world' | 'nearby';
  objects: { id: string; kind: 'sat' | 'air'; lat: number; lon: number; track: number | null; sel: boolean }[];
  world: { id: string; lat: number; lon: number; sel: boolean }[];
  /** aircraft anywhere in the world (Worldwide mode), compact: [icao hex, lat, lon, track°] */
  worldAir: [string, number, number, number][];
  history: { lat: number; lon: number; color: string }[];
  ahead: { lat: number; lon: number }[];
  route: { from: { lat: number; lon: number; code: string }; to: { lat: number; lon: number; code: string }; flown: boolean } | null;
  colors: { accent: string; sat: string; plane: string; ahead: string };
};

export function mapHtml(bg: string) {
  return `<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin><link rel="preconnect" href="https://unpkg.com" crossorigin>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js"></script>
<style>
  html,body,#map{margin:0;height:100%;width:100%;background:${bg};overflow:hidden}
  .maplibregl-ctrl-attrib{background:rgba(14,13,11,.55)!important;color:rgba(237,233,225,.55)!important;font:10px system-ui}
  .maplibregl-ctrl-attrib a{color:inherit!important}
  .maplibregl-ctrl-attrib-button{filter:invert(1);opacity:.5}
  .maplibregl-ctrl-bottom-left{display:none}
  .apt{font:600 11px/1 system-ui;letter-spacing:.5px;color:#EDE9E1;background:rgba(14,13,11,.82);border:1px solid rgba(237,233,225,.35);border-radius:9px;padding:4px 7px}
  .apt.dest{border-color:#D97757;color:#fff}
</style></head><body><div id="map"></div>
<script>
const STYLES = {
  minimal: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
  satellite: { version: 8, sources: { s2: { type: 'raster', tileSize: 256, maxzoom: 14,
      tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'],
      attribution: 'Sentinel-2 cloudless by <a href="https://s2maps.eu">EOX</a> (Copernicus Sentinel data)' } },
    layers: [{ id: 's2', type: 'raster', source: 's2' }] },
};
let state = null, styleName = null, centred = false, scopeName = null;
// Phones report a 3x pixel ratio; rendering the map at 2x is visually identical and ~2x cheaper on the GPU.
const map = new maplibregl.Map({ container: 'map', style: STYLES.minimal, center: [50, 25], zoom: 3,
  attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false, maxPitch: 0, renderWorldCopies: false,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2), refreshExpiredTiles: false, fadeDuration: 0 });
map.touchZoomRotate.disableRotation();

const send = (m) => { const s = JSON.stringify(m);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*'); };

const PLANE = ${JSON.stringify(PLANE_POINTS)};
function planeIcon(color) {
  const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d');
  g.translate(24, 24); g.scale(1.1, 1.1); g.fillStyle = color; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.6; g.lineJoin = 'round';
  g.beginPath(); PLANE.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.stroke(); g.fill();
  return g.getImageData(0, 0, 48, 48);
}
// great-circle points between two places (longitudes unwrapped so a line over the date line does not streak across the map)
function gc(a, b, n) {
  const r = Math.PI / 180, la1 = a.lat * r, lo1 = a.lon * r, la2 = b.lat * r, lo2 = b.lon * r;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2));
  if (d < 1e-6) return [[a.lon, a.lat], [b.lon, b.lat]];
  const out = []; let prev = null;
  for (let i = 0; i <= n; i++) {
    const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2), y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2), z = A * Math.sin(la1) + B * Math.sin(la2);
    let lon = Math.atan2(y, x) / r; const lat = Math.atan2(z, Math.hypot(x, y)) / r;
    if (prev !== null) { while (lon - prev > 180) lon -= 360; while (lon - prev < -180) lon += 360; }
    prev = lon; out.push([lon, lat]);
  }
  return out;
}
const circle = (lat, lon, km) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI;
  pts.push([lon + km / (111.32 * Math.cos(lat * Math.PI / 180)) * Math.sin(a), lat + km / 110.57 * Math.cos(a)]); } return pts; };

let readySent = false;
let building = false; // addSource() fires 'styledata' synchronously, which would re-enter this function half-built
function ensureLayers() {
  if (building || !state || !map.isStyleLoaded() || map.getSource('objects')) return;
  building = true;
  try { addLayers(); } finally { building = false; }
  dirty = { me: true, objects: true, world: true, worldAir: true, history: true, ahead: true, route: true };
  render();
  // the page is loaded, the style is in and our layers are built: the app waits for this (not for every tile, which keep
  // arriving in the background) before it leaves its launch screen
  if (!readySent) { readySent = true; send({ type: 'idle' }); }
}
function addLayers() {
  const C = state.colors;
  ['air', 'air-sel'].forEach((k) => { if (!map.hasImage(k)) map.addImage(k, planeIcon(k === 'air' ? C.plane : C.accent), { pixelRatio: 2 }); });
  if (!map.hasImage('air-world')) map.addImage('air-world', planeIcon(C.plane), { pixelRatio: 2 });
  map.addSource('me', { type: 'geojson', data: empty() });
  map.addSource('history', { type: 'geojson', data: empty() });
  map.addSource('ahead', { type: 'geojson', data: empty() });
  map.addSource('route', { type: 'geojson', data: empty() });
  map.addSource('objects', { type: 'geojson', data: empty() });
  map.addSource('world', { type: 'geojson', data: empty() });
  map.addSource('worldair', { type: 'geojson', data: empty() });
  map.addLayer({ id: 'me-area', type: 'fill', source: 'me', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': C.accent, 'fill-opacity': 0.06 } });
  map.addLayer({ id: 'me-edge', type: 'line', source: 'me', filter: ['==', '$type', 'Polygon'], paint: { 'line-color': C.accent, 'line-opacity': 0.45, 'line-width': 1 } });
  map.addLayer({ id: 'route-behind', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'behind'], paint: { 'line-color': 'rgba(237,233,225,0.35)', 'line-width': 1.4, 'line-dasharray': [1, 2.5] } });
  map.addLayer({ id: 'route-ahead', type: 'line', source: 'route', filter: ['==', ['get', 'k'], 'ahead'], paint: { 'line-color': C.accent, 'line-width': 2, 'line-opacity': 0.9, 'line-dasharray': [2, 2] } });
  map.addLayer({ id: 'ahead', type: 'line', source: 'ahead', paint: { 'line-color': C.ahead, 'line-width': 1.5, 'line-dasharray': [2, 3] } });
  map.addLayer({ id: 'history', type: 'line', source: 'history', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } });
  map.addLayer({ id: 'world-sats', type: 'circle', source: 'world',
    paint: { 'circle-color': C.sat, 'circle-opacity': 0.9, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, ['case', ['get', 'sel'], 7, 2.2], 4, ['case', ['get', 'sel'], 7, 3.5], 7, ['case', ['get', 'sel'], 7, 4.5]],
      'circle-stroke-width': ['case', ['get', 'sel'], 2.5, 0.6], 'circle-stroke-color': ['case', ['get', 'sel'], C.accent, 'rgba(0,0,0,0.55)'] } });
  // the world's aircraft: small and slightly faded, under the ones near you (which carry full details)
  map.addLayer({ id: 'world-planes', type: 'symbol', source: 'worldair',
    layout: { 'icon-image': 'air-world', 'icon-size': ['interpolate', ['linear'], ['zoom'], 1, 0.3, 4, 0.45, 7, 0.62], 'icon-rotate': ['get', 'track'],
      'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
    paint: { 'icon-opacity': ['interpolate', ['linear'], ['zoom'], 1, 0.75, 5, 0.95] } });
  map.addLayer({ id: 'sats', type: 'circle', source: 'objects', filter: ['==', ['get', 'kind'], 'sat'],
    paint: { 'circle-color': C.sat, 'circle-radius': ['case', ['get', 'sel'], 7, 4.5], 'circle-stroke-width': ['case', ['get', 'sel'], 2.5, 1.2],
      'circle-stroke-color': ['case', ['get', 'sel'], C.accent, 'rgba(0,0,0,0.6)'] } });
  map.addLayer({ id: 'planes', type: 'symbol', source: 'objects', filter: ['==', ['get', 'kind'], 'air'],
    layout: { 'icon-image': ['case', ['get', 'sel'], 'air-sel', 'air'], 'icon-size': ['case', ['get', 'sel'], 0.95, 0.72],
      'icon-rotate': ['get', 'track'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'me-dot', type: 'circle', source: 'me', filter: ['==', '$type', 'Point'],
    paint: { 'circle-color': C.accent, 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
}
const empty = () => ({ type: 'FeatureCollection', features: [] });
// The app sends only the parts that changed ({objects}, {history}, ...); each part maps to one GeoJSON source.
let dirty = { me: true, objects: true, world: true, worldAir: true, history: true, ahead: true, route: true };
let aptMarkers = [], aptKey = '';
function render() {
  if (!state || !map.getSource('objects')) return;
  const o = state.observer;
  if (dirty.me) map.getSource('me').setData({ type: 'FeatureCollection', features: o ? [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon, o.lat] } },
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(o.lat, o.lon, 45)] } }] : [] });
  if (dirty.objects) map.getSource('objects').setData({ type: 'FeatureCollection', features: state.objects.map((x) => ({ type: 'Feature',
    properties: { id: x.id, kind: x.kind, track: x.track || 0, sel: x.sel }, geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
  if (dirty.world) map.getSource('world').setData({ type: 'FeatureCollection', features: (state.world || []).map((x) => ({ type: 'Feature',
    properties: { id: x.id, sel: x.sel }, geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
  if (dirty.worldAir) map.getSource('worldair').setData({ type: 'FeatureCollection', features: (state.worldAir || []).map((x) => ({ type: 'Feature',
    properties: { id: 'air-' + x[0], track: x[3] }, geometry: { type: 'Point', coordinates: [x[2], x[1]] } })) });
  if (dirty.history) {
    const h = state.history, segs = [];
    for (let i = 1; i < h.length; i++) segs.push({ type: 'Feature', properties: { color: h[i].color }, geometry: { type: 'LineString', coordinates: [[h[i - 1].lon, h[i - 1].lat], [h[i].lon, h[i].lat]] } });
    map.getSource('history').setData({ type: 'FeatureCollection', features: segs });
  }
  if (dirty.ahead) map.getSource('ahead').setData({ type: 'FeatureCollection', features: state.ahead.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: state.ahead.map((p) => [p.lon, p.lat]) } }] : [] });
  if (dirty.route || dirty.objects) {
    const R = state.route, sel = state.objects.find((x) => x.sel && x.kind === 'air');
    const feats = [];
    const key = R && sel ? R.from.code + R.to.code : '';
    if (key !== aptKey) {
      aptMarkers.forEach((m) => m.remove()); aptMarkers = []; aptKey = key;
      if (key) [R.from, R.to].forEach((a, i) => {
        const el = document.createElement('div'); el.textContent = a.code; el.className = 'apt' + (i ? ' dest' : '');
        aptMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([a.lon, a.lat]).addTo(map));
      });
    }
    if (R && sel) {
      const here = { lat: sel.lat, lon: sel.lon };
      if (!R.flown) feats.push({ type: 'Feature', properties: { k: 'behind' }, geometry: { type: 'LineString', coordinates: gc(R.from, here, 48) } });
      feats.push({ type: 'Feature', properties: { k: 'ahead' }, geometry: { type: 'LineString', coordinates: gc(here, R.to, 64) } });
    }
    map.getSource('route').setData({ type: 'FeatureCollection', features: feats });
  }
  dirty = { me: false, objects: false, world: false, worldAir: false, history: false, ahead: false, route: false };
}
window.update = (s) => {
  const p = typeof s === 'string' ? JSON.parse(s) : s;
  state = Object.assign(state || { style: 'minimal', scope: 'nearby', observer: null, objects: [], world: [], worldAir: [], history: [], ahead: [], route: null, colors: p.colors }, p);
  if ('observer' in p) dirty.me = true;
  if ('objects' in p) dirty.objects = true;
  if ('world' in p) dirty.world = true;
  if ('worldAir' in p) dirty.worldAir = true;
  if ('history' in p) dirty.history = true;
  if ('ahead' in p) dirty.ahead = true;
  if ('route' in p) dirty.route = true;
  if ('style' in p && state.style !== styleName) { styleName = state.style; if (map.getSource('objects') || styleName !== 'minimal') map.setStyle(STYLES[styleName]); }
  if (!centred && state.observer) { centred = true; scopeName = state.scope; map.jumpTo({ center: [state.observer.lon, state.observer.lat], zoom: state.scope === 'world' ? 1.6 : 6 }); }
  else if (centred && state.scope !== scopeName) {
    scopeName = state.scope;
    const c = state.observer ? [state.observer.lon, state.observer.lat] : map.getCenter();
    map.easeTo({ center: c, zoom: state.scope === 'world' ? 1.6 : 6, duration: 700 });
  }
  ensureLayers(); render();
};
map.on('styledata', () => ensureLayers());
// isStyleLoaded() is false while tiles stream in, so the first styledata can arrive too early: retry once the map settles
map.on('load', () => ensureLayers());
map.on('idle', () => { if (!map.getSource('objects')) ensureLayers(); });
map.on('click', (e) => {
  const f = map.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['planes', 'sats', 'world-sats', 'world-planes'].filter((l) => map.getLayer(l)) });
  send(f.length ? { type: 'select', id: f[0].properties.id } : { type: 'clear' });
});
window.addEventListener('message', (e) => { try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (d && (d.objects || d.worldAir)) window.update(d); } catch (_) {} });
send({ type: 'ready' });
</script></body></html>`;
}
