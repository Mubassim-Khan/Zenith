// iOS / Android: the Earth view page in a WebView.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { earthHtml } from './earthHtml';
import type { EarthMapProps } from './EarthMap';

// react-native-webview's class typings resolve props to `never` under React 19.3 types; runtime is fine.
const WV = WebView as unknown as React.ComponentType<any>;

export function EarthMap({ state, onView }: EarthMapProps) {
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const html = useMemo(() => earthHtml(), []);
  const json = JSON.stringify(state);
  const view = useRef(onView);
  useEffect(() => { view.current = onView; });
  const push = (s: string) => ref.current?.injectJavaScript(`window.update && window.update(${s}); true;`);
  useEffect(() => { if (ready.current) push(json); }, [json]);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { ready.current = true; push(json); }
      else if (m.type === 'view') view.current({ lat: m.lat, lon: m.lon, zoom: m.zoom });
    } catch { /* ignore */ }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#05070B' }]}>
      <WV ref={ref} source={{ html, baseUrl: 'https://localhost/' }} originWhitelist={['*']} onMessage={onMessage}
        style={{ flex: 1, backgroundColor: '#05070B' }} javaScriptEnabled domStorageEnabled
        scrollEnabled={false} bounces={false} overScrollMode="never" setSupportMultipleWindows={false} />
    </View>
  );
}
