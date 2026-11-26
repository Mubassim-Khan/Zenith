import * as Location from 'expo-location';
import { DeviceMotion } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pitchRollFromUp } from '@/lib/ar';
import { clamp, smoothAngle, wrap360 } from '@/lib/geo';

export type Orientation = {
  /** direction the back camera looks, degrees from true north (includes the user's compass correction) */
  heading: number;
  /** degrees above the horizon the camera looks */
  pitch: number;
  /** device roll, degrees (0 = upright portrait) */
  roll: number;
  /** compass calibration: 3 high … 0 none (unknown on some platforms) */
  accuracy: number;
  /** 'sensors' = real compass + motion, 'touch' = drag-to-look fallback */
  mode: 'sensors' | 'touch' | 'starting';
  /** raw heading before the user's correction, used to align with the Sun */
  rawHeading: number;
  dragLook: (dxDeg: number, dyDeg: number) => void;
};

/**
 * Camera pose from the phone's sensors.
 *  - heading: expo-location compass (true north when location permission is granted)
 *  - pitch/roll: gravity from DeviceMotion. Whether the accelerometer reports gravity or its reaction differs between
 *    platforms, so the sign is learned the first time the phone is held upright (top edge up => "up" has +Y).
 *  - If no sensor data arrives (web, simulators) it falls back to drag-to-look.
 */
export function useOrientation(active: boolean, compassOffset: number): Orientation {
  const [pose, setPose] = useState({ heading: 0, pitch: 20, roll: 0, accuracy: 0 });
  const [mode, setMode] = useState<Orientation['mode']>('starting');
  const raw = useRef({ heading: 0, pitch: 20, roll: 0 });
  const got = useRef({ heading: false, motion: false });
  const sign = useRef(0);
  const manual = useRef({ heading: 0, pitch: 20 });
  const offset = useRef(compassOffset);
  offset.current = compassOffset;

  const publish = useCallback((accuracy?: number) => {
    setPose((p) => ({
      heading: wrap360(raw.current.heading + offset.current),
      pitch: raw.current.pitch,
      roll: raw.current.roll,
      accuracy: accuracy ?? p.accuracy,
    }));
  }, []);

  useEffect(() => {
    if (!active) return;
    let headingSub: Location.LocationSubscription | undefined;
    let motionSub: { remove: () => void } | undefined;
    let dead = false;
    got.current = { heading: false, motion: false };
    setMode('starting');

    (async () => {
      try {
        if (await DeviceMotion.isAvailableAsync()) {
          try { await DeviceMotion.requestPermissionsAsync(); } catch { /* not needed on most platforms */ }
          DeviceMotion.setUpdateInterval(60);
          motionSub = DeviceMotion.addListener((m) => {
            const a = m.accelerationIncludingGravity;
            if (!a) return;
            if (sign.current === 0 && Math.abs(a.y) > 5) sign.current = a.y > 0 ? 1 : -1;
            const s = sign.current || 1;
            const { pitch, roll } = pitchRollFromUp(a.x * s, a.y * s, a.z * s);
            raw.current.pitch = got.current.motion ? raw.current.pitch + (pitch - raw.current.pitch) * 0.3 : pitch;
            raw.current.roll = got.current.motion ? raw.current.roll + (roll - raw.current.roll) * 0.3 : roll;
            got.current.motion = true;
            if (got.current.heading) { setMode('sensors'); publish(); }
          });
        }
      } catch { /* fall back to touch */ }
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted || (await Location.requestForegroundPermissionsAsync()).granted) {
          headingSub = await (Location.watchHeadingAsync as any)((h: Location.LocationHeadingObject) => {
            if (dead) return;
            const v = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
            raw.current.heading = got.current.heading ? smoothAngle(raw.current.heading, v, 0.25) : v;
            got.current.heading = true;
            if (got.current.motion) { setMode('sensors'); publish(h.accuracy); }
          }, undefined, { headingFilter: 0 } as any);
        }
      } catch { /* fall back to touch */ }
    })();

    const fallback = setTimeout(() => {
      if (!dead && !(got.current.heading && got.current.motion)) setMode('touch');
    }, 2500);

    return () => { dead = true; clearTimeout(fallback); headingSub?.remove(); motionSub?.remove(); };
  }, [active, publish]);

  // republish when the user's correction changes while sensors are live
  useEffect(() => { if (got.current.heading) publish(); }, [compassOffset, publish]);

  const dragLook = useCallback((dx: number, dy: number) => {
    manual.current.heading = wrap360(manual.current.heading - dx);
    manual.current.pitch = clamp(manual.current.pitch + dy, -20, 89);
    raw.current.heading = manual.current.heading;
    raw.current.pitch = manual.current.pitch;
    raw.current.roll = 0;
    setMode('touch');
    setPose((p) => ({ ...p, heading: raw.current.heading, pitch: raw.current.pitch, roll: 0 }));
  }, []);

  return { ...pose, mode, rawHeading: raw.current.heading, dragLook };
}
