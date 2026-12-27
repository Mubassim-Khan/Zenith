// Web: the Earth view page in an <iframe>, driven with postMessage.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMapLib } from '../map/mapLib';
import { earthHtml, type EarthState } from './earthHtml';

export type EarthMapProps = { state: EarthState; onView: (v: { lat: number; lon: number; zoom: number }) => void };

export function EarthMap({ state, onView }: EarthMapProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  // a Blob URL, not srcdoc: MapLibre's tile workers stall under an about:srcdoc document
  const lib = useMapLib();
  const src = useMemo(() => (lib ? URL.createObjectURL(new Blob([earthHtml(lib)], { type: 'text/html' })) : null), [lib]);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const json = JSON.stringify(state);
  const latest = useRef(json);
  const view = useRef(onView);
  useEffect(() => { latest.current = json; view.current = onView; });

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'ready') { ready.current = true; frame.current?.contentWindow?.postMessage(latest.current, '*'); }
        else if (m.type === 'view') view.current({ lat: m.lat, lon: m.lon, zoom: m.zoom });
      } catch { /* ignore */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { if (ready.current) frame.current?.contentWindow?.postMessage(json, '*'); }, [json]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#05070B' }]}>
      {src && React.createElement('iframe', { ref: frame, src, title: 'Earth view', style: { border: 0, width: '100%', height: '100%', display: 'block' } })}
    </View>
  );
}
