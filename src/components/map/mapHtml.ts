/**
 * Free, key-less map page rendered with MapLibre GL JS:
 *  - vector basemaps from OpenFreeMap (free, no key, no usage limits; attribution required)
 *  - satellite imagery: EOX Sentinel-2 cloudless (free for non-commercial use; attribution required)
 * Hosted in a WebView on iOS/Android and an <iframe> on web. The app sends state with `update(json)` / postMessage,
 * the page reports taps back ({type:'select', id} | {type:'clear'}).
 */
export const MAPLIBRE_VERSION = '5.6.0';

export type MapState = {
  style: 'minimal' | 'satellite' | 'light';
  observer: { lat: number; lon: number } | null;
  objects: { id: string; kind: 'sat' | 'air'; lat: number; lon: number; track: number | null; sel: boolean }[];
  history: { lat: number; lon: number; color: string }[];
  ahead: { lat: number; lon: number }[];
  colors: { accent: string; sat: string; plane: string; ahead: string };
};

export function mapHtml(bg: string) {
  return `<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js"></script>
<style>
  html,body,#map{margin:0;height:100%;width:100%;background:${bg};overflow:hidden}
  .maplibregl-ctrl-attrib{background:rgba(14,13,11,.55)!important;color:rgba(237,233,225,.55)!important;font:10px system-ui}
  .maplibregl-ctrl-attrib a{color:inherit!important}
  .maplibregl-ctrl-attrib-button{filter:invert(1);opacity:.5}
  .maplibregl-ctrl-bottom-left{display:none}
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
let state = null, styleName = null, centred = false;
const map = new maplibregl.Map({ container: 'map', style: STYLES.minimal, center: [50, 25], zoom: 3,
  attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false });
map.touchZoomRotate.disableRotation();

const send = (m) => { const s = JSON.stringify(m);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*'); };

function planeIcon(color) {
  const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d');
  g.translate(24, 24); g.fillStyle = color; g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -18); g.lineTo(12, 14); g.lineTo(0, 7); g.lineTo(-12, 14); g.closePath(); g.stroke(); g.fill();
  return g.getImageData(0, 0, 48, 48);
}
const circle = (lat, lon, km) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI;
  pts.push([lon + km / (111.32 * Math.cos(lat * Math.PI / 180)) * Math.sin(a), lat + km / 110.57 * Math.cos(a)]); } return pts; };

function ensureLayers() {
  if (!state || !map.isStyleLoaded() || map.getSource('objects')) return;
  const C = state.colors;
  ['air', 'air-sel'].forEach((k) => { if (!map.hasImage(k)) map.addImage(k, planeIcon(k === 'air' ? C.plane : C.accent), { pixelRatio: 2 }); });
  map.addSource('me', { type: 'geojson', data: empty() });
  map.addSource('history', { type: 'geojson', data: empty() });
  map.addSource('ahead', { type: 'geojson', data: empty() });
  map.addSource('objects', { type: 'geojson', data: empty() });
  map.addLayer({ id: 'me-area', type: 'fill', source: 'me', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': C.accent, 'fill-opacity': 0.06 } });
  map.addLayer({ id: 'me-edge', type: 'line', source: 'me', filter: ['==', '$type', 'Polygon'], paint: { 'line-color': C.accent, 'line-opacity': 0.45, 'line-width': 1 } });
  map.addLayer({ id: 'ahead', type: 'line', source: 'ahead', paint: { 'line-color': C.ahead, 'line-width': 1.5, 'line-dasharray': [2, 3] } });
  map.addLayer({ id: 'history', type: 'line', source: 'history', layout: { 'line-cap': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 3 } });
  map.addLayer({ id: 'sats', type: 'circle', source: 'objects', filter: ['==', ['get', 'kind'], 'sat'],
    paint: { 'circle-color': C.sat, 'circle-radius': ['case', ['get', 'sel'], 7, 4.5], 'circle-stroke-width': ['case', ['get', 'sel'], 2.5, 1.2],
      'circle-stroke-color': ['case', ['get', 'sel'], C.accent, 'rgba(0,0,0,0.6)'] } });
  map.addLayer({ id: 'planes', type: 'symbol', source: 'objects', filter: ['==', ['get', 'kind'], 'air'],
    layout: { 'icon-image': ['case', ['get', 'sel'], 'air-sel', 'air'], 'icon-size': ['case', ['get', 'sel'], 1.25, 0.95],
      'icon-rotate': ['get', 'track'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  map.addLayer({ id: 'me-dot', type: 'circle', source: 'me', filter: ['==', '$type', 'Point'],
    paint: { 'circle-color': C.accent, 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  render();
}
const empty = () => ({ type: 'FeatureCollection', features: [] });
function render() {
  if (!state || !map.getSource('objects')) return;
  const o = state.observer;
  map.getSource('me').setData({ type: 'FeatureCollection', features: o ? [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [o.lon, o.lat] } },
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [circle(o.lat, o.lon, 45)] } }] : [] });
  map.getSource('objects').setData({ type: 'FeatureCollection', features: state.objects.map((x) => ({ type: 'Feature',
    properties: { id: x.id, kind: x.kind, track: x.track || 0, sel: x.sel }, geometry: { type: 'Point', coordinates: [x.lon, x.lat] } })) });
  const h = state.history, segs = [];
  for (let i = 1; i < h.length; i++) segs.push({ type: 'Feature', properties: { color: h[i].color }, geometry: { type: 'LineString', coordinates: [[h[i - 1].lon, h[i - 1].lat], [h[i].lon, h[i].lat]] } });
  map.getSource('history').setData({ type: 'FeatureCollection', features: segs });
  map.getSource('ahead').setData({ type: 'FeatureCollection', features: state.ahead.length > 1 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: state.ahead.map((p) => [p.lon, p.lat]) } }] : [] });
}
window.update = (s) => {
  state = typeof s === 'string' ? JSON.parse(s) : s;
  if (state.style !== styleName) { styleName = state.style; if (map.getSource('objects') || styleName !== 'minimal') map.setStyle(STYLES[styleName]); }
  if (!centred && state.observer) { centred = true; map.jumpTo({ center: [state.observer.lon, state.observer.lat], zoom: 6 }); }
  ensureLayers(); render();
};
map.on('styledata', () => ensureLayers());
map.on('click', (e) => {
  const f = map.queryRenderedFeatures([[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]], { layers: ['planes', 'sats'].filter((l) => map.getLayer(l)) });
  send(f.length ? { type: 'select', id: f[0].properties.id } : { type: 'clear' });
});
window.addEventListener('message', (e) => { try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (d && d.objects) window.update(d); } catch (_) {} });
send({ type: 'ready' });
</script></body></html>`;
}
