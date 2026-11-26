// Sanity checks for the astronomy layer. Run: npx tsx __tests__/astro.ts
import * as A from 'astronomy-engine';
import { altAz, bodyPositions, eventsCalendar, fixedObjectVisibility, lstDeg, nextReturn, nightFor, NAMED_STARS, PLANETS, raDec, visibilityWindows } from '../src/lib/astro';
import { makeCtx } from '../src/lib/orbit';
const o = { lat: 31.52, lon: 74.35, altM: 200 };
let fail = 0;
const check = (n: string, got: number, want: number, tol: number) => { const ok = Math.abs(got - want) <= tol; if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n.padEnd(34)} ${got.toFixed(3)} vs ${want.toFixed(3)}`); };
const t = new Date('2026-11-26T18:00:00Z');
// 1. fast star transform vs astronomy-engine Horizon (same of-date RA/Dec)
for (const s of NAMED_STARS.filter((x) => ['Sirius', 'Vega', 'Polaris', 'Betelgeuse', 'Canopus'].includes(x.name!))) {
  const mine = altAz(s.ra, s.dec, o.lat, lstDeg(t, o.lon));
  const ref = A.Horizon(t, new A.Observer(o.lat, o.lon, o.altM), s.ra / 15, s.dec, 'normal');
  if (ref.altitude > 0) check(`${s.name} alt`, mine.alt, ref.altitude, 0.05); // below-horizon refraction differs, never drawn
  check(`${s.name} az`, mine.az, ref.azimuth, 0.1);
  const back = raDec(mine.az, ref.altitude, o.lat, lstDeg(t, o.lon));
  if (ref.altitude > 5 && Math.abs(s.dec) < 80) check(`${s.name} inverse ra`, back.ra, s.ra, 0.3);
}
// 2. Sun: astronomy-engine vs satellite.js (validated earlier vs Meeus)
const sun = bodyPositions(t, o).find((b) => b.id === 'sun')!;
check('Sun alt (two libraries)', sun.alt, makeCtx(t, o).sunEl, 0.6);
// 3. Polaris altitude ~ latitude
const pol = NAMED_STARS.find((s) => s.name === 'Polaris')!;
check('Polaris alt ≈ latitude', altAz(pol.ra, pol.dec, o.lat, lstDeg(t, o.lon)).alt, o.lat, 1.0);
// 4. night + windows + events, with timing
let t0 = performance.now();
const n = nightFor(new Date('2026-11-26T12:00:00+05:00'), o);
console.log(`night: sunset ${n.sunset?.toISOString()} astroDusk ${n.astroDusk?.toISOString()} sunrise ${n.sunrise?.toISOString()} moon ${n.moonName} ${(n.moonIllum*100).toFixed(0)}% dark ${n.darkScore}/10  (${(performance.now()-t0).toFixed(0)} ms)`);
t0 = performance.now();
for (const p of PLANETS) {
  const w = visibilityWindows(p.id, o, t, 14);
  const r = w.length ? null : nextReturn(p.id, o, t);
  const f = w[0];
  console.log(`  ${p.name.padEnd(8)} ${w.length} windows/14n  ${f ? `${f.when} ${f.start.toISOString().slice(5,16)}→${f.end.toISOString().slice(11,16)} peak ${f.peakAlt.toFixed(0)}° mag ${f.mag.toFixed(1)}` : `none; returns ${r?.window?.start.toISOString().slice(0,10) ?? '-'} ${r?.reason}`}`);
}
console.log(`planet windows: ${(performance.now() - t0).toFixed(0)} ms`);
t0 = performance.now();
const ev = eventsCalendar(o, t, 90);
console.log(`events (90 d): ${ev.length} in ${(performance.now() - t0).toFixed(0)} ms`);
ev.slice(0, 14).forEach((e) => console.log(`  ${e.date.toISOString().slice(0, 16)}  ${e.kind.padEnd(11)} ${e.title}`));
const sir = fixedObjectVisibility(NAMED_STARS.find((s) => s.name === 'Sirius')!.ra, NAMED_STARS.find((s) => s.name === 'Sirius')!.dec, o, n);
console.log(`Sirius: ${sir.status}, transit ${sir.transit?.toISOString().slice(11,16)} at ${sir.transitAlt.toFixed(0)}°, best ${sir.bestMonth}`);
console.log(fail ? `\n${fail} FAILED` : '\nALL ASTRO CHECKS PASSED');
process.exit(fail ? 1 : 0);
