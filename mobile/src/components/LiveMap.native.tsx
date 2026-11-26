import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker, Polyline } from 'react-native-maps';
import { altColor, type LiveMapProps } from './LiveMap.types';

// Quiet dark basemap for Google (Android); iOS uses Apple's muted style in dark mode.
const DARK = [
  { elementType: 'geometry', stylers: [{ color: '#14130F' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8C867D' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#14130F' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0B0B0A' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#22201C' }] },
  { featureType: 'road', elementType: 'labels', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#3A3732' }] },
];

export function LiveMap({ observer, objects, selectedId, onSelect, history, ahead, style, c }: LiveMapProps) {
  const ref = useRef<MapView>(null);
  const centred = useRef(false);
  useEffect(() => {
    if (!centred.current && observer) {
      centred.current = true;
      ref.current?.animateToRegion({ latitude: observer.lat, longitude: observer.lon, latitudeDelta: 6, longitudeDelta: 6 }, 600);
    }
  }, [observer]);

  const mapType = style === 'satellite' ? 'satellite' : style === 'hybrid' ? 'hybrid' : Platform.OS === 'ios' ? 'mutedStandard' : 'standard';

  return (
    <View style={StyleSheet.absoluteFill}>
      <MapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        mapType={mapType}
        customMapStyle={style === 'minimal' ? DARK : undefined}
        userInterfaceStyle="dark"
        showsCompass={false}
        toolbarEnabled={false}
        showsPointsOfInterests={false}
        pitchEnabled
        rotateEnabled
        onPress={() => onSelect(null)}
        initialRegion={{ latitude: observer?.lat ?? 25, longitude: observer?.lon ?? 50, latitudeDelta: 30, longitudeDelta: 30 }}>
        {observer ? (
          <>
            <Circle center={{ latitude: observer.lat, longitude: observer.lon }} radius={45_000} strokeColor={c.accent + '66'} fillColor={c.accent + '0D'} />
            <Marker coordinate={{ latitude: observer.lat, longitude: observer.lon }} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
              <View style={[styles.me, { backgroundColor: c.accent }]} />
            </Marker>
          </>
        ) : null}
        {history && history.length > 1
          ? history.slice(1).map((p, i) => (
            <Polyline key={i} coordinates={[history[i], p]} strokeColor={altColor(p.altFt ?? 0)} strokeWidth={3} />
          ))
          : null}
        {ahead && ahead.length > 1 ? <Polyline coordinates={ahead} strokeColor={c.text3} strokeWidth={1.5} lineDashPattern={[4, 6]} /> : null}
        {objects.map((o) => {
          const sel = o.id === selectedId;
          return (
            <Marker key={o.id} coordinate={{ latitude: o.lat, longitude: o.lon }} onPress={(e) => { e.stopPropagation?.(); onSelect(o.id); }}
              flat anchor={{ x: 0.5, y: 0.5 }} rotation={o.kind === 'air' ? (o.track ?? 0) : 0} tracksViewChanges={false}>
              {o.kind === 'air' ? (
                <View style={[styles.plane, { borderBottomColor: sel ? c.accent : c.plane }]} />
              ) : (
                <View style={[styles.sat, { backgroundColor: c.sat, borderColor: sel ? c.accent : c.bg, width: sel ? 14 : 10, height: sel ? 14 : 10 }]} />
              )}
            </Marker>
          );
        })}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  me: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#fff' },
  sat: { borderRadius: 7, borderWidth: 1.5 },
  plane: { width: 0, height: 0, borderLeftWidth: 7, borderRightWidth: 7, borderBottomWidth: 18, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});
