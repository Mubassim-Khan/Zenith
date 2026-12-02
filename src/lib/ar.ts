import { D2R, R2D, wrap360 } from './geo';

export type Cam = {
  heading: number; // deg, direction the camera looks (true north = 0)
  pitch: number; // deg above horizon the camera looks
  hfov: number; // horizontal field of view, deg
  w: number;
  h: number;
};

export type Projected = {
  x: number;
  y: number;
  inView: boolean;
  /** true when the direction is in front of the camera plane (x/y are only meaningful then) */
  front: boolean;
  /** direction (screen angle, rad, 0 = right, +ccw) towards the object from screen centre; valid even when off screen */
  dirRad: number;
  /** degrees to turn the phone: +right / +up */
  dAz: number;
  dEl: number;
};

const dir = (azDeg: number, elDeg: number) => {
  const a = azDeg * D2R, e = elDeg * D2R;
  return [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)] as const; // east, north, up
};

/** Rectilinear projection of an (az, el) direction onto the camera image. */
export function project(az: number, el: number, cam: Cam): Projected {
  const v = dir(az, el);
  const f = dir(cam.heading, cam.pitch);
  const h = cam.heading * D2R, p = cam.pitch * D2R;
  const r = [Math.cos(h), -Math.sin(h), 0] as const;
  const u = [-Math.sin(h) * Math.sin(p), -Math.cos(h) * Math.sin(p), Math.cos(p)] as const;
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const zc = dot(v, f), xc = dot(v, r), yc = dot(v, u);
  const focal = cam.w / 2 / Math.tan((cam.hfov * D2R) / 2);
  let x = cam.w / 2, y = cam.h / 2;
  let inView = false;
  if (zc > 0.01) {
    x = cam.w / 2 + (xc / zc) * focal;
    y = cam.h / 2 - (yc / zc) * focal;
    inView = x >= 0 && x <= cam.w && y >= 0 && y <= cam.h;
  }
  let dAz = az - cam.heading;
  dAz = ((dAz + 540) % 360) - 180;
  return { x, y, inView, front: zc > 0.01, dirRad: Math.atan2(yc, xc), dAz, dEl: el - cam.pitch };
}

/** Place an off-screen indicator on the screen edge (with margin) along `dirRad`. */
export function edgePoint(dirRad: number, w: number, h: number, margin: number) {
  const cx = w / 2, cy = h / 2;
  const dx = Math.cos(dirRad), dy = -Math.sin(dirRad);
  const sx = dx === 0 ? Infinity : (cx - margin) / Math.abs(dx);
  const sy = dy === 0 ? Infinity : (cy - margin) / Math.abs(dy);
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s, rotateDeg: -dirRad * R2D };
}

export const vfovFor = (hfov: number, w: number, h: number) =>
  2 * Math.atan(Math.tan((hfov * D2R) / 2) * (h / w)) * R2D;

/** Pitch/roll (deg) from an "up" vector measured in device coordinates (any sign convention is fixed by the caller). */
export function pitchRollFromUp(ux: number, uy: number, uz: number) {
  const n = Math.hypot(ux, uy, uz) || 1;
  // back camera looks along -Z of the device
  const pitch = Math.asin(Math.max(-1, Math.min(1, -uz / n))) * R2D;
  const roll = Math.atan2(ux, uy) * R2D;
  return { pitch, roll };
}

/** World direction (east, north, up) the back camera looks along, from W3C-style alpha/beta/gamma in radians. */
export function cameraDir(alpha: number, beta: number, gamma: number) {
  const ca = Math.cos(alpha), sa = Math.sin(alpha), cb = Math.cos(beta), sb = Math.sin(beta), cg = Math.cos(gamma), sg = Math.sin(gamma);
  return { e: -(ca * sg + sa * sb * cg), n: -(sa * sg - ca * sb * cg), u: -(cb * cg) };
}

export const normHeading = wrap360;

// ------------------------------------------------------------------ device attitude → where the camera looks
type V3 = { e: number; n: number; u: number };
/** The device's attitude as two world directions (east/north/up): the back camera (−Z) and the top edge of the screen (+Y),
 *  plus the world "up" expressed in device coordinates (for roll). */
export type Attitude = { cam: V3; top: V3; upDev: { x: number; y: number; z: number } };

