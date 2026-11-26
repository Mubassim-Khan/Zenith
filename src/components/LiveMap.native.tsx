// iOS / Android: free MapLibre map (OpenFreeMap + EOX imagery) inside a WebView. No Google key needed.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { mapHtml } from './map/mapHtml';
import { toMapState, type LiveMapProps } from './LiveMap.types';

// react-native-webview's class typings resolve props to `never` under React 19.3 types; runtime is fine.
const WV = WebView as unknown as React.ComponentType<any>;

export function LiveMap(props: LiveMapProps) {
  const ref = useRef<{ injectJavaScript: (js: string) => void } | null>(null);
  const ready = useRef(false);
  const html = useMemo(() => mapHtml('#0B0B0A'), []);
  const json = JSON.stringify(toMapState(props));
  const push = () => ref.current?.injectJavaScript(`window.update && window.update(${json}); true;`);

  useEffect(() => { if (ready.current) push(); }, [json]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data);
      if (m.type === 'ready') { ready.current = true; push(); }
      else if (m.type === 'select') props.onSelect(m.id);
      else if (m.type === 'clear') props.onSelect(null);
    } catch { /* ignore */ }
  };

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0A' }]}>
      <WV ref={ref} source={{ html, baseUrl: 'https://localhost/' }} originWhitelist={['*']} onMessage={onMessage}
        style={{ flex: 1, backgroundColor: '#0B0B0A' }} javaScriptEnabled domStorageEnabled
        scrollEnabled={false} bounces={false} overScrollMode="never" setSupportMultipleWindows={false} />
    </View>
  );
}
