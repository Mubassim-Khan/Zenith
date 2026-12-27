// The fast pass scan and the "leave it alone until it can be back" sieve must give exactly what checking every step gives.
// Run: npx tsx __tests__/scan.ts
import { readFileSync } from 'node:fs';
import * as sat from 'satellite.js';
import { makeCtx, periodMinutes, predictPasses, satLook, Sieve, toGd, type SatDef } from '../src/lib/orbit';

let fails = 0;
const check = (n: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

const load = (file: string) => {
  const L = readFileSync(new URL(`./fixtures/${file}.txt`, import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean), out: SatDef[] = [];
  for (let i = 0; i + 2 < L.length; i += 3) { const rec = sat.twoline2satrec(L[i + 1], L[i + 2]); if (!rec.error) out.push({ norad: +L[i + 2].slice(2, 7), name: L[i].trim(), rec, group: file }); }
  return out;
};
// bright, stations, weather (some geostationary), Starlink and Galileo: low, high, round and stretched orbits
const sats = load('orbits');
const from = (sats[0].rec.jdsatepoch - 2440587.5) * 86400e3 + 3600e3;
const places = [{ lat: 31.5, lon: 74.3, altM: 200 }, { lat: 69.6, lon: 18.9, altM: 0 }, { lat: -33.9, lon: 151.2, altM: 50 }, { lat: 0, lon: -78, altM: 2800 }];

/** the old way: every 30 s, all day */
function full(def: SatDef, o: (typeof places)[0], minEl: number) {
  const gd = toGd(o), STEP = 30_000, end = from + 86400e3, out: [number, number][] = [];
  const el = (t: number) => { const d = new Date(t), pv = sat.propagate(def.rec, d); return pv && Number.isFinite(pv.position.x) ? (sat.ecfToLookAngles(gd, sat.eciToEcf(pv.position, sat.gstime(d))).elevation * 180) / Math.PI : -90; };
  const cross = (a: number, b: number, up: boolean) => { for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if ((el(m) >= minEl) === up) b = m; else a = m; } return (a + b) / 2; };
  let prev = el(from), rise: number | null = prev >= minEl ? from : null;
  for (let t = from + STEP; t <= end + STEP; t += STEP) {
    const e = el(t);
    if (rise === null && prev < minEl && e >= minEl) rise = cross(t - STEP, t, true);
    else if (rise !== null && prev >= minEl && e < minEl) { out.push([rise, cross(t - STEP, t, false)]); rise = null; }
    prev = e;
  }
  return out.filter((p) => p[0] <= end);
}

let slow = 0, fast = 0, passes = 0, missing = 0, extra = 0, worst = 0;
for (const o of places) for (const minEl of [0, 10, 30]) for (const s of sats) {
  let t = performance.now(); const a = full(s, o, minEl); slow += performance.now() - t;
  t = performance.now(); const b = predictPasses(s, o, from, 24, minEl).filter((p) => p.setT <= from + 86400e3 + 30_000); fast += performance.now() - t;
  passes += a.length;
  if (a.length > b.length) missing += a.length - b.length; else extra += b.length - a.length;
  if (a.length === b.length) a.forEach((p, i) => { worst = Math.max(worst, Math.abs(p[0] - b[i].riseT), Math.abs(p[1] - b[i].setT)); });
}
check(`every pass is found: ${sats.length} satellites, 4 places, 3 horizons, ${passes} passes`, missing === 0 && extra === 0, { missing, extra });
check('rise and set times agree to a tenth of a second', worst < 100, Math.round(worst));
console.log(`      full scan ${(slow / 1000).toFixed(1)} s, new scan ${(fast / 1000).toFixed(1)} s: ${(slow / fast).toFixed(1)}x less work (the new one also works out each pass's details)`);

// the live list, second by second for 20 minutes and then minute by minute for a day
const o = places[0], sieve = new Sieve(o), leo = sats.filter((s) => periodMinutes(s.rec) < 225);
let bad = 0, tFull = 0, tSieve = 0;
for (let i = 0; i < 1200 + 1440; i++) {
  const ctx = makeCtx(new Date(from + (i < 1200 ? i * 1000 : 1200e3 + (i - 1200) * 60e3)), o);
  let t = performance.now(); const a = sats.map((s) => ({ s, l: satLook(s, ctx) })).filter((x) => x.l && x.l.el >= -1); tFull += performance.now() - t;
  t = performance.now(); const b = sieve.looks(sats, ctx); tSieve += performance.now() - t;
  if (a.length !== b.length || a.some((x, k) => x.s !== b[k].s || x.l!.el !== b[k].l.el)) bad++;
}
check('the live list is identical at every moment', bad === 0, bad);
check('... also after the clock is moved back', sieve.looks(leo, makeCtx(new Date(from), o)).length === leo.filter((s) => (satLook(s, makeCtx(new Date(from), o))?.el ?? -90) >= -1).length);
console.log(`      ${sats.length} satellites every tick ${(tFull / 2640).toFixed(2)} ms, sieved ${(tSieve / 2640).toFixed(2)} ms: ${(tFull / tSieve).toFixed(1)}x less work`);

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log('\nALL SCAN CHECKS PASSED');
