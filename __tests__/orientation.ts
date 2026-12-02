// Camera-direction maths behind phone-pointing mode. Run: npx tsx __tests__/orientation.ts
import { attitudeFromEuler, attitudeFromVectors, cameraDir, lookFrom, OneEuro } from '../src/lib/ar';

const D = Math.PI / 180;
let fail = 0;
const check = (name: string, got: number, want: number, tol = 0.01) => {
  const ok = Math.abs(got - want) <= tol; if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(44)} got ${got.toFixed(3)}  want ${want}`);
};
const pitch = (a: number, b: number, g: number) => Math.asin(cameraDir(a * D, b * D, g * D).u) / D;
const az = (a: number, b: number, g: number) => { const d = cameraDir(a * D, b * D, g * D); return (Math.atan2(d.e, d.n) / D + 360) % 360; };

check('flat, screen up: camera looks at the ground', pitch(0, 0, 0), -90);
check('flat, screen down: camera looks at the sky', pitch(0, 180, 0), 90);
check('upright, facing north: horizon', pitch(0, 90, 0), 0);
check('upright, facing north: azimuth 0', az(0, 90, 0), 0);
check('tilted back 45 deg: 45 above horizon', pitch(0, 135, 0), 45);
check('tilted forward 45 deg: 45 below horizon', pitch(0, 45, 0), -45);
check('upright, turned to face east (alpha 270)', az(270, 90, 0), 90);
check('upright, turned to face west (alpha 90)', az(90, 90, 0), 270);
check('upright, facing south (alpha 180)', az(180, 90, 0), 180);
// ---- full attitude → sky view (the path phone-pointing mode now uses)
const look = (a: number, b: number, g: number) => lookFrom(attitudeFromEuler(a * D, b * D, g * D));
const angErr = (x: number, y: number) => Math.abs(((x - y + 540) % 360) - 180);
const checkAng = (name: string, got: number, want: number, tol = 0.01) => check(name, angErr(got, want), 0, tol);
check('pitch: upright = horizon', look(0, 90, 0).pitch, 0);
check('pitch: tilted back 60 = 60 up', look(0, 150, 0).pitch, 60);
check('pitch: pointing at the zenith = 90 up', look(0, 180, 0).pitch, 90, 0.01);
// Android reports beta only in [-90, 90]: the same "60 up" pose arrives as beta 30, gamma 180, alpha + 180
check('pitch: folded Android angles, 60 up', look(180, 30, 180).pitch, 60, 0.01);
checkAng('heading: folded Android angles keep facing north', look(180, 30, 180).heading, 0, 0.01);
checkAng('heading: facing east, tilted back 60', look(270, 150, 0).heading, 90, 0.01);
// near the zenith the camera azimuth is undefined; the view keeps the direction you tilted up from
checkAng('heading: 89.5 up facing west stays west', look(90, 179.5, 0).heading, 270, 0.01);
checkAng('heading: 89.5 down facing south stays south', look(180, 0.5, 0).heading, 180, 0.01);
check('roll: upright portrait = 0', look(0, 90, 0).roll, 0, 0.01);

// raw vectors (fallback path): up + magnetic field in device coordinates must give the same answer
const fromVec = (up: [number, number, number], mag: [number, number, number]) => {
  const a = attitudeFromVectors({ x: up[0], y: up[1], z: up[2] }, { x: mag[0], y: mag[1], z: mag[2] });
  return a ? lookFrom(a) : null;
};
// phone upright facing north: up = +y; field points north (into the screen = −z) and down (−y) in the northern hemisphere
const v1 = fromVec([0, 9.8, 0], [0, -30, -25])!;
check('vectors: upright facing north → pitch 0', v1.pitch, 0, 0.01);
checkAng('vectors: upright facing north → heading 0', v1.heading, 0, 0.01);
// same phone turned to face east: north is now to the left (−x)
const v2 = fromVec([0, 9.8, 0], [-25, -30, 0])!;
checkAng('vectors: upright facing east → heading 90', v2.heading, 90, 0.01);
// tilted back 45: up = (0, sin45, −sin45)… camera looks 45 up
const s45 = Math.SQRT1_2;
const v3 = fromVec([0, 9.8 * s45, -9.8 * s45], [0, -30 * s45 + 25 * s45, -25 * s45 - 30 * s45])!;
check('vectors: tilted back 45 → 45 up', v3.pitch, 45, 0.01);
const sn = Math.sin(20 * D), cs = Math.cos(20 * D);
check('vectors: top tipped 20 to the right → roll -20', fromVec([-9.8 * sn, 9.8 * cs, 0], [0, -30, -25])!.roll, -20, 0.01);
checkAng('vectors: tilted back 45 → still north', v3.heading, 0, 0.01);

// one-euro filter: tremor is damped, a real turn is followed
{
  const f = new OneEuro(0.45, 0.02, 1.2, true);
  let out = 0, maxDev = 0;
  for (let i = 0; i < 300; i++) { out = f.filter(10 + Math.sin(i * 2.1) * 1.5, i * 20); if (i > 50) maxDev = Math.max(maxDev, angErr(out, 10)); }
  check('one-euro: ±1.5 deg tremor damped below 0.3', maxDev < 0.3 ? 1 : 0, 1);
  for (let i = 0; i < 50; i++) out = f.filter(100, 6000 + i * 20);
  check('one-euro: 90 deg turn reached within 1 s', angErr(out, 100) < 1 ? 1 : 0, 1);
  const g = new OneEuro(0.45, 0.02, 1.2, true);
  g.filter(358, 0); let w = 0; for (let i = 1; i < 100; i++) w = g.filter(2, i * 20);
  checkAng('one-euro: crosses 0/360 the short way', w, 2, 0.05);
}
if (fail) { console.log(`${fail} FAILED`); process.exit(1); }
console.log('ALL ORIENTATION CHECKS PASSED');
