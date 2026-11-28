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
