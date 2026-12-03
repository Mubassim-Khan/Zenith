/**
 * The Earth view page: MapLibre GL JS drawing raster imagery layers (NASA GIBS, Esri World Imagery), with markers for
 * you and for active storms. Hosted in a WebView on iOS/Android and an <iframe> on web.
 * App → page: update({ tiles, fly, me, storms }) / postMessage. Page → app: {type:'ready'} and
 * {type:'view', lat, lon, zoom} after the map stops moving (the app looks up when that spot's photo was taken).
 */
import { MAPLIBRE_VERSION } from '../map/mapHtml';
import type { Storm, TileSpec } from '../../lib/earth';

export type EarthState = {
  tiles: TileSpec[];
  /** fly here when `key` changes */
  fly: { lat: number; lon: number; zoom: number; key: number } | null;
  me: { lat: number; lon: number } | null;
  storms: Storm[];
};

export function earthHtml() {
  return `<!doctype html><html><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="preconnect" href="https://gibs.earthdata.nasa.gov" crossorigin><link rel="preconnect" href="https://server.arcgisonline.com" crossorigin>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css">
<script src="https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js"></script>
<style>
  html,body,#map{margin:0;height:100%;width:100%;background:#05070B;overflow:hidden}
  .maplibregl-ctrl-attrib{background:rgba(14,13,11,.55)!important;color:rgba(237,233,225,.6)!important;font:10px system-ui}
  .maplibregl-ctrl-attrib a{color:inherit!important}
  .maplibregl-ctrl-attrib-button{filter:invert(1);opacity:.5}
  .maplibregl-ctrl-bottom-left{display:none}
  .me{width:14px;height:14px;border-radius:50%;background:#D97757;border:2px solid #fff;box-shadow:0 0 0 6px rgba(217,119,87,.25)}
  .storm{display:flex;align-items:center;gap:5px;font:600 11px/1 system-ui;color:#fff;background:rgba(14,13,11,.78);
    border:1px solid rgba(255,255,255,.35);border-radius:12px;padding:4px 8px 4px 5px;white-space:nowrap;cursor:pointer}
  .storm i{width:12px;height:12px;border-radius:50%;border:2px solid currentColor;box-shadow:0 0 0 3px rgba(255,255,255,.15)}
  .storm.Orange i{color:#F0A030}.storm.Red i{color:#F0503C}.storm.Green i{color:#6CC08A}
</style></head><body><div id="map"></div>
<script>
const EMPTY = { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#05070B' } }] };
const map = new maplibregl.Map({ container: 'map', style: EMPTY, center: [70, 28], zoom: 3, minZoom: 1, maxZoom: 19,
  attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false, maxPitch: 0,
  pixelRatio: Math.min(window.devicePixelRatio || 1, 2), fadeDuration: 150 });
map.touchZoomRotate.disableRotation();
const send = (m) => { const s = JSON.stringify(m);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else window.parent.postMessage(s, '*'); };

let loaded = false, pending = [];
let tilesKey = '', flyKey = -1, meMarker = null, stormMarkers = [], stormsKey = '', first = true;

function applyTiles(tiles) {
  const key = JSON.stringify(tiles);
  if (key === tilesKey) return;
  tilesKey = key;
  // keep sources whose URL did not change (no re-download), swap the rest
  const style = map.getStyle();
  const want = new Set(tiles.map((t) => 'src-' + t.id + '-' + hash(t.url)));
  for (const l of (style.layers || [])) if (l.id !== 'bg' && !want.has(l.source)) map.removeLayer(l.id);
  for (const s of Object.keys(style.sources || {})) if (!want.has(s)) map.removeSource(s);
  let before = null;
  for (let i = tiles.length - 1; i >= 0; i--) {
    const t = tiles[i], sid = 'src-' + t.id + '-' + hash(t.url);
    if (!map.getSource(sid)) map.addSource(sid, { type: 'raster', tiles: [t.url], tileSize: 256, maxzoom: t.maxzoom, attribution: t.attribution });
    if (!map.getLayer(sid)) map.addLayer({ id: sid, type: 'raster', source: sid, paint: { 'raster-opacity': t.opacity ?? 1, 'raster-fade-duration': 200 } }, before || undefined);
    before = sid;
  }
  // order bottom → top as given
  for (let i = 0; i < tiles.length; i++) { const sid = 'src-' + tiles[i].id + '-' + hash(tiles[i].url); if (map.getLayer(sid)) map.moveLayer(sid); }
}
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

function applyStorms(storms) {
  const key = JSON.stringify(storms);
  if (key === stormsKey) return;
  stormsKey = key;
  stormMarkers.forEach((m) => m.remove()); stormMarkers = [];
  for (const s of storms) {
    const el = document.createElement('div'); el.className = 'storm ' + s.level;
    el.innerHTML = '<i></i>' + s.name.replace(/[<>&]/g, '');
    el.onclick = (e) => { e.stopPropagation(); map.flyTo({ center: [s.lon, s.lat], zoom: Math.max(map.getZoom(), 5), duration: 1400 }); };
    stormMarkers.push(new maplibregl.Marker({ element: el, anchor: 'left', offset: [-8, 0] }).setLngLat([s.lon, s.lat]).addTo(map));
  }
}

window.update = (s) => {
  const p = typeof s === 'string' ? JSON.parse(s) : s;
  const go = () => {
    if (p.tiles) applyTiles(p.tiles);
    if (p.storms) applyStorms(p.storms);
    if ('me' in p) {
      if (p.me) { if (!meMarker) { const el = document.createElement('div'); el.className = 'me'; meMarker = new maplibregl.Marker({ element: el }); }
        meMarker.setLngLat([p.me.lon, p.me.lat]).addTo(map); }
      else if (meMarker) meMarker.remove();
    }
    if (p.fly && p.fly.key !== flyKey) {
      flyKey = p.fly.key;
      const opts = { center: [p.fly.lon, p.fly.lat], zoom: p.fly.zoom };
      if (first) map.jumpTo(opts); else map.flyTo(Object.assign(opts, { duration: 1800, essential: true }));
    }
    first = false;
  };
  // isStyleLoaded() is false whenever tiles are streaming in, and 'load' fires only once: queue until the first load
  if (loaded) go(); else pending.push(go);
};
let viewT = null;
map.on('moveend', () => {
  clearTimeout(viewT);
  viewT = setTimeout(() => { const c = map.getCenter(); send({ type: 'view', lat: c.lat, lon: c.lng, zoom: map.getZoom() }); }, 350);
});
window.addEventListener('message', (e) => { try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (d && (d.tiles || d.fly || d.storms)) window.update(d); } catch (_) {} });
map.once('load', () => { loaded = true; pending.splice(0).forEach((f) => f()); send({ type: 'ready' }); });
</script></body></html>`;
}
