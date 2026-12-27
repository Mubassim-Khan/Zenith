// Things people would be upset to lose, and numbers that must stay right: the sky log's move out of the settings, saved passes,
// what a crash report may contain, and the caching server. Run: npx tsx __tests__/store.ts
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import * as sat from 'satellite.js';

let fails = 0;
const check = (n: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

// ---- a pretend phone
const disk = new Map<string, string>();
let diskFull = false;
const stubs: Record<string, any> = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: {
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => { if (diskFull) throw new Error('full'); disk.set(k, v); },
    removeItem: async (k: string) => { disk.delete(k); },
  } },
  'react-native': { AppState: { addEventListener: () => ({ remove() {} }), currentState: 'active' }, Platform: { OS: 'android', Version: 34 } },
  'expo-application': { nativeApplicationVersion: '1.0.9', nativeBuildVersion: '9' },
};
const load = (Module as any)._load;
(Module as any)._load = function (id: string, ...a: unknown[]) { return stubs[id] ?? load.call(this, id, ...a); };
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));
/** a fresh start of the app, with whatever is on the disk */
const launch = () => {
  for (const k of Object.keys(require.cache)) if (/[\\/]src[\\/]/.test(k)) delete require.cache[k];
  return { settings: require('../src/store/settings'), log: require('../src/store/log') };
};

