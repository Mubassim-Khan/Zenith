// Web: Skia runs on CanvasKit (WASM, served from /canvaskit.wasm in public/), loaded lazily.
import { WithSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import React from 'react';
import { View } from 'react-native';
import type { SkyCanvasProps } from './SkyCanvasImpl';

export type { SkyCanvasProps };
export function SkyCanvas(props: SkyCanvasProps) {
  return (
    <WithSkiaWeb
      getComponent={() => import('./SkyCanvasImpl')}
      componentProps={props}
      opts={{ locateFile: (file: string) => `/${file}` }}
      fallback={<View style={{ width: props.view.w, height: props.view.h, backgroundColor: props.c.skyTop }} />}
    />
  );
}
