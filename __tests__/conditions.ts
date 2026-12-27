// What the app says about real conditions: storms, clouds, haze, the light index, aurora, darker places, readable colours.
import Module from 'node:module';
import type { Hour, Weather } from '../src/lib/weather';

const esm = (o: object) => ({ __esModule: true, ...o });
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': esm({ default: { getItem: async () => null, setItem: async () => {} } }),
  'expo-notifications': esm({}),
  'react-native': esm({ Platform: { OS: 'android' }, AppState: { currentState: 'active' } }),
};
const load = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) { return req in stubs ? stubs[req] : load.call(this, req, ...rest); };

(async () => {
  const { pickAlerts } = await import('../src/lib/alerts');
  const { auroraChance, auroraPossible, magneticLat, parseKp } = await import('../src/lib/aurora');
  const { searchDarker } = await import('../src/lib/darksites');
  const { tonightOutlook } = await import('../src/lib/outlook');
  const { faintestStar, skyBrightness } = await import('../src/lib/skylight');
  const { nightVerdict } = await import('../src/lib/verdict');
  const { bestSpell, nextClear, nightAdvice, outlookAt, parseHours, stormBetween, stormRisk } = await import('../src/lib/weather');
  const { PALETTES } = await import('../src/palettes');

let fails = 0;
const check = (name: string, ok: boolean, got?: unknown) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? `  got ${JSON.stringify(got)}` : ''}`); if (!ok) fails++; };

const H = 3600e3;
const hr = (i: number, o: Partial<Hour> = {}): Hour => ({ t: i * H, cloud: 10, low: 10, code: 0, cape: 0, rain: 0, gustKmh: 10, visM: 20000, tempC: 15, dewC: 5, aod: 0.1, ...o });
const wx = (hours: Hour[]): Weather => ({ hours, fetchedAt: 0, lat: 0, lon: 0 });
const clock = (t: number) => `${t / H}h`;
const night = { darkScore: 9 } as any;

// ---- parsing: a missing value stays unknown, and a failed air-quality call changes nothing else
const p = parseHours({ hourly: { time: [0, 3600], cloud_cover: [10, 20], weather_code: [95, null] } }, { hourly: { time: [3600], aerosol_optical_depth: [0.5] } });
check('storm code read, gaps stay null, haze matched by time', p[0].code === 95 && p[1].code === null && p[0].aod === null && p[1].aod === 0.5 && p[0].gustKmh === null, p);

// ---- storms
check('thunderstorm code = likely', stormRisk(hr(0, { code: 96 })) === 'likely');
check('unstable air and rain = possible', stormRisk(hr(0, { cape: 1500, rain: 50 })) === 'possible');
check('unstable but dry = none', stormRisk(hr(0, { cape: 1500, rain: 5 })) === 'none');
const stormy = wx([hr(0), hr(1, { cape: 1200, rain: 40 }), hr(2), hr(3, { code: 95 }), hr(4, { code: 95 }), hr(5), hr(6), hr(7)]);
check('a likely storm outranks an earlier possible one', JSON.stringify(stormBetween(stormy, 0, 8 * H)) === JSON.stringify({ risk: 'likely', from: 3 * H, to: 5 * H }), stormBetween(stormy, 0, 8 * H));
const sv = nightVerdict(night, 0, 'Jupiter', 2, { storm: stormBetween(stormy, 0, 8 * H), clock });
check('a storm beats a perfect sky', sv.level === 'skip' && sv.title.includes('storm') && sv.reason.includes('30 minutes'), sv);
check('a possible storm never says go', nightVerdict(night, 0, null, 2, { storm: { risk: 'possible', from: 0, to: H }, clock }).level === 'maybe');
check('a clear hour with lightning is not a clear spell', nextClear(wx([hr(0, { code: 95, cloud: 20 }), hr(1)]), 0, 2 * H) === H);

// ---- the best stretch
const gap = wx([hr(0, { cloud: 90 }), hr(1, { cloud: 90 }), hr(2), hr(3), hr(4, { cloud: 95 }), hr(5, { cloud: 95 }), hr(6, { cloud: 95 })]);
check('finds the gap in the cloud', JSON.stringify(bestSpell(gap, 0, 7 * H)) === JSON.stringify({ from: 2 * H, to: 4 * H, cloud: 10 }), bestSpell(gap, 0, 7 * H));
check('a cloudy night with a gap is about the gap', nightVerdict(night, 70, null, 3, { spell: bestSpell(gap, 0, 7 * H), now: 0, clock }).title === 'Best 2h–4h');
check('clear until: says when it ends', nightVerdict(night, 10, null, 2, { spell: { from: 0, to: 3 * H, cloud: 5 }, now: 0, clock }).title === 'Go out until 3h');
check('clear later: says when to go', nightVerdict(night, 30, null, 2, { spell: { from: 2 * H, to: 6 * H, cloud: 5 }, now: 0, clock }).title === 'Go out at 2h');

// ---- a pass under cloud
check('overcast hides a pass', outlookAt(wx([hr(0, { cloud: 90 })]), 100)?.level === 'hidden');
check('fog hides a pass', outlookAt(wx([hr(0, { visM: 400 })]), 100)?.level === 'hidden');
check('no forecast = no claim', outlookAt(null, 100) === null && outlookAt(wx([hr(0)]), 9 * H) === null);
const pass = { id: 'a', norad: 1, name: 'ISS', riseT: H, setT: 1.1 * H, peakT: 1.05 * H, peakEl: 40, visibility: 'visible', visFrom: H } as any;
const prefs = { watch: [], overhead: false, visible: true, lead: 5, manual: [], skipCloudy: true };
const cloudy = wx([hr(0), hr(1, { cloud: 95 })]);
check('clouded-out pass: no "visible" alert', pickAlerts([pass], prefs, 0, cloudy).length === 0);
check('... unless you ask for all, or watch it', pickAlerts([pass], { ...prefs, skipCloudy: false }, 0, cloudy).length === 1 && pickAlerts([pass], { ...prefs, watch: [1] }, 0, cloudy).length === 1);
check('... and no forecast still alerts', pickAlerts([pass], prefs, 0, null).length === 1);

// ---- advice
const adv = nightAdvice(wx([hr(0), hr(1, { gustKmh: 50, dewC: 14, aod: 0.9, tempC: 15 }), hr(2, { tempC: -2 })]), 0, 3 * H, { clock, imperial: false });
check('wind, dew, haze and cold are all noticed', ['haze', 'wind', 'dew', 'cold'].every((k) => adv.some((a) => a.key === k)), adv.map((a) => a.text));
check('"now" only when it is now', nightAdvice(wx([hr(3, { rain: 90 })]), 3 * H, 4 * H, { clock, imperial: false, now: 0 })[0].text.includes('from 3h'));
check('an ordinary night needs no advice', nightAdvice(wx([hr(0), hr(1)]), 0, 2 * H, { clock, imperial: false }).length === 0);
check('imperial units', nightAdvice(wx([hr(0, { gustKmh: 48 })]), 0, H, { clock, imperial: true })[0].text.includes('30 mph'));

// ---- light index
const base = { sunAlt: -40, moonAlt: -10, moonIllum: 0 };
check('dark night = the Bortle limit itself', [2, 5, 9].map((b) => faintestStar({ ...base, bortle: b })).join() === '7.1,5.6,4', [2, 5, 9].map((b) => faintestStar({ ...base, bortle: b })));
const fullMoon = faintestStar({ ...base, bortle: 2, moonAlt: 60, moonIllum: 1 }), cityMoon = faintestStar({ ...base, bortle: 9, moonAlt: 60, moonIllum: 1 });
check('a full Moon ruins a dark site', fullMoon > 3.8 && fullMoon < 5.3, fullMoon);
check('... but hardly changes a city', 4 - cityMoon < 0.9, cityMoon);
check('a thin Moon barely matters', 7.1 - faintestStar({ ...base, bortle: 2, moonAlt: 20, moonIllum: 0.05 }) < 0.4, faintestStar({ ...base, bortle: 2, moonAlt: 20, moonIllum: 0.05 }));
check('haze costs stars', faintestStar({ ...base, bortle: 3, aod: 1 }) < faintestStar({ ...base, bortle: 3 }) - 0.8);
const dusk = [5, 0, -3, -6, -9, -12, -15, -18, -30].map((sunAlt) => faintestStar({ ...base, bortle: 3, sunAlt }));
check('stars come out steadily through dusk', dusk.every((m, i) => !i || m >= dusk[i - 1] - 0.05) && dusk[1] < -2 && dusk[8] === 6.6, dusk);
check('sky brightness of a pristine site is about 22', Math.abs(skyBrightness({ ...base, bortle: 1 }) - 22) < 0.1);

// ---- aurora (UTC times without a zone, magnetic latitude)
check('Kp times are UTC', parseKp([{ time_tag: '2026-01-01T03:00:00', kp: 5 }])[0].t === Date.UTC(2026, 0, 1, 3));
check('magnetic latitude: Tromsø high, Minneapolis above London, Karachi low', magneticLat(69.6, 19) > 65 && magneticLat(45, -93.3) > magneticLat(45, 10) && magneticLat(24.9, 67) < 25, [magneticLat(69.6, 19), magneticLat(45, -93.3), magneticLat(24.9, 67)].map(Math.round));
check('never offered near the equator', !auroraPossible(24.9, 67) && !auroraPossible(1.3, 103.8) && auroraPossible(55, -3) && auroraPossible(-45.9, 170.5));
check('quiet night: Tromsø yes, Edinburgh no', !!auroraChance([{ t: 0, kp: 2 }], 69.6, 19, 0, H) && !auroraChance([{ t: 0, kp: 2 }], 55.9, -3.2, 0, H));
check('big storm reaches Edinburgh, looking north', auroraChance([{ t: 0, kp: 7 }], 55.9, -3.2, 0, H)?.toward === 'north');
check('southern hemisphere looks south', auroraChance([{ t: 0, kp: 8 }], -45.9, 170.5, 0, H)?.toward === 'south');

// ---- the whole outlook, and the fake night it is built on
const n = { sunset: new Date(0), astroDusk: new Date(H), astroDawn: new Date(7 * H), sunrise: new Date(8 * H), darkScore: 9 } as any;
const o = tonightOutlook(n, stormy, { now: 0, bortle: 2, best: null, hour12: false, imperial: false });
check('outlook carries the storm into the verdict', o?.storm?.risk === 'likely' && o.verdict.level === 'skip');
check('no outlook once the night is over', tonightOutlook(n, stormy, { now: 9 * H, bortle: 2, best: null, hour12: false, imperial: false }) === null);

// ---- readable text: WCAG 4.5:1 for every text colour on every surface of every theme
const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, k) => k - m); return (x + 0.05) / (y + 0.05); };
for (const [name, c] of Object.entries(PALETTES)) {
  const worst = Math.min(...[c.text, c.text2, c.text3].flatMap((t) => [c.bg, c.surface, c.surface2].map((b) => ratio(t, b))));
  check(`${name}: text contrast is at least 4.5:1`, worst >= 4.5, Math.round(worst * 100) / 100);
}

  // ---- darker places: a bright city in the west, sea to the north, open land to the east
  const lights = {
    cx: 16384, cy: 16384, kmPerPx: 1.223, // the pixel at 0 N, 0 E
    lum: (x: number, y: number) => (Math.hypot(x - 16384, y - 16384) < 22 || Math.hypot(x - 16324, y - 16384) < 40 ? 255 : 50),
    water: (_x: number, y: number) => y < 16374,
  };
  const t0 = Date.now();
  const sites = await searchDarker(lights as any, 0, 0, 9, async () => {});
  check('finds darker places, nearest first and each darker', sites.length >= 2 && sites.every((s, i) => s.bortle < 9 && (!i || (s.bortle < sites[i - 1].bortle && s.km >= sites[i - 1].km))), sites.map((s) => [s.bortle, s.km, s.dir]));
  check(`search is quick (${Date.now() - t0} ms)`, Date.now() - t0 < 4000);
  check('never suggests the sea', (await searchDarker({ ...lights, water: () => true } as any, 0, 0, 9, async () => {})).length === 0);

  if (fails) { console.log(`\n${fails} FAILED`); process.exit(1); }
  console.log('\nALL CONDITIONS CHECKS PASSED');
})();
