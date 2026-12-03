import * as Location from 'expo-location';
import { Accelerometer, DeviceMotion, Magnetometer } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { attitudeFromEuler, attitudeFromVectors, lookFrom, OneEuro, type Attitude } from '@/lib/ar';
import { clamp, wrap180, wrap360 } from '@/lib/geo';

export type Smoothing = 'responsive' | 'balanced' | 'steady';

export type Pose = { heading: number; pitch: number; roll: number; t: number };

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
  /** 'fused' = the platform's gyro-stabilised attitude, 'compass' = raw magnetometer + accelerometer */
  source: 'fused' | 'compass';
  /** raw heading before the user's correction, used to align with the Sun */
  rawHeading: number;
  /**
   * The latest filtered pose, updated on every sensor sample without re-rendering. Animation loops call this once per
   * frame; the `heading`/`pitch`/`roll` fields above are a slower (~4 Hz) copy meant for text. Stable across renders.
   */
  getPose: () => Pose;
  dragLook: (dxDeg: number, dyDeg: number) => void;
};

const SAMPLE_MS = 20; // 50 Hz: the filter needs dense samples to tell tremor from turning
const TEXT_MS = 250;

/** one-euro settings: minimum cutoff (Hz) when still, and how fast the cutoff opens with angular speed */
const TUNING: Record<Smoothing, { min: number; beta: number }> = {
  responsive: { min: 1.1, beta: 0.03 },
  balanced: { min: 0.45, beta: 0.02 },
  steady: { min: 0.2, beta: 0.012 },
};

type V = { x: number; y: number; z: number };
const lp = (prev: V | null, next: V, k: number): V => (prev ? { x: prev.x + (next.x - prev.x) * k, y: prev.y + (next.y - prev.y) * k, z: prev.z + (next.z - prev.z) * k } : next);

/**
 * Camera pose from the phone's sensors, with no guessing at runtime:
 *  - Primary: DeviceMotion.rotation. On Android that is TYPE_ROTATION_VECTOR (gyro + accelerometer + magnetometer fused by
 *    the OS, referenced to magnetic north); on iOS it is CoreMotion's attitude in a magnetic-north frame. Both are smooth,
 *    tilt-proof, and give the full 3D direction of the back camera, so pointing at the zenith really shows the zenith.
 *  - The fused pitch is checked against gravity once at the start (and kept checked); if a device reports nonsense, the
 *    pose is rebuilt from the raw magnetometer + accelerometer instead (the same maths Android's own compass uses).
 *  - expo-location's heading is NOT used for direction: on Android it is the azimuth of the phone's top edge, which is
 *    undefined when the phone is held upright and was the source of the shaking. It only supplies the magnetic declination
 *    (true north − magnetic north) and the calibration accuracy.
 *  - A one-euro filter removes hand tremor while still following real turns with almost no lag.
 *  - If there is no motion sensor at all (web, simulators) it falls back to drag-to-look; a slow first sample is waited for.
 */
