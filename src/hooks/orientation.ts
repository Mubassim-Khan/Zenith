import * as Location from 'expo-location';
import { DeviceMotion } from 'expo-sensors';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cameraDir, pitchRollFromUp } from '@/lib/ar';
import { clamp, R2D, smoothAngle, wrap180, wrap360 } from '@/lib/geo';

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
  /** where the heading comes from: the gyro-fused attitude (smooth) or the bare compass */
  source: 'fused' | 'compass';
  /** raw heading before the user's correction, used to align with the Sun */
  rawHeading: number;
  dragLook: (dxDeg: number, dyDeg: number) => void;
};

const SAMPLE_MS = 33; // ~30 Hz

/** Low-latency while the phone moves, heavy smoothing when it rests: kills jitter without adding lag. */
const adaptive = (delta: number, still: number, span: number) => clamp(still + Math.abs(delta) / span, still, 1);

/**
 * Camera pose from the phone's sensors.
 *  - Short term (smooth, instant): DeviceMotion's fused attitude (gyro + accelerometer, + magnetometer where the
 *    platform provides it). It gives pitch and the camera's yaw without the tilt problems of a bare compass.
 *  - Long term (absolute north): the compass heading from expo-location nudges the fused yaw towards true north slowly,
 *    so the view neither drifts nor jumps when the compass is noisy.
 *  - The fused path validates itself at runtime (pitch must agree with gravity; yaw must turn the same way as the compass).
 *    Until it has, or if the platform's rotation data looks off, the view falls back to compass + gravity as before.
 *  - If no sensor data arrives (web, simulators) it falls back to drag-to-look.
 */