/**
 * From W3C-convention Euler angles (radians): R = Rz(alpha)·Rx(beta)·Ry(gamma), world = east/north/up.
 * expo-sensors' DeviceMotion.rotation is exactly this on Android (it is TYPE_ROTATION_VECTOR, a gyro + accelerometer +
 * magnetometer fusion, put through getOrientation with alpha = −azimuth, beta = −pitch). On iOS it is CoreMotion's attitude
 * in an x-magnetic-north frame, which is the same angles with yaw measured from east: alpha = yaw + 90°.
 */
export function attitudeFromEuler(alpha: number, beta: number, gamma: number): Attitude {
  const ca = Math.cos(alpha), sa = Math.sin(alpha), cb = Math.cos(beta), sb = Math.sin(beta), cg = Math.cos(gamma), sg = Math.sin(gamma);
  return {
    cam: { e: -(ca * sg + sa * sb * cg), n: -(sa * sg - ca * sb * cg), u: -(cb * cg) },
    top: { e: -sa * cb, n: ca * cb, u: sb },
    upDev: { x: -cb * sg, y: sb, z: cb * cg },
  };
}

/**
 * From raw vectors in device coordinates (x right, y top edge, z out of the screen): `up` points away from the ground (the
 * negated gravity), `mag` is the magnetic field. The same construction as Android's SensorManager.getRotationMatrix.
 * Returns null when the two are (nearly) parallel or missing.
 */
export function attitudeFromVectors(up: { x: number; y: number; z: number }, mag: { x: number; y: number; z: number }): Attitude | null {
  const un = Math.hypot(up.x, up.y, up.z);
  if (!(un > 1e-6)) return null;
  const U = [up.x / un, up.y / un, up.z / un];
  // east = mag × up
  let E = [mag.y * U[2] - mag.z * U[1], mag.z * U[0] - mag.x * U[2], mag.x * U[1] - mag.y * U[0]];
  const en = Math.hypot(E[0], E[1], E[2]);
  if (!(en > 1e-6)) return null;
  E = E.map((v) => v / en);
  // north = up × east
  const N = [U[1] * E[2] - U[2] * E[1], U[2] * E[0] - U[0] * E[2], U[0] * E[1] - U[1] * E[0]];
  return {
    cam: { e: -E[2], n: -N[2], u: -U[2] },
    top: { e: E[1], n: N[1], u: U[1] },
    upDev: { x: U[0], y: U[1], z: U[2] },
  };
}

/**
 * Heading/pitch/roll (degrees) of the view the sky should show. The heading is the camera's compass direction, blended
 * smoothly into the direction the top of the screen faces away from as the camera nears the zenith or nadir, so pointing
 * straight up never makes the heading spin (the camera's own azimuth is undefined there).
 */
export function lookFrom(a: Attitude) {
  const u = Math.max(-1, Math.min(1, a.cam.u));
  const pitch = Math.asin(u) * R2D;
  const cp = Math.sqrt(1 - u * u);
  // for a level-rolled phone: cam_h = cos(p)·d, top_h = −sin(p)·d  ⇒  d = cos(p)·cam_h − sin(p)·top_h
  const e = cp * a.cam.e - u * a.top.e, n = cp * a.cam.n - u * a.top.n;
  const heading = wrap360(Math.atan2(e, n) * R2D);
  const roll = Math.atan2(a.upDev.x, a.upDev.y) * R2D;
  return { heading, pitch, roll };
}

/**
 * One-euro filter (Casiez et al. 2012): a low-pass whose cutoff rises with speed. Holding still → heavy smoothing, no jitter;
 * turning → the cutoff opens up, so there is almost no lag. `angle` unwraps 0/360.
 */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  constructor(public minCutoff = 0.6, public beta = 0.02, public dCutoff = 1.2, private angle = false) {}
  private static alpha(cutoff: number, dt: number) { const r = 2 * Math.PI * cutoff * dt; return r / (r + 1); }
  reset() { this.x = null; this.dx = 0; }
  filter(value: number, tMs: number) {
    if (this.x === null) { this.x = value; this.t = tMs; this.dx = 0; return value; }
    const dt = Math.min(0.5, Math.max(1e-3, (tMs - this.t) / 1000));
    this.t = tMs;
    let v = value;
    if (this.angle) v = this.x + (((value - this.x + 540) % 360) - 180);
    const rawDx = (v - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (v - this.x);
    if (this.angle) this.x = wrap360(this.x);
    return this.x;
  }
}
