// The planet windows are read off a curve instead of worked out exactly every 10 minutes: they must come out the same.
// Run: npx tsx __tests__/windows.ts
import * as A from 'astronomy-engine';
import { bodyMeta, visibilityWindows, type BodyId } from '../src/lib/astro';

const LIMIT: Record<string, number> = { mercury: -4, venus: -3, jupiter: -6, mars: -8, saturn: -8, moon: 2, uranus: -15, neptune: -18 };
const IDS = Object.keys(LIMIT) as BodyId[];
let fails = 0, n = 0, off = 0, worst = 0, slow = 0, fast = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

for (const o of [{ lat: 31.52, lon: 74.35, altM: 200 }, { lat: 64.1, lon: -21.9, altM: 0 }, { lat: -36.8, lon: 174.8, altM: 0 }]) {
  const obs = new A.Observer(o.lat, o.lon, o.altM);
  const alt = (b: A.Body, d: Date) => { const e = A.Equator(b, d, obs, true, true); return A.Horizon(d, obs, e.ra, e.dec, 'normal').altitude; };
  for (const from of ['2026-03-10T00:00:00Z', '2026-12-20T00:00:00Z']) for (const id of IDS) {
    let t0 = performance.now();
    const got = visibilityWindows(id, o, new Date(from), 8);
    fast += performance.now() - t0; t0 = performance.now();
    const want: { s: number; e: number; p: number }[] = [];
    for (let k = 0; k < 8; k++) {
      const noon = new Date(from); noon.setDate(noon.getDate() + k); noon.setHours(12, 0, 0, 0);
      let cur: { s: number; e: number; p: number } | null = null;
      const flush = () => { if (cur && cur.e - cur.s >= 15 * 60e3) want.push(cur); cur = null; };
      for (let t = noon.getTime(); t <= noon.getTime() + 24 * 3600e3; t += 600e3) {
        const d = new Date(t);
        if (alt(A.Body.Sun, d) > LIMIT[id]) { flush(); continue; }
        const h = alt(bodyMeta(id)!.body, d);
        if (h >= 8) { cur ??= { s: t, e: t, p: h }; cur.e = t; cur.p = Math.max(cur.p, h); } else flush();
      }
      flush();
    }
    slow += performance.now() - t0;
    n += want.length;
    if (want.length !== got.length) { off += Math.abs(want.length - got.length); continue; }
    want.forEach((w, i) => { if (w.s !== got[i].start.getTime() || w.e !== got[i].end.getTime()) off++; worst = Math.max(worst, Math.abs(w.p - got[i].peakAlt)); });
  }
}
check(`${n} windows, 8 bodies, 3 places, 2 seasons: same start and end`, off === 0, off);
check('greatest height within a hundredth of a degree', worst < 0.01, +worst.toFixed(5));
console.log(`      exact ${slow.toFixed(0)} ms, new ${fast.toFixed(0)} ms`);
if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log('\nALL WINDOW CHECKS PASSED');
