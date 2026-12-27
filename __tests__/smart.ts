// Pure logic behind the sky log, cloud cover and the "is tonight worth it" verdict.
import { addSighting, lastWeek, streak, uniqueSeen } from '../src/lib/skylog';
import { clarity, cloudAt, cloudBetween, nextClear, parseHours, skyWord } from '../src/lib/weather';
import { nightVerdict } from '../src/lib/verdict';
import { bortleFromGlow, skyGlow } from '../src/lib/lightpollution';

let fails = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

// ---- sky log: nights run 6 pm .. 6 am, so a 1 am sighting belongs to the evening before
const at = (d: number, h: number) => new Date(2026, 0, d, h, 0).getTime();
let log = addSighting([], { id: 'a', name: 'ISS', t: at(10, 21) });
log = addSighting(log, { id: 'b', name: 'Venus', t: at(11, 20) });
log = addSighting(log, { id: 'c', name: 'ISS', t: at(12, 1) }); // 1 am on the 12th = night of the 11th
check('streak counts consecutive nights', streak(log, at(11, 22)) === 2, streak(log, at(11, 22)));
check('streak survives until you have had a chance to go out', streak(log, at(12, 10)) === 2, streak(log, at(12, 10)));
check('streak breaks after a missed night', streak(log, at(14, 22)) === 0, streak(log, at(14, 22)));
check('same sighting is not added twice', addSighting(log, { id: 'a', name: 'ISS', t: 1 }).length === log.length);
check('different things seen', uniqueSeen(log) === 2, uniqueSeen(log));
check('last week marks the right nights', JSON.stringify(lastWeek(log, at(11, 22)).slice(-2)) === '["seen","seen"]', lastWeek(log, at(11, 22)));

// ---- weather
const H = 3600;
const j = { hourly: { time: [0, H, 2 * H, 3 * H], cloud_cover: [90, 70, 20, 10], cloud_cover_low: [80, 60, 10, 0] } };
const hours = parseHours(j);
const w = { hours, fetchedAt: 0, lat: 0, lon: 0 };
check('parse hours', hours.length === 4 && hours[2].cloud === 20);
check('cloud at a moment', cloudAt(w, 2.5 * H * 1000) === 20);
check('cloud outside forecast is unknown', cloudAt(w, 99 * H * 1000) === null);
check('cloud average', cloudBetween(w, 0, 4 * H * 1000) === 48, cloudBetween(w, 0, 4 * H * 1000));
check('next clear spell', nextClear(w, 0, 4 * H * 1000) === 2 * H * 1000, nextClear(w, 0, 4 * H * 1000));
check('bad payload is ignored', parseHours({}).length === 0 && parseHours({ hourly: { time: ['x'], cloud_cover: [1] } }).length === 0);
check('words', skyWord(5) === 'Clear' && skyWord(90) === 'Overcast');
check('clouds dim what is worth it', clarity(0) === 1 && clarity(100) < 0.3 && clarity(null) === 1);

// ---- verdict
const night = (darkScore: number) => ({ darkScore }) as any;
check('overcast = skip', nightVerdict(night(10), 95).level === 'skip');
check('dark and clear = go', nightVerdict(night(9), 10).level === 'go');
check('moonlit but a bright pass = worth a look', nightVerdict(night(2), 10, 'ISS').title === 'Worth a look');
check('moonlit and nothing special = maybe', nightVerdict(night(2), 10).level === 'maybe');
check('patchy cloud keeps the target in mind', nightVerdict(night(9), 60, 'Jupiter').reason.includes('Jupiter'));
check('no forecast still answers', nightVerdict(night(9), null).level === 'go');

// ---- light pollution: synthetic pictures (the real calibration was done on NASA tiles: Lahore/NYC/London/Delhi/Karachi 9, Islamabad 8,
// Death Valley/Sahara/Paranal/Cherry Springs/Mauna Kea 2 or lower)
const dark = skyGlow(() => 50, 0, 0, 1.1);
check('empty desert is the darkest class', bortleFromGlow(dark.glow, dark.center) === 2, dark);
const city = skyGlow((x, y) => (Math.hypot(x, y) < 25 ? 255 : 0), 0, 0, 1.1);
check('a bright city around you is inner-city', bortleFromGlow(city.glow, city.center) === 9, city);
const far = skyGlow((x, y) => (Math.hypot(x - 70, y) < 6 ? 255 : 0), 0, 0, 1.1);
const farB = bortleFromGlow(far.glow, far.center);
check('a small town 75 km away barely registers', farB <= 3, farB);
const near = skyGlow((x, y) => (Math.hypot(x - 8, y) < 5 ? 255 : 0), 0, 0, 1.1);
check('the same town 9 km away is much worse', bortleFromGlow(near.glow, near.center) > farB, bortleFromGlow(near.glow, near.center));

// ---- verdict with light pollution
check('clear but inner-city, nothing bright = not worth it', nightVerdict(night(10), 0, null, 9).level === 'skip');
check('clear, inner-city, bright planet = bright things only', nightVerdict(night(10), 0, 'Saturn', 9).title === 'Bright things only');
check('clear, dark site = go', nightVerdict(night(9), 5, null, 2).level === 'go');
check('suburban dark-Moon night still goes, honestly', nightVerdict(night(9), 5, null, 6).reason.includes('Bortle 6'));

if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
console.log('\nALL SMART CHECKS PASSED');