async function main() {
  const S = 'zenith:settings:v1', L = 'zenith:log:v1';
  const old = [{ id: 'a', name: 'ISS', t: 1000 }, { id: 'b', name: 'Moon', t: 2000 }];
  disk.set(S, JSON.stringify({ onboarded: true, units: 'imperial', log: old }));

  let app = launch();
  await app.settings.hydrateSettings();
  check('an older version’s log is moved over', app.log.getLog().length === 2 && JSON.parse(disk.get(L)!).length === 2);
  check('... and the settings themselves survive', app.settings.getSettings().units === 'imperial');
  app.settings.setSettings({ units: 'metric' }); await wait(300);
  check('the settings file no longer carries it', !('log' in JSON.parse(disk.get(S)!)));
  app.log.logSighting('c', 'Venus', 3000); await wait();
  app.settings.setSettings({ ...app.settings.DEFAULTS, onboarded: true }); await wait(300);
  app = launch(); await app.settings.hydrateSettings();
  check('“Reset all settings” keeps the log', app.log.getLog().map((x: any) => x.id).join('') === 'abc');
  app.log.logSighting('c', 'Venus', 9000);
  check('the same sighting is not counted twice', app.log.getLog().length === 3);

  // storage full while moving: the settings go on carrying the entries, and the next launch tries again
  disk.clear(); disk.set(S, JSON.stringify({ onboarded: true, log: old }));
  app = launch(); diskFull = true; await app.settings.hydrateSettings(); diskFull = false;
  app.settings.setSettings({ units: 'imperial' }); await wait(300);
  check('a failed move loses nothing', !disk.has(L) && JSON.parse(disk.get(S)!).log.length === 2);
  app = launch(); await app.settings.hydrateSettings();
  check('... and is made good at the next launch', JSON.parse(disk.get(L)!).length === 2);

  disk.clear(); disk.set(L, JSON.stringify(old));
  app = launch(); app.log.logSighting('early', 'Mars', 5000); await app.settings.hydrateSettings(); await wait();
  check('a sighting logged before loading finished is kept with the rest', JSON.parse(disk.get(L)!).length === 3);
  disk.set(L, '{broken'); app = launch(); await app.settings.hydrateSettings();
  check('a damaged log file does not stop the app', app.log.getLog().length === 0);

  // ---- saved passes: topping up hour by hour gives what a full prediction gives
  const { predictPasses } = require('../src/lib/orbit') as typeof import('../src/lib/orbit');
  const { topUp, isFresh } = require('../src/lib/passStore') as typeof import('../src/lib/passStore');
  const T = readFileSync(new URL('./fixtures/orbits.txt', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);
  const o = { lat: 31.5, lon: 74.3, altM: 200 }, t0 = Date.UTC(2020, 0, 1);
  let wrong = 0, dup = 0, n = 0;
  for (let i = 0; i < 90; i += 3) {
    const rec = sat.twoline2satrec(T[i + 1], T[i + 2]), d = { norad: i, name: T[i], rec, group: 'x' };
    const at = (rec.jdsatepoch - 2440587.5) * 86400e3 + (t0 % 1000), store = { key: 'k', by: new Map() };
    let p = topUp(store, d, o, 10, at);
    for (let h = 1; h <= 30; h++) p = topUp(store, d, o, 10, at + h * 3600e3 + h * 137e3);
    const now = at + 30 * 3600e3 + 30 * 137e3, full = predictPasses(d, o, now, 24, 10);
    n += full.length;
    if (new Set(p.map((x) => x.id)).size !== p.length) dup++;
    // the pass under way at `now` starts at `now` in a full scan and at its true rise in the saved one: compare endings
    if (full.length !== p.length || full.some((x, k) => Math.abs(x.setT - p[k].setT) > 200)) wrong++;
    if (!isFresh(store, d, now)) wrong++;
  }
  check(`topped up 30 times = predicted afresh (30 satellites, ${n} passes)`, wrong === 0 && dup === 0, { wrong, dup });

  // ---- reports
  const { scrub } = require('../src/lib/report') as typeof import('../src/lib/report');
  const s = scrub('at 31.5204,74.3587 https://api.x.com/v1?latitude=31.52&longitude=74.36 id 123456789 line 12:34');
  check('a report cannot carry a position', !/31\.5|74\.3|latitude|123456789/.test(s) && /line 12:34/.test(s), s);
  const rep = require('../src/lib/report') as typeof import('../src/lib/report');
  await rep.reportError(new Error('x'));
  check('nothing is recorded while reports are off', !disk.has('zenith:reports:v1'));
  require('../src/store/settings').setSettings({ reports: true });
  await rep.reportError(new Error('x at 12.345678')); rep.reportSpeed('launch', 1234.5); rep.reportSpeed('launch', 1000);
  const list = await rep.savedReports();
  check('when on: the error and only the latest time', list.length === 2 && list[0].text === 'x at #' && list[1].ms === 1000);

  // ---- the server, with pretend feeds
  const { handle } = await import('../server/handler.mjs' as string);
  const real = globalThis.fetch; let calls = 0, up = true, junk = false;
  globalThis.fetch = (async (u: string) => {
    calls++; await wait(5);
    if (!up) throw new Error('down');
    if (junk) return new Response('<html>sorry</html>');
    return new Response(String(u).includes('FORMAT=tle') ? 'ISS\n1 25544U\n2 25544' : '{"hourly":{}}');
  }) as any;
  const ask = (p: string, init?: RequestInit): Promise<Response> => handle(new Request(`http://x${p}`, init));
  const crowd = await Promise.all(Array.from({ length: 200 }, () => ask('/v1/tle/visual')));
  check('200 phones at once are one request upstream', calls === 1 && crowd.every((r) => r.status === 200), calls);
  await ask('/v1/tle/visual');
  check('... and the next one none', calls === 1);
  calls = 0; await Promise.all([ask('/v1/weather?lat=31.52&lon=74.36'), ask('/v1/weather?lat=31.48&lon=74.41')]);
  check('neighbours share a forecast', calls === 2, calls); // forecast + haze
  const realNow = Date.now; up = false; Date.now = () => realNow() + 3 * 3600e3;
  const late = await ask('/v1/tle/visual');
  check('feed down: the last good answer is served', late.status === 200 && late.headers.get('x-cache') === 'stale');
  calls = 0; await ask('/v1/tle/visual'); check('... without hammering the feed', calls === 0);
  check('feed down and nothing saved: 502, so the app asks the feed itself', (await ask('/v1/tle/weather')).status === 502);
  up = true; junk = true; check('an apology page is not passed off as data', (await ask('/v1/tle/science')).status === 502);
  Date.now = realNow;
  check('unknown groups, places and paths are refused', (await ask('/v1/tle/evil')).status === 400 && (await ask('/v1/weather?lat=999&lon=0')).status === 400 && (await ask('/v1/weather?lon=0')).status === 400 && (await ask('/v1/../etc')).status === 404);
  calls = 0; check('worldwide aircraft need an account: declined without one', (await ask('/v1/world')).status === 502 && calls === 0);
  const log = console.log, lines: string[] = []; console.log = (x: string) => { lines.push(x); };
  const ok = await ask('/v1/report', { method: 'POST', body: JSON.stringify([{ kind: 'crash', name: 'E', text: 'boom', lat: 31.5, secret: 'x' }]) }); console.log = log;
  check('a report is one line, known fields only', ok.status === 204 && lines.length === 1 && !/31\.5|secret/.test(lines[0]));
  check('oversized or malformed reports are refused', (await ask('/v1/report', { method: 'POST', body: 'x'.repeat(70000) })).status === 413 && (await ask('/v1/report', { method: 'POST', body: '{' })).status === 400);
  globalThis.fetch = real;

  if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
  console.log('\nALL STORE CHECKS PASSED');
}
main();