export function useOrientation(active: boolean, compassOffset: number, smoothing: Smoothing = 'balanced'): Orientation {
  const [pose, setPose] = useState({ heading: 0, pitch: 20, roll: 0, accuracy: 0, rawHeading: 0, source: 'fused' as Orientation['source'] });
  const [mode, setMode] = useState<Orientation['mode']>('starting');
  const poseRef = useRef<Pose>({ heading: 0, pitch: 20, roll: 0, t: 0 });
  const rawHeading = useRef(0);
  const offset = useRef(compassOffset);
  const tuning = useRef(TUNING[smoothing]);
  useEffect(() => { tuning.current = TUNING[smoothing]; }, [smoothing]);
  const filters = useRef({ h: new OneEuro(0.45, 0.02, 1.2, true), p: new OneEuro(0.45, 0.02), r: new OneEuro(0.8, 0.02, 1.2, true) });

  useEffect(() => {
    if (!active) return;
    let dead = false;
    const subs: { remove: () => void }[] = [];
    let headingSub: Location.LocationSubscription | undefined;
    const F = filters.current;
    F.h.reset(); F.p.reset(); F.r.reset();

    const st = {
      decl: 0, // true − magnetic north, degrees
      accuracy: 0,
      got: false,
      lastText: 0,
      source: 'fused' as Orientation['source'],
      // fused-attitude validation against gravity
      checks: [] as number[], fusedOk: null as boolean | null, badRun: 0,
      up: null as V | null, // smoothed "up" in device coordinates
      mag: null as V | null, // smoothed magnetic field in device coordinates
      lastFused: 0,
      lastSample: 0, // time of the last pose sample, for the "no sensors" fallback
      subscribed: false, // at least one motion sensor listener is attached
    };

    const emit = (att: Attitude, source: Orientation['source']) => {
      if (dead) return;
      const now = Date.now();
      const look = lookFrom(att);
      const tn = tuning.current;
      F.h.minCutoff = tn.min; F.h.beta = tn.beta; F.p.minCutoff = tn.min; F.p.beta = tn.beta;
      const mag = F.h.filter(look.heading, now);
      const pitch = F.p.filter(look.pitch, now);
      const roll = F.r.filter(look.roll, now);
      const raw = wrap360(mag + st.decl);
      rawHeading.current = raw;
      const heading = wrap360(raw + offset.current);
      poseRef.current = { heading, pitch, roll, t: now };
      st.lastSample = now;
      if (!st.got) { st.got = true; setMode('sensors'); }
      if (now - st.lastText > TEXT_MS || source !== st.source) {
        st.lastText = now; st.source = source;
        setPose({ heading, pitch, roll, accuracy: st.accuracy, rawHeading: raw, source });
      }
    };

    // Raw-vector fallback: up (from gravity) + magnetometer. Used only when the fused attitude is missing or failed its check.
    const emitFromVectors = () => {
      if (!st.up || !st.mag) return;
      if (st.fusedOk === true && Date.now() - st.lastFused < 400) return; // the fused path is alive and trusted
      const att = attitudeFromVectors(st.up, st.mag);
      if (att) emit(att, 'compass');
    };

    (async () => {
      let motion = false;
      try { motion = await DeviceMotion.isAvailableAsync(); } catch { /* no motion */ }
      if (dead) return;
      // Some platforms (the web shim, some emulators) say motion is available but then cannot subscribe: treat that as "no motion"
      // and fall through to the accelerometer / drag-to-look paths instead of throwing.
      if (motion) try {
        try { await DeviceMotion.requestPermissionsAsync(); } catch { /* not needed on most platforms */ }
        DeviceMotion.setUpdateInterval(SAMPLE_MS);
        st.subscribed = true;
        subs.push(DeviceMotion.addListener((m) => {
          const a = m.accelerationIncludingGravity;
          // expo reports gravity pointing DOWN on both platforms (Android's value is accelerometer − 2·gravity), so up = −a
          if (a && Number.isFinite(a.x)) st.up = lp(st.up, { x: -a.x, y: -a.y, z: -a.z }, 0.2);
          const r0 = m.rotation;
          if (!r0 || !Number.isFinite(r0.alpha) || !Number.isFinite(r0.beta) || !Number.isFinite(r0.gamma) || st.fusedOk === false) { emitFromVectors(); return; }
          // radians on Android and iOS; the web shim reports degrees
          const k = Math.max(Math.abs(r0.alpha), Math.abs(r0.beta), Math.abs(r0.gamma)) > 7 ? Math.PI / 180 : 1;
          const alpha = r0.alpha * k + (Platform.OS === 'ios' ? Math.PI / 2 : 0);
          const att = attitudeFromEuler(alpha, r0.beta * k, r0.gamma * k);
          // sanity check: the fused camera pitch must agree with gravity
          if (st.up) {
            const n = Math.hypot(st.up.x, st.up.y, st.up.z) || 1;
            const gp = Math.asin(clamp(-st.up.z / n, -1, 1)) * 180 / Math.PI;
            const fp = Math.asin(clamp(att.cam.u, -1, 1)) * 180 / Math.PI;
            const d = Math.abs(gp - fp);
            if (st.fusedOk === null) {
              st.checks.push(d);
              if (st.checks.length >= 15) {
                const s = [...st.checks].sort((x, y) => x - y);
                st.fusedOk = s[7] < 15;
              }
            } else {
              st.badRun = d > 30 ? st.badRun + 1 : 0;
              if (st.badRun > 40) st.fusedOk = false; // ~1 s of sustained disagreement (brief spikes are just hand acceleration)
            }
          }
          if (st.fusedOk === false) { emitFromVectors(); return; }
          st.lastFused = Date.now();
          emit(att, 'fused');
        }));
      } catch { motion = false; }
      if (dead) return;
      if (!motion) {
        // no fused attitude: accelerometer for gravity. Android reports the reaction (up), iOS the raw pull (down).
        const s = Platform.OS === 'ios' ? -1 : 1;
        try {
          if (await Accelerometer.isAvailableAsync()) {
            Accelerometer.setUpdateInterval(SAMPLE_MS);
            st.subscribed = true;
            subs.push(Accelerometer.addListener((a) => { st.up = lp(st.up, { x: a.x * s, y: a.y * s, z: a.z * s }, 0.2); emitFromVectors(); }));
          }
        } catch { /* none */ }
      }
      // magnetometer for the fallback path (and for phones whose fused attitude failed the check)
      try {
        if (!dead && await Magnetometer.isAvailableAsync()) {
          Magnetometer.setUpdateInterval(SAMPLE_MS * 2);
          const useVectors = !motion;
          subs.push(Magnetometer.addListener((v) => { st.mag = lp(st.mag, v, 0.25); if (useVectors) emitFromVectors(); }));
        }
      } catch { /* none */ }
      if (dead) { subs.forEach((x) => x.remove()); return; }
      // genuinely no motion sensor (web, some emulators): drag-to-look straight away, no waiting
      if (!st.subscribed) setMode('touch');
      // declination + calibration accuracy only
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!dead && (perm.granted || (await Location.requestForegroundPermissionsAsync()).granted)) {
          headingSub = await Location.watchHeadingAsync((h) => {
            if (h.trueHeading >= 0 && h.magHeading >= 0) st.decl = wrap180(h.trueHeading - h.magHeading);
            st.accuracy = h.accuracy ?? st.accuracy;
          });
          if (dead) headingSub.remove();
        }
      } catch { /* declination stays 0 */ }
    })();

    // Sensors are attached but silent. After the app comes back from the background (or on a cold start) Android can take a
    // few seconds to deliver the first sample; that used to trip a 2.5 s timer and flash "no gyroscope on this device".
    // Now: only give up after 8 s of silence while the app is actually in the foreground, re-armed on every resume, and
    // switch back to the sensors by themselves the moment samples arrive again.
    let fallback: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      if (fallback) clearTimeout(fallback);
      const since = Date.now();
      fallback = setTimeout(() => {
        if (dead || AppState.currentState !== 'active') return;
        if (st.lastSample < since) { st.got = false; setMode('touch'); }
      }, 8000);
    };
    arm();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') { F.h.reset(); F.p.reset(); F.r.reset(); arm(); }
      else if (fallback) clearTimeout(fallback);
    });
    return () => { dead = true; if (fallback) clearTimeout(fallback); appSub.remove(); subs.forEach((x) => x.remove()); headingSub?.remove(); setMode('starting'); };
  }, [active]);

  // apply a new compass correction straight away (also to the pose animation loops read)
  useEffect(() => {
    offset.current = compassOffset;
    const p = poseRef.current;
    if (!p.t) return;
    poseRef.current = { ...p, heading: wrap360(rawHeading.current + compassOffset) };
  }, [compassOffset]);

  const dragLook = useCallback((dx: number, dy: number) => {
    const p = poseRef.current;
    const heading = wrap360(p.heading - dx), pitch = clamp(p.pitch + dy, -20, 89);
    poseRef.current = { heading, pitch, roll: 0, t: Date.now() };
    rawHeading.current = heading;
    setMode('touch');
    setPose((s) => ({ ...s, heading, pitch, roll: 0, rawHeading: heading }));
  }, []);
  const getPose = useCallback(() => poseRef.current, []);

  return { ...pose, mode, getPose, dragLook };
}
