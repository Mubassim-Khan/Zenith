import React from 'react';
import Svg, { Polygon } from 'react-native-svg';
import { PLANE_POLYGON } from '@/lib/planeShape';

/** The same airliner silhouette as the map. `heading` is clockwise degrees from "up"; 90 points it right (along a progress bar). */
export function PlaneGlyph({ size = 22, color, heading = 90 }: { size?: number; color: string; heading?: number }) {
  return (
    <Svg width={size} height={size} viewBox="-22 -22 44 44">
      <Polygon points={PLANE_POLYGON} fill={color} stroke="rgba(0,0,0,0.5)" strokeWidth={1.5} strokeLinejoin="round" transform={`rotate(${heading})`} />
    </Svg>
  );
}