export function useOrientation(active: boolean, compassOffset: number): Orientation {
  const [pose, setPose] = useState({ heading: 0, pitch: 20, roll: 0, accuracy: 0, source: 'compass' as Orientation['source'] });
  const srcRef = useRef<Orientation['source']>('compass');
  const [mode, setMode] = useState<Orientation['mode']>('starting');
  const raw = useRef({ heading: 0, pitch: 20, roll: 0 });
  const got = useRef({ heading: false, motion: false });
  const sign = useRef(0); // gravity sign convention, learned the first time the phone is held upright
  const manual = useRef({ heading: 0, pitch: 20 });
  const offset = useRef(compassOffset);
  offset.current = compassOffset;
  const last = useRef({ h: -1, p: -1, r: -1, t: 0, acc: 0, src: 'compass' as Orientation['source'] });

  const publish = useCallback((accuracy?: number) => {
    if (accuracy !== undefined) last.current.acc = accuracy;
    const h = wrap360(raw.current.heading + offset.current), p = raw.current.pitch, r = raw.current.roll;
    const L = last.current, now = Date.now();
    // skip no-op updates: every publish re-renders the sky
    // ignore sub-0.15 degree changes (sensor noise): every publish re-renders the sky, and a trembling hand needs no more
    if (Math.abs(wrap180(h - L.h)) < 0.15 && Math.abs(p - L.p) < 0.15 && Math.abs(r - L.r) < 0.4 && srcRef.current === L.src && now - L.t < 400) return;
    L.h = h; L.p = p; L.r = r; L.t = now; L.src = srcRef.current;
    setPose({ heading: h, pitch: p, roll: r, accuracy: L.acc, source: srcRef.current });
  }, []);

  useEffect(() => {
    if (!active) return;
    let headingSub: Location.LocationSubscription | undefined;
    let motionSub: { remove: () => void } | undefined;
    let dead = false;
    got.current = { heading: false, motion: false };
    setMode('starting');

    // fused-attitude state
    const fx = {
      compass: null as number | null, // latest smoothed compass heading
      yawSign: 0, // +1 / -1 once learned, 0 = unknown
      corrP: 0, corrN: 0, excite: 0, // evidence for each yaw sign
      prevDevP: null as number | null, prevDevN: null as number | null, prevCompass: null as number | null,
      yawOff: null as number | null, // compass − fused yaw, slowly tracked
      pitchErr: [] as number[], pitchOk: false, pitchBad: false, driftN: 0, // driftN: consecutive samples where fused pitch disagrees with gravity
      devAz: null as number | null,
      errEma: 0, errBad: 0, yawBad: false, // running check that the fused yaw really follows the compass
      votes: 0, voteN: 0, noRotSign: false, // learning the accelerometer's sign convention from the fused attitude
    };

    const fuse = () => {
      const r = raw.current;
      if (fx.pitchOk && fx.yawSign !== 0 && fx.devAz !== null && fx.yawOff !== null) {
        r.heading = wrap360(fx.devAz + fx.yawOff);
      }
    };

    (async () => {
      try {
        if (await DeviceMotion.isAvailableAsync()) {
          try { await DeviceMotion.requestPermissionsAsync(); } catch { /* not needed on most platforms */ }
          DeviceMotion.setUpdateInterval(SAMPLE_MS);
          motionSub = DeviceMotion.addListener((m) => {
            const a = m.accelerationIncludingGravity;
            if (!a) return;
            // rotation is radians on most platforms; treat values that are clearly too large for radians as degrees
            const r0 = m.rotation;
            const deg = !!r0 && Math.max(Math.abs(r0.alpha), Math.abs(r0.beta), Math.abs(r0.gamma)) > 7;
            const k = deg ? Math.PI / 180 : 1;
            const rot = r0 ? { alpha: r0.alpha * k, beta: r0.beta * k, gamma: r0.gamma * k } : undefined;
            // Which way does this platform report gravity (reaction vs. force)? The fused attitude knows where "up" is in device
            // coordinates, so the sign can be read from ANY pose, even a phone pointed at the ground. (The old rule needed the
            // phone to be held upright first, and until then pointing down read as pointing up.)
            if (sign.current === 0 && rot && Number.isFinite(rot.beta) && Number.isFinite(rot.gamma)) {
              const cb = Math.cos(rot.beta), sb = Math.sin(rot.beta), cg = Math.cos(rot.gamma), sg = Math.sin(rot.gamma);
              const an = Math.hypot(a.x, a.y, a.z) || 1;
              const cosv = (a.x * -sg * cb + a.y * sb + a.z * cg * cb) / an;
              if (Math.abs(cosv) > 0.9) { fx.votes += cosv > 0 ? 1 : -1; fx.voteN++; }
              else if (++fx.voteN > 60) fx.noRotSign = true;
              if (fx.voteN >= 12 && Math.abs(fx.votes) >= 10) sign.current = fx.votes > 0 ? 1 : -1;
              else if (fx.voteN >= 12 && fx.voteN > 40) fx.noRotSign = true;
            }
            if (sign.current === 0 && (!rot || fx.noRotSign) && Math.abs(a.y) > 5) sign.current = a.y > 0 ? 1 : -1; // fallback: upright
            const s = sign.current || 1;
            const g = pitchRollFromUp(a.x * s, a.y * s, a.z * s);

            // ---- fused attitude
            let pitch = g.pitch;
            if (rot && Number.isFinite(rot.alpha) && Number.isFinite(rot.beta) && Number.isFinite(rot.gamma) && !fx.pitchBad) {
              const dp = cameraDir(rot.alpha, rot.beta, rot.gamma), dn = cameraDir(-rot.alpha, rot.beta, rot.gamma);
              const rotPitch = Math.asin(clamp(dp.u, -1, 1)) * R2D;
              // does the fused pitch agree with gravity? (only judged once the gravity sign is known)
              if (!fx.pitchOk && sign.current !== 0) {
                fx.pitchErr.push(Math.abs(rotPitch - g.pitch));
                if (fx.pitchErr.length >= 24) {
                  const sorted = [...fx.pitchErr].sort((x, y) => x - y);
                  if (sorted[12] < 12) fx.pitchOk = true; else fx.pitchBad = true;
                }
              }
              // ...and keep checking, at every pose: a platform whose rotation data is only right in some poses (say, near flat) would
              // otherwise leave the view stuck, e.g. never reaching the zenith. On sustained disagreement, fall back to gravity + compass.
              if (fx.pitchOk && sign.current !== 0) {
                fx.driftN = Math.abs(rotPitch - g.pitch) > 20 ? fx.driftN + 1 : 0;
                if (fx.driftN >= 6) { fx.pitchOk = false; fx.pitchBad = true; fx.yawSign = 0; fx.yawOff = null; fx.devAz = null; }
              }
              if (fx.pitchOk) {
                pitch = rotPitch;
                if (Math.hypot(dp.e, dp.n) > 0.06) { // not looking straight up/down
                  const azP = Math.atan2(dp.e, dp.n) * R2D, azN = Math.atan2(dn.e, dn.n) * R2D;
                  // learn which way yaw turns relative to the compass
                  if (fx.yawSign === 0 && !fx.yawBad && fx.compass !== null) {
                    if (fx.prevDevP !== null && fx.prevDevN !== null && fx.prevCompass !== null) {
                      const dc = wrap180(fx.compass - fx.prevCompass);
                      if (Math.abs(dc) > 0.5 && Math.abs(dc) < 40) {
                        fx.corrP += wrap180(azP - fx.prevDevP) * dc; fx.corrN += wrap180(azN - fx.prevDevN) * dc;
                        fx.excite += Math.abs(dc);
                      }
                    }
                    fx.prevDevP = azP; fx.prevDevN = azN; fx.prevCompass = fx.compass;
                    if (fx.excite > 12 && Math.abs(fx.corrP - fx.corrN) > 20) fx.yawSign = fx.corrP > fx.corrN ? 1 : -1;
                  }
                  if (fx.yawSign !== 0) {
                    const az = wrap360(fx.yawSign === 1 ? azP : azN);
                    fx.devAz = fx.devAz === null ? az : smoothAngle(fx.devAz, az, adaptive(wrap180(az - fx.devAz), 0.25, 6));
                    if (fx.yawOff === null && fx.compass !== null) fx.yawOff = wrap180(fx.compass - fx.devAz);
                    // slowly pull towards the compass while the phone is held in a normal viewing posture
                    if (fx.compass !== null && fx.yawOff !== null && Math.abs(dp.u) < 0.9) {
                      fx.yawOff += wrap180(fx.compass - fx.devAz - fx.yawOff) * 0.012;
                    }
                  }
                }
              }
            }
            raw.current.pitch = got.current.motion ? raw.current.pitch + (pitch - raw.current.pitch) * adaptive(pitch - raw.current.pitch, 0.12, 4) : pitch;
            raw.current.roll = got.current.motion ? raw.current.roll + (g.roll - raw.current.roll) * adaptive(wrap180(g.roll - raw.current.roll), 0.12, 8) : g.roll;
            got.current.motion = true;
            fuse();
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
            fx.compass = fx.compass === null ? v : smoothAngle(fx.compass, v, adaptive(wrap180(v - fx.compass), 0.12, 20));
            // is the fused yaw really following the compass? If not (platform reports rotation differently), stop trusting it
            if (fx.yawSign !== 0 && fx.devAz !== null && fx.yawOff !== null) {
              fx.errEma = fx.errEma * 0.85 + Math.abs(wrap180(fx.compass - fx.devAz - fx.yawOff)) * 0.15;
              if (fx.errEma > 22 && ++fx.errBad >= 8) { fx.yawBad = true; fx.yawSign = 0; fx.yawOff = null; fx.devAz = null; }
            }
            srcRef.current = fx.pitchOk && fx.yawSign !== 0 && fx.yawOff !== null ? 'fused' : 'compass';
            // compass-only heading (used until the fused yaw is validated, or if it never is)
            if (!(fx.pitchOk && fx.yawSign !== 0 && fx.yawOff !== null)) {
              raw.current.heading = got.current.heading ? smoothAngle(raw.current.heading, v, adaptive(wrap180(v - raw.current.heading), 0.12, 20)) : v;
            }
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
