// Camera-direction maths behind phone-pointing mode. Run: npx tsx __tests__/orientation.ts
import { cameraDir } from '../src/lib/ar';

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
if (fail) { console.log(`${fail} FAILED`); process.exit(1); }
console.log('ALL ORIENTATION CHECKS PASSED');
