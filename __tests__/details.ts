// Star details, satellite families and pass-alert selection. Run: npx tsx __tests__/details.ts
import Module from 'node:module';

const esm = (o: object) => ({ __esModule: true, ...o });
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': esm({ default: { getItem: async () => null, setItem: async () => {} } }),
  'expo-notifications': esm({}),
  'react-native': esm({ Platform: { OS: 'android' } }),
};
const load = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) { return req in stubs ? stubs[req] : load.call(this, req, ...rest); };

let fail = 0;
const eq = (n: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n.padEnd(48)} got ${JSON.stringify(got)}${ok ? '' : `  want ${JSON.stringify(want)}`}`);
};

(async () => {
  const S = await import('../src/lib/stars');
  const I = await import('../src/lib/satinfo');
  const A = await import('../src/lib/alerts');

  // stars
  eq('Betelgeuse: red supergiant', S.starKind('M1-M2Ia-Iab', 1.85).title, 'Red supergiant');
  eq('Sirius: white main-sequence', S.starKind('A0mA1Va', 0.0).title, 'White main-sequence star');
  eq('Alcyone: blue-white giant', S.starKind('B7III', -0.09).title, 'Blue-white giant');
  eq('Procyon-like subgiant', S.starKind('F5IV-V', 0.42).title, 'Yellow-white subgiant');
  eq('no spectrum: class from colour', S.starKind(null, 1.2).letter, 'K');
  eq('Sirius distance 8.6 ly', S.fmtLy(S.distanceFromParallax(379.21)!.ly), '8.6');
  eq('tiny parallax is unknown', S.distanceFromParallax(0.01), null);
  eq('km in words', S.fmtBigKm(8.14e13), '81 trillion km');
  eq('Orion is in the Orion family', S.constellationFamily('Ori')?.name, 'Orion family');
  eq('Taurus is zodiac', S.constellationFamily('Tau')?.name, 'Zodiac');
  const sky = (await import('../src/data/sky.json')).default as { consts: { id: string }[] };
  eq('every constellation has a family', sky.consts.filter((k) => !S.constellationFamily(k.id)).map((k) => k.id), []);
  eq('Sirius is in Canis Major', S.constellationAt(101.287, -16.716)?.id, 'CMa');
  const pl = S.parseStarInfo({ data: [
    ['* eta Tau', 8.09, 'B7III', 'Be*', 'Cl Melotte   22', 'OpC', 100, 'NAME Pleiades'],
    ['* eta Tau', 8.09, 'B7III', 'Be*', 'Cl Melotte   22', 'OpC', 100, 'NAME Seven Sisters'],
  ] });
  eq('SIMBAD: cluster named once, by common name', pl?.groups, [{ name: 'Pleiades', type: 'open cluster', membership: 100 }]);
  eq('SIMBAD: id and object type', [pl?.id, pl?.otype], ['eta Tau', 'Be star (fast-spinning, with a gas disc)']);
  eq('SIMBAD: nothing found', S.parseStarInfo({ data: [] }), null);

  // satellites
  eq('ISS is a station', I.classify('ISS (ZARYA)', 'stations'), 'station');
  eq('Starlink is comms', I.classify('STARLINK-1234', 'visual'), 'comms');
  eq('rocket body', I.classify('SL-16 R/B', 'visual'), 'rocket');
  eq('NOAA 19 is weather', I.classify('NOAA 19', 'weather'), 'weather');
  eq('GPS by group', I.classify('GPS BIIR-2  (PRN 13)', 'gps-ops'), 'nav');
  eq('Hubble is science', I.classify('HST', 'science'), 'science');
  eq('debris', I.classify('COSMOS 1408 DEB', 'visual'), 'debris');
  eq('unknown falls back to group', I.classify('SOMESAT', 'amateur'), 'amateur');
  const cat = I.parseSatcat({ OBJECT_ID: '1998-067A', OBJECT_TYPE: 'PAY', OWNER: 'ISS', LAUNCH_DATE: '1998-11-20', LAUNCH_SITE: 'TYMSC', OPS_STATUS_CODE: '+', APOGEE: 423, PERIGEE: 413, INCLINATION: 51.63, RCS: 399 });
  eq('SATCAT: owner, site, status', [cat?.owner, cat?.launchSite, cat?.status], ['International (ISS partners)', 'Baikonur, Kazakhstan', 'Operational']);
  eq('SATCAT: Pakistan owner code', I.parseSatcat({ OWNER: 'PAKI' })?.owner, 'Pakistan');

  // alerts
  const now = Date.UTC(2026, 11, 3, 12);
  const pass = (id: string, norad: number, inMin: number, peakEl: number, visibility: 'visible' | 'daylight' | 'eclipsed') => ({
    id, norad, name: id, riseT: now + inMin * 60e3, riseAz: 0, peakT: now + (inMin + 3) * 60e3, peakAz: 90, peakEl, setT: now + (inMin + 6) * 60e3, setAz: 180,
    ongoing: false, visibility, visFrom: visibility === 'visible' ? now + inMin * 60e3 : null, visTo: null,
  });
  const ps = [pass('a', 1, 60, 20, 'daylight'), pass('b', 2, 90, 75, 'eclipsed'), pass('c', 3, 120, 30, 'visible'), pass('d', 1, 5, 40, 'visible'), pass('e', 4, 30 * 60, 80, 'visible')];
  const pick = (o: Partial<Parameters<typeof A.pickAlerts>[1]>) => A.pickAlerts(ps, { watch: [], overhead: false, visible: false, lead: 10, manual: [], ...o }, now).map((x) => `${x.pass.id}:${x.why}`);
  eq('nothing chosen: no alerts', pick({}), []);
  eq('watched sat: every pass, not one starting too soon', pick({ watch: [1] }), ['a:watched']);
  eq('overhead: peak >= 60 only', pick({ overhead: true }), ['b:overhead']);
  eq('visible passes', pick({ visible: true }), ['c:visible']);
  eq('beyond 24 h is left for later', pick({ watch: [4] }), []);
  eq('set by hand: not doubled', pick({ watch: [1], manual: ['a'] }), []);

  // earth imagery
  const E = await import('../src/lib/earth');
  eq('GIBS: newest time is the latest range end', E.parseLatest("<Domain>2026-12-01/2026-12-02T14:40:00Z/PT10M,2026-12-02T15:00:00Z/2026-12-03T16:50:00Z/PT10M,2026-12-03T17:10:00Z/2026-12-03T17:10:00Z/PT10M</Domain>"), '2026-12-03T17:10:00Z');
  eq('GIBS: daily domain', E.parseLatest('<Domain>2026-12-01/2026-12-03/P1D</Domain>'), '2026-12-03');
  eq('step back 2 days', E.stepTime('2026-12-03', 2, 'daily'), '2026-12-01');
  eq('step back 1 h, snapped to 10 min', E.stepTime('2026-12-03T16:50:00Z', 1, 'live', 60), '2026-12-03T15:50:00Z');
  eq('ages', [E.ageText(0, 25 * 60e3), E.ageText(0, 864e5), E.ageText(0, 400 * 864e5)], ['25 min ago', 'yesterday', '13 months ago']);
  const ph = E.parsePhotoInfo({ results: [
    { attributes: { 'RESOLUTION (M)': '15', SOURCE_INFO: 'TerraColor NextGen', SRC_DATE: 'Null' } },
    { attributes: { 'DATE (YYYYMMDD)': '20251008', 'RESOLUTION (M)': '0.46', SOURCE_INFO: 'Vivid Advanced', SOURCE: 'Vantor' } },
  ] });
  eq('Esri: finest photo and its date win', ph, { date: '2025-10-08', resolutionM: 0.46, source: 'Vivid Advanced', provider: 'Vantor' });
  const st = E.parseStorms({ features: [
    { geometry: { coordinates: [175.4, -10.2] }, properties: { eventid: 1, name: 'Tropical Cyclone SIX-26', alertlevel: 'Green', country: 'Solomon Islands', todate: '2026-12-02T12:00:00' } },
    { geometry: { coordinates: [176, -11] }, properties: { eventid: 1, name: 'Tropical Cyclone SIX-26', alertlevel: 'Orange', country: 'Solomon Islands', todate: '2026-12-03T12:00:00' } },
  ] });
  eq('GDACS: one storm, latest episode', st.map((x) => [x.name, x.level, x.lon]), [['SIX-26', 'Orange', 176]]);
  const tl = E.tilesFor('live', { [E.DAILY_TRUE.layer]: '2026-12-02', GOES_X: undefined, 'GOES-East_ABI_GeoColor': '2026-12-03T16:50:00Z' }, true).map((x) => x.id);
  eq('live: daily under-layer, available disks, labels on top', tl, ['under', 'goes-east', 'labels']);
  eq('place zoom from kind', E.parsePlaces({ features: [{ geometry: { coordinates: [74.3, 31.5] }, properties: { name: 'Lahore', type: 'city', state: 'Punjab', country: 'Pakistan' } }] })[0].zoom, 11);

  if (fail) { console.log(`${fail} DETAIL CHECK(S) FAILED`); process.exit(1); }
  console.log('ALL DETAIL CHECKS PASSED');
})();
