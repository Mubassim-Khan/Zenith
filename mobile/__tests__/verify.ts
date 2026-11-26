// Cross-checks the TypeScript orbit engine against skyfield (reference values in expected.json).
// Run: npx tsx __tests__/verify.ts
import * as sat from 'satellite.js';
import { readFileSync } from 'node:fs';
import { makeCtx, predictPasses, satLook, type SatDef } from '../src/lib/orbit';
import { project, pitchRollFromUp } from '../src/lib/ar';
import { planeAt, planeEvent, type RawPlane } from '../src/lib/adsb';
import { destination } from '../src/lib/geo';

const exp = JSON.parse(readFileSync(new URL('./expected.json', import.meta.url), 'utf8'));
const obs = { lat: 31.52, lon: 74.35, altM: 200 };
const def: SatDef = { norad: 25544, name: 'ISS', rec: sat.twoline2satrec(exp.l1, exp.l2), group: 'stations' };
let failed = 0;
const check = (name: string, got: number, want: number, tol: number) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(28)} got ${got.toFixed(3)}  want ${want.toFixed(3)}  (tol ${tol})`);
};

const t0 = Date.parse(exp.t0);
const ctx = makeCtx(new Date(t0), obs);
const l = satLook(def, ctx)!;
check('ISS elevation (deg)', l.el, exp.look.el, 0.1);
check('ISS azimuth (deg)', l.az, exp.look.az, 0.1);
check('ISS range (km)', l.range, exp.look.range, 3);
check('ISS altitude (km)', l.altKm, exp.altKm, 1);
check('ISS speed (km/s)', l.speedKms, exp.speed, 0.01);
check('Sun elevation (deg)', ctx.sunEl, exp.sunEl, 0.3);

// pass prediction vs skyfield find_events(10 deg)
const passes = predictPasses(def, obs, t0, 24, 10);
const rises = exp.events.filter((e: [string, number]) => e[1] === 0).map((e: [string, number]) => Date.parse(e[0]));
const sets = exp.events.filter((e: [string, number]) => e[1] === 2).map((e: [string, number]) => Date.parse(e[0]));
const peaks = exp.events.filter((e: [string, number]) => e[1] === 1).map((e: [string, number]) => Date.parse(e[0]));
check('pass count', passes.length, rises.length, 0);
passes.forEach((p, i) => {
  check(`pass ${i + 1} rise (s off)`, (p.riseT - rises[i]) / 1000, 0, 15);
  check(`pass ${i + 1} peak (s off)`, (p.peakT - peaks[i]) / 1000, 0, 20);
  check(`pass ${i + 1} set  (s off)`, (p.setT - sets[i]) / 1000, 0, 15);
  console.log(`      ${p.visibility.padEnd(8)} peak ${p.peakEl.toFixed(0)}° az ${p.riseAz.toFixed(0)}→${p.setAz.toFixed(0)} visFrom ${p.visFrom ? new Date(p.visFrom).toISOString().slice(11, 19) : '-'}`);
});

// AR projection sanity
const cam = { heading: 90, pitch: 30, hfov: 60, w: 400, h: 800 };
const c = project(90, 30, cam);
check('AR centre x', c.x, 200, 0.5); check('AR centre y', c.y, 400, 0.5);
const right = project(90 + 30, 30, cam);
check('AR +30° az -> right of centre', right.x > 200 && right.inView ? 1 : 0, 1, 0);
check('AR -30° az mirrors it', project(90 - 30, 30, cam).x, 400 - right.x, 0.01);
const up = project(90, 30 + 20, cam);
check('AR up is smaller y', up.y < 400 ? 1 : 0, 1, 0);
check('AR behind not in view', project(270, 30, cam).inView ? 1 : 0, 0, 0);
check('pitch upright', pitchRollFromUp(0, 1, 0).pitch, 0, 0.01);
check('pitch camera up 45', pitchRollFromUp(0, 0.7071, -0.7071).pitch, 45, 0.1);

// plane dead-reckoning: 450 kt heading east at 35000 ft, 20 km north of observer's latitude
const p0 = destination(obs.lat, obs.lon, 0, 20);
const plane: RawPlane = { hex: 'abc123', flight: 'TEST1', lat: p0.lat, lon: p0.lon, alt_geom: 35000, gs: 450, track: 90, baro_rate: 0 };
const now = Date.now();
const a = planeAt(plane, now, now, obs)!;
const b = planeAt(plane, now, now + 60_000, obs)!;
const moved = Math.hypot((b.lon - a.lon) * 111.32 * Math.cos((obs.lat * Math.PI) / 180), b.lat - a.lat);
check('plane moved in 60 s (km)', moved, (450 * 1.852) / 60, 0.3);
check('plane range now (km)', a.rangeKm, Math.hypot(20, 10.668), 0.5);
const ev = planeEvent(plane, now, now, obs)!;
check('plane visible event found', ev ? 1 : 0, 1, 0);
console.log(`      appears in ${((ev.appearT - now) / 1000).toFixed(0)}s at az ${ev.appearAz.toFixed(0)}° el ${ev.appearEl.toFixed(0)}°, closest ${ev.closestKm.toFixed(1)} km`);

console.log(failed ? `\n${failed} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(failed ? 1 : 0);
