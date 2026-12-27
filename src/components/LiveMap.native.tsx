// iOS / Android: free MapLibre map (OpenFreeMap + EOX imagery) inside a WebView. No Google key needed.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { mapHtml } from './map/mapHtml';
import { useMapLib } from './map/mapLib';
import { NO_ORBITS, toMapState, worldAirJson, type LiveMapProps } from './LiveMap.types';

// react-native-webview's class typings resolve props to `never` under React 19.3 types; runtime is fine.
const WV = WebView as unknown as React.ComponentType<any>;

export function LiveMap(props: LiveMapProps) {
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  // one object for the life of the page: a new one would send the whole page across to the native side on every render
  const lib = useMapLib();
  const source = useMemo(() => (lib ? { html: mapHtml('#0B0B0A', lib), baseUrl: 'https://localhost/' } : null), [lib]);
  const sent = useRef<Record<string, string>>({});
  // Only the parts of the state that changed cross the bridge: the object positions tick every second, but the
  // basemap choice, trail and colours almost never do.
  const state = toMapState(props);
  const parts = Object.fromEntries((Object.keys(state) as (keyof typeof state)[]).map((k) => [k, JSON.stringify(state[k])]));
  const stamp = Object.values(parts).join('|');
  const push = (all = false) => {
    const diff: string[] = [];
    for (const k of Object.keys(parts)) if (all || sent.current[k] !== parts[k]) { diff.push(`${JSON.stringify(k)}:${parts[k]}`); sent.current[k] = parts[k]; }
    if (diff.length) ref.current?.injectJavaScript(`window.update && window.update({${diff.join(',')}}); true;`);
  };

  useEffect(() => { if (ready.current) push(); }, [stamp]); // eslint-disable-line react-hooks/exhaustive-deps

  // the world's aircraft: large, so sent on their own and only when the list (or the selection) changes
  const air = useMemo(() => worldAirJson(props.worldAir, props.selectedId), [props.worldAir, props.selectedId]);
  const sentAir = useRef('');
  const pushAir = () => { if (sentAir.current !== air) { sentAir.current = air; ref.current?.injectJavaScript(`window.update && window.update({"worldAir":${air}}); true;`); } };
  useEffect(() => { if (ready.current) pushAir(); }, [air]); // eslint-disable-line react-hooks/exhaustive-deps

  const sats = useMemo(() => JSON.stringify(props.orbits ?? NO_ORBITS), [props.orbits]);
  const pushSats = () => ref.current?.injectJavaScript(`window.update && window.update({"orbits":${sats}}); true;`);
  useEffect(() => { if (ready.current) pushSats(); }, [sats]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { ready.current = true; push(true); sentAir.current = ''; pushAir(); pushSats(); }
      else if (m.type === 'select') props.onSelect(m.id);
      else if (m.type === 'clear') props.onSelect(null);
    } catch { /* ignore */ }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0A' }]}>
      {source ? <WV ref={ref} source={source} originWhitelist={['*']} onMessage={onMessage}
        style={{ flex: 1, backgroundColor: '#0B0B0A' }} javaScriptEnabled domStorageEnabled
        scrollEnabled={false} bounces={false} overScrollMode="never" setSupportMultipleWindows={false} /> : null}
    </View>
  );
}
