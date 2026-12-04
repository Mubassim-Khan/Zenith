import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { EarthView } from '@/components/views/EarthView';
import { MapView } from '@/components/views/MapView';
import { useSettings } from '@/store/settings';

/**
 * Earth: the planet seen from above. Two views behind one switch, so the tab bar keeps five slots with the camera in the
 * middle: "Live map" (aircraft and satellites over you, right now) and "Imagery" (satellite photos of the ground).
 * A view stays mounted once opened, so switching back is instant (its map is not rebuilt).
 */
export default function EarthTab() {
  const { exploreMode } = useSettings();
  const [seen, setSeen] = useState<Record<string, boolean>>({ [exploreMode]: true });
  if (!seen[exploreMode]) setSeen({ ...seen, [exploreMode]: true });
  return (
    <View style={{ flex: 1, backgroundColor: '#05070B' }}>
      {seen.map ? (
        <View style={[StyleSheet.absoluteFill, exploreMode !== 'map' && styles.hidden]} pointerEvents={exploreMode === 'map' ? 'auto' : 'none'}>
          <MapView />
        </View>
      ) : null}
      {seen.earth ? (
        <View style={[StyleSheet.absoluteFill, exploreMode !== 'earth' && styles.hidden]} pointerEvents={exploreMode === 'earth' ? 'auto' : 'none'}>
          <EarthView />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ hidden: { opacity: 0, zIndex: -1 } });
