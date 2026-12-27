// Web: the same free MapLibre map page, hosted in an <iframe> and driven with postMessage.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { mapHtml } from './map/mapHtml';
import { useMapLib } from './map/mapLib';
import { NO_ORBITS, toMapState, worldAirJson, type LiveMapProps } from './LiveMap.types';

export function LiveMap(props: LiveMapProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  // A Blob URL (not srcdoc): MapLibre's tile worker stalls under an about:srcdoc document.
  const lib = useMapLib();
  const src = useMemo(() => (lib ? URL.createObjectURL(new Blob([mapHtml('#0B0B0A', lib)], { type: 'text/html' })) : null), [lib]);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  const json = JSON.stringify(toMapState(props));
  const onSelect = useRef(props.onSelect);
  onSelect.current = props.onSelect;
  const latestAir = useRef('');
  const latestSats = useRef('');
  const latest = useRef(json);
  latest.current = json;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'ready') { ready.current = true; frame.current?.contentWindow?.postMessage(latest.current, '*'); frame.current?.contentWindow?.postMessage(latestAir.current, '*'); frame.current?.contentWindow?.postMessage(latestSats.current, '*'); }
        else if (m.type === 'select') onSelect.current(m.id);
        else if (m.type === 'clear') onSelect.current(null);
      } catch { /* ignore */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { if (ready.current) frame.current?.contentWindow?.postMessage(json, '*'); }, [json]);
  // the world's aircraft: large, so posted on their own and only when the list (or the selection) changes
  const air = useMemo(() => `{"worldAir":${worldAirJson(props.worldAir, props.selectedId)}}`, [props.worldAir, props.selectedId]);
  useEffect(() => { latestAir.current = air; if (ready.current) frame.current?.contentWindow?.postMessage(air, '*'); }, [air]);

  const sats = useMemo(() => JSON.stringify({ orbits: props.orbits ?? NO_ORBITS }), [props.orbits]);
  useEffect(() => { latestSats.current = sats; if (ready.current) frame.current?.contentWindow?.postMessage(sats, '*'); }, [sats]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0A' }]}>
      {src && React.createElement('iframe', { ref: frame, src, title: 'Live map', style: { border: 0, width: '100%', height: '100%', display: 'block' } })}
    </View>
  );
}
