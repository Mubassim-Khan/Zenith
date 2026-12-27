/**
 * MapLibre GL JS, shipped inside the app (assets/maplibre, version 5.6.0, BSD-3) instead of fetched from a public CDN each time:
 * the maps open without waiting for a download, a CDN outage cannot break them, and nobody else learns the app was opened.
 * It is kept as a text asset, not JavaScript source, so the phone neither parses nor holds it until a map is first shown.
 */
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { useEffect, useState } from 'react';

const VERSION = '5.6.0';
const CDN = `https://unpkg.com/maplibre-gl@${VERSION}/dist/maplibre-gl`;

async function read(mod: number): Promise<string> {
  const a = Asset.fromModule(mod);
  if (process.env.EXPO_OS === 'web') {
    const r = await fetch(a.uri);
    if (!r.ok) throw new Error(String(r.status));
    return r.text();
  }
  await a.downloadAsync(); // copies it out of the app package; no network in a release build
  return new File(a.localUri ?? a.uri).text();
}

let job: Promise<string> | null = null;
/** The tags that put MapLibre into a page's <head>. */
export function loadMapLib(): Promise<string> {
  job ??= Promise.all([read(require('../../../assets/maplibre/maplibre-css.txt')), read(require('../../../assets/maplibre/maplibre-js.txt'))])
    .then(([css, js]) => {
      if (!js.includes('maplibregl')) throw new Error('not MapLibre');
      return `<style>${css}</style><script>${js.replace(/<\/script/gi, '<\\/script')}</script>`;
    })
    // storage full or a damaged asset: the public copy still gives a working map
    .catch(() => { job = null; return `<link rel="stylesheet" href="${CDN}.css"><script src="${CDN}.js"></script>`; });
  return job;
}

export function useMapLib(): string | null {
  const [lib, setLib] = useState<string | null>(null);
  useEffect(() => { let on = true; loadMapLib().then((l) => { if (on) setLib(l); }); return () => { on = false; }; }, []);
  return lib;
}
