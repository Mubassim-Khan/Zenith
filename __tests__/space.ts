// Launches and the ISS crossing the Moon: sending somebody to the wrong field at the wrong second is worse than saying nothing.
import Module from 'node:module';
import fs from 'node:fs';
import * as A from 'astronomy-engine';
import * as satjs from 'satellite.js';
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } },
  'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active' } }, 'expo-notifications': {},
};
const load = (Module as any)._load;
(Module as any)._load = function (id: string, ...a: unknown[]) { return stubs[id] ?? load.call(this, id, ...a); };
process.env.TZ = 'Asia/Karachi';
let fails = 0;
const check = (n: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

(async () => {
  const { findTransits, isRough } = await import('../src/lib/transit');
  const { overGround, satLook, makeCtx } = await import('../src/lib/orbit');
  const { parseLaunches, sightOf, inSight } = await import('../src/lib/launches');
  const { skyAlerts, extras } = await import('../src/lib/happenings');
  const { planDays } = await import('../src/lib/pick');
  const { stampOf } = await import('../src/lib/passport');
  const R = Math.PI / 180;

  // ---- crossings, checked against the Moon and the station worked out separately for an observer standing on the spot
  const L = fs.readFileSync('__tests__/fixtures/orbits.txt', 'utf8').split(/\r?\n/), i = L.findIndex((x) => x.startsWith('1 25544'));
  const iss = { norad: 25544, name: 'ISS', group: 'stations', rec: satjs.twoline2satrec(L[i], L[i + 1]) };
  const start = (iss.rec.jdsatepoch - 2440587.5) * 86400e3, home = { lat: 31.5, lon: 74.3, altM: 200 };
  const t0 = Date.now(), list = findTransits(iss, home, start, 90), took = Date.now() - t0;
  check('ninety days hold a handful of crossings within 60 km', list.length >= 2 && list.length <= 25, { n: list.length, ms: took });
  const sepAt = (lat: number, lon: number, t: number) => {
    const o = { lat, lon, altM: 200 }, s = satLook(iss, makeCtx(new Date(t), o))!, ob = new A.Observer(lat, lon, 200);
    const eq = A.Equator(A.Body.Moon, new Date(t), ob, true, false), m = A.Horizon(new Date(t), ob, eq.ra, eq.dec);
    const c = Math.sin(s.el * R) * Math.sin(m.altitude * R) + Math.cos(s.el * R) * Math.cos(m.altitude * R) * Math.cos((s.az - m.azimuth) * R);
    return Math.acos(Math.min(1, c)) / R;
  };
  const seps = list.map((x) => +sepAt(x.spot.lat, x.spot.lon, x.t).toFixed(3));
  check('at the spot and the second given, the station is on the middle of the Moon', seps.every((d) => d < 0.03), seps);
  check('home is told yes or no correctly', list.every((x) => { let m = 9; for (let d = -20_000; d <= 20_000; d += 50) m = Math.min(m, sepAt(home.lat, home.lon, x.t + d)); return Math.abs(m / 0.26 - x.miss) < 0.12 * Math.max(1, x.miss) && x.home === x.miss < 1; }), list.map((x) => [+x.km.toFixed(1), +x.miss.toFixed(2)]));
  // the Moon is half a degree wide: check the length against the edges themselves
  check('it lasts as long as it says', list.every((x) => { const e = sepAt(x.spot.lat, x.spot.lon, x.t + x.lasts * 500); return e > 0.23 && e < 0.29; }), list.map((x) => +x.lasts.toFixed(2)));
  check('far-off ones are marked as rough', isRough(list[list.length - 1], start) && !isRough({ ...list[0], t: start + 86400e3 }, start));
  const g = overGround(iss, start + 1234e3)!, l = satLook(iss, makeCtx(new Date(start + 1234e3), home))!;
  check('the quick ground point matches the full one', Math.abs(g.lat - l.lat) < 1e-3 && Math.abs(g.lon - l.lon) < 1e-3 && Math.abs(g.altKm - l.altKm) < 0.1, g);

  // ---- launches (a real answer, cut down)
  const raw = JSON.parse(fs.readFileSync('__tests__/fixtures/launches.json', 'utf8')), all = parseLaunches(raw)!;
  check('the list is read', all.length === raw.results.length && all.every((x) => x.rocket && x.place), all.slice(0, 2));
  check('a month is not mistaken for a time', all.filter((x) => x.known === 'month').length > 0 && all.filter((x) => x.known === 'minute').length > 0);
  check('nonsense gives nothing', parseLaunches({}) === null && parseLaunches({ results: [{ id: 1 }, null] })!.length === 0);
  const base = { ...all.find((x) => x.known === 'minute')!, lat: 34.632, lon: -120.611, status: 'go' as const };
  const la = { lat: 34.05, lon: -118.24, altM: 90 }, phoenix = { lat: 33.45, lon: -112.07, altM: 330 };
  const pst = (h: number, m = 0) => Date.UTC(2026, 11, 26, h + 8, m);
  check('Los Angeles at night: good chance', sightOf({ ...base, t: pst(21) }, la).chance === 'good', sightOf({ ...base, t: pst(21) }, la).text);
  check('Phoenix just after sunset: the glow', sightOf({ ...base, t: pst(17) }, phoenix).light === 'twilight' && sightOf({ ...base, t: pst(17) }, phoenix).chance !== 'no');
  check('Phoenix at noon: no', sightOf({ ...base, t: pst(12) }, phoenix).chance === 'no');
  check('Lahore sees none of the real ones', all.every((x) => !inSight(x, home)));
  check('a launch without a date is never promised', !inSight({ ...base, t: pst(21), known: 'day' }, la) && !inSight({ ...base, t: pst(21), status: 'hold' }, la));

  // ---- alerts and the evening pick
  const now = pst(12), night = { ...base, t: pst(21) }, on = { launches: true, transits: true, hour12: true };
  const near = { ...list[0], id: 'n', t: now + 8 * 3600e3, km: 8, home: false }, here = { ...near, id: 'h', home: true, km: 0.5 }, away = { ...near, id: 'a', km: 50 };
  const al = skyAlerts([night, { ...night, id: 'hour', known: 'hour' }], [near, here, away], la, on, now);
  check('alerts: the launch, home, and the short drive, nothing else', al.map((x) => x.id).sort().join() === [`launch-${night.id}`, 'transit-h', 'transit-n'].sort().join(), al.map((x) => x.title));
  check('the drive is announced hours ahead, home half an hour', al.find((x) => x.id === 'transit-n')!.at === near.t - 3 * 3600e3 && al.find((x) => x.id === 'transit-h')!.at === here.t - 1800e3);
  check('switched off means none', skyAlerts([night], [here], la, { ...on, launches: false, transits: false }, now).length === 0);
  process.env.TZ = 'America/Los_Angeles';
  const plan = planDays(la, null, [], now, 1, null, extras([night], [], la))[0]?.plan;
  check('a launch in view is tonight’s one thing', plan?.main?.kind === 'launch', plan?.main?.name);
  check('only a crossing seen from home can be', extras([], [near, away], la).length === 0 && extras([], [here], la).length === 1);
  check('both have a stamp', stampOf({ id: 'event-transit-x', name: '', t: 1 }) === 'transit' && stampOf({ id: 'event-launch-x', name: '', t: 1 }) === 'launch');
  console.log(fails ? `${fails} FAILED` : 'ALL SPACE CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})();
