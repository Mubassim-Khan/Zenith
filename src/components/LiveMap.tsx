// Web: the same free MapLibre map page, hosted in an <iframe> and driven with postMessage.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { markReady } from '@/lib/boot';
import { mapHtml } from './map/mapHtml';
import { toMapState, type LiveMapProps } from './LiveMap.types';

export function LiveMap(props: LiveMapProps) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  // A Blob URL (not srcdoc): MapLibre's tile worker stalls under an about:srcdoc document.
  const src = useMemo(() => URL.createObjectURL(new Blob([mapHtml('#0B0B0A')], { type: 'text/html' })), []);
  useEffect(() => () => URL.revokeObjectURL(src), [src]);
  const json = JSON.stringify(toMapState(props));
  const onSelect = useRef(props.onSelect);
  onSelect.current = props.onSelect;
  const latest = useRef(json);
  latest.current = json;

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'ready') { ready.current = true; frame.current?.contentWindow?.postMessage(latest.current, '*'); }
        else if (m.type === 'idle') markReady('map');
        else if (m.type === 'select') onSelect.current(m.id);
        else if (m.type === 'clear') onSelect.current(null);
      } catch { /* ignore */ }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { if (ready.current) frame.current?.contentWindow?.postMessage(json, '*'); }, [json]);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0A' }]}>
      {React.createElement('iframe', { ref: frame, src, title: 'Live map', style: { border: 0, width: '100%', height: '100%', display: 'block' } })}
    </View>
  );
}
