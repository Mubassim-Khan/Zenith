// What brings people back must be right: tonight's one pick, streaks that forgive the weather, the passport, the month, the crew.
import Module from 'node:module';
import type { Hour, Weather } from '../src/lib/weather';
import type { Sighting } from '../src/lib/skylog';
import type { PassLite } from '../src/lib/pick';

const disk = new Map<string, string>();
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k: string) => disk.get(k) ?? null, setItem: async (k: string, v: string) => { disk.set(k, v); } } },
  'react-native': { Platform: { OS: 'android' }, AppState: { currentState: 'active' } },
};
const load = (Module as any)._load;
(Module as any)._load = function (id: string, ...a: unknown[]) { return stubs[id] ?? load.call(this, id, ...a); };
process.env.TZ = 'Asia/Karachi';

let fails = 0;
const check = (n: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

(async () => {
  const { planDays, briefing, nextGood, alsoLine, pickTitle, nextLine, lostToWeather, ISS } = await import('../src/lib/pick');
  const { streak, lastWeek, nightKey, nightBefore } = await import('../src/lib/skylog');
  const { earned, passportPages, progress, recap, shiftMonth, stampOf } = await import('../src/lib/passport');
  const { parseCrew } = await import('../src/lib/crew');
  const { markNights, getLostNights } = await import('../src/store/nights');

  const H = 3600e3, o = { lat: 31.5, lon: 74.3, altM: 200 };
  const noon = new Date(2026, 11, 26, 12).getTime();
  const sky = (cloud: (t: number) => number, code: (t: number) => number = () => 0): Weather => ({
    fetchedAt: noon, lat: o.lat, lon: o.lon,
    hours: Array.from({ length: 72 }, (_, i): Hour => { const t = noon - 12 * H + i * H; return { t, cloud: cloud(t), low: 0, code: code(t), cape: 0, rain: 0, gustKmh: 5, visM: 20000, tempC: 10, dewC: 0, aod: 0.1 }; }),
  });
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
  const pass = (norad: number, name: string, t: number, el = 60, az = 270): PassLite => ({ id: `${norad}-${t}`, norad, name, t, end: t + 5 * 60e3, az, el });
  const iss = pass(ISS, 'ISS (ZARYA)', at(26, 19, 42));
  const clear = sky(() => 5);

  // ---- the pick
  let days = planDays(o, clear, [iss, pass(49044, 'ISS (NAUKA)', at(26, 19, 42)), pass(1, 'SL-16 R/B', at(26, 20, 5)), pass(2, 'SL-8 R/B', at(26, 21))], noon, 5);
  const one = briefing(days[0], { hour12: true, full: false, next: null, aboard: 7, now: noon });
  check('a high evening ISS pass is the pick', /^ISS at 7:42.pm, look west$/i.test(one.title), one.title);
  check('... and says how high, who is aboard, and what else is on', /Climbs to 60°/.test(one.body) && /7 people/.test(one.body) && /You can also see .*2 more satellite passes/.test(one.body), one.body);
  check('a docked module is not a second ISS', !/NAUKA/.test(JSON.stringify(days[0].plan)) && days[0].plan.passes === 2);
  const full = briefing(days[0], { hour12: false, full: true, next: null, now: noon });
  check('the full list names more, one per line', full.title === 'ISS at 19:42, look west' && full.body.split('\n').length >= 4 && /lit/.test(full.body), full.body);
  days = planDays(o, clear, [], noon, 5);
  check('without passes a planet or the Moon is the pick, every night', days.length === 5 && days.every((d) => d.plan.main?.kind === 'body' || d.plan.main?.kind === 'event'), days.map((d) => pickTitle(d.plan.main!, true)));
  check('the pick is up and at a civil hour', days.every((d) => { const m = d.plan.main!, h = m.t ? new Date(m.t).getHours() : 22; return (m.alt ?? 90) >= 8 && h >= 16; }));
  check('not the same planet five nights running', new Set(days.map((d) => d.plan.main!.name)).size > 2);

  const cloudy = sky((t) => (t < at(28, 12) ? 100 : 5));
  days = planDays(o, cloudy, [iss], noon, 4);
  const no = briefing(days[0], { hour12: true, full: false, next: nextGood(days, days[0].plan.from), now: noon });
  check('a clouded-out night says so and names the next good one', no.title === 'Cloudy tonight' && /The next good chance is Monday/.test(no.body), no);
  check('a night without a forecast is never promised', nextGood(planDays(o, sky(() => 100), [], noon, 5), noon) === null);
  const storm = planDays(o, sky(() => 60, (t) => (t >= at(26, 16) && t < at(27, 8) ? 95 : 0)), [iss], noon, 1)[0];
  check('storms: no pick at all, even for the ISS', storm.plan.main === null && /stay in/.test(briefing(storm, { hour12: true, full: false, next: null, now: noon }).title));
  const nearStorm = planDays(o, sky(() => 10, (t) => (t === at(26, 20) ? 95 : 0)), [iss], noon, 1)[0];
  check('nothing is recommended within an hour of a storm', nearStorm.plan.main?.key !== iss.id, nearStorm.plan.main?.name);
  check('no forecast at all: still a pick, and no claim about the sky', (() => { const d = planDays(o, null, [iss], noon, 1)[0]; return d.plan.main?.key === iss.id && !/forecast/.test(briefing(d, { hour12: true, full: false, next: null, now: noon }).body); })());
  const gem = planDays(o, null, [{ ...iss, t: at(13, 19), end: at(13, 19, 5) }], at(13, 12), 1)[0];
  check('a big shower beats the ISS, and both are named', gem.plan.main?.name === 'Geminids' && /ISS/.test(alsoLine(gem.plan)), [pickTitle(gem.plan.main!, true), alsoLine(gem.plan)]);
  check('later the same night, what has passed is gone', planDays(o, clear, [iss], at(26, 21), 1)[0].plan.main?.key !== iss.id);
  const evening = [18.8, 19.5, 20.2, 21].map((h) => planDays(o, clear, [], at(26, 0) + h * H, 1)[0].plan.main?.name);
  check('the pick holds through the evening', new Set(evening).size === 1, evening);
  check('no line when there is no next', nextLine(null, true, noon) === '');

  // ---- streaks
  const see = (d: number, h = 21, id = `x${d}`): Sighting => ({ id, name: 'Moon', t: at(d, h) });
  const run = [see(22), see(23), see(25)];
  check('a missed clear night ends the run', streak(run, at(26, 19)) === 1);
  check('a cloudy one does not, and is not counted', streak(run, at(26, 19), new Set(['2026-12-24'])) === 3);
  check('cloud tonight and last night: the run waits', streak([see(22), see(23), see(24)], at(26, 19), new Set(['2026-12-25', '2026-12-26'])) === 3);
  check('only cloud is not a streak', streak([], at(26, 19), new Set(['2026-12-25', '2026-12-24'])) === 0);
  check('1 am belongs to the evening before', nightKey(at(27, 1)) === '2026-12-26' && nightKey(at(27, 7)) === '2026-12-27' && nightBefore('2026-03-01') === '2026-02-28');
  check('the week shows all three kinds', lastWeek(run, at(26, 19), new Set(['2026-12-24'])).join() === 'none,none,seen,seen,lost,seen,none', lastWeek(run, at(26, 19), new Set(['2026-12-24'])));
  const night = days[0].night;
  check('solid cloud loses a night; a clear hour or two saves it', lostToWeather(night, sky(() => 95)) === true && lostToWeather(night, sky((t) => (t >= at(26, 22) && t < at(27, 0) ? 10 : 95))) === false && lostToWeather(night, clear) === false);
  check('no forecast: cannot say', lostToWeather(night, null) === null);
  await markNights({ '2026-12-24': true, '2026-12-25': true }); await markNights({ '2026-12-25': false });
  check('a newer forecast can give a night back; others stay', [...getLostNights()].join() === '2026-12-24' && disk.get('zenith:lostnights:v1') === '["2026-12-24"]');

  // ---- passport
  check('log entries earn the right stamps', ['25544-1700000000', 'sat-48274', '20580-1', '123-1', 'body-saturn@2026-12-26', 'con-Ori@2026-12-26', 'event-met-Geminids-2026', 'event-le-1', 'air-abc123', 'star-5@x']
    .map((id) => stampOf({ id, name: '', t: 0 })).join() === 'sat-25544,sat-48274,sat-20580,sat-any,body-saturn,con-Ori,meteor,eclipse,,');
  const north = passportPages(60), south = passportPages(-35), ids = (p: typeof north) => p.flatMap((x) => x.stamps.map((s) => s.id));
  check('the book only asks for what rises there', !ids(north).includes('con-Cru') && ids(south).includes('con-Cru') && new Set(ids(south)).size === ids(south).length && !ids(north).includes('sat-20580') && !ids(south).includes('con-UMi'), [ids(north).length, ids(south).length]);
  const log: Sighting[] = [{ id: 'body-moon@a', name: 'Moon', t: at(2, 20) }, { id: 'body-moon@b', name: 'Moon', t: at(3, 20) }, { id: '25544-9', name: 'ISS (ZARYA)', t: at(3, 21), path: [[270, 0], [0, 70], [90, 0]] }, { id: 'event-met-Geminids-2026', name: 'Geminids meteor shower', t: at(14, 1) }];
  check('the same thing twice is one stamp, dated the first time', earned(log).size === 3 && earned(log).get('body-moon') === at(2, 20) && progress(north, earned(log)).got === 3);
  const r = recap(log, '2026-12', new Set(['2026-12-05', '2026-11-05']));
  check('a month adds up', r.nights === 3 && r.sightings === 4 && r.fresh.length === 3 && r.lost === 1 && r.run === 2 && r.top?.name === 'Moon' && r.best?.id === 'event-met-Geminids-2026', r);
  check('an empty month is empty, and months wrap', recap(log, '2026-11', new Set()).best === null && shiftMonth('2026-12', 1) === '2027-01' && shiftMonth('2026-01', -1) === '2025-12');

  // ---- crew
  const who = (name: string, role: string, in_space = true) => ({ role: { role }, astronaut: { name, in_space, agency: { abbrev: 'AB' }, nationality: [{ name: 'Nowhere' }], last_flight: '2026-10-01T00:00:00Z' } });
  const crew = parseCrew({ results: [{ spacestation: { id: 4 }, crew: [who('B', 'Engineer'), who('A', 'Commander'), who('Home', 'Engineer', false)] }, { spacestation: { id: 4 }, crew: [who('B', 'Engineer')] }, { spacestation: { id: 99 }, crew: [who('Z', 'X')] }] });
  check('crew: commander first, nobody twice, nobody who has landed', crew?.[ISS]?.map((p) => p.name).join() === 'A,B' && Object.keys(crew!).length === 1);
  check('crew: a strange answer is no answer', parseCrew({}) === null && parseCrew(null) === null && parseCrew({ results: [] }) === null);

  console.log(fails ? `${fails} FAILED` : 'ALL HABIT CHECKS PASSED');
  process.exit(fails ? 1 : 0);
})();
