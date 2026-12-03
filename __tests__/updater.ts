// In-app updater decisions: when an update is offered, and when "skip" / "remind me later" hold it back.
// Run: npx tsx __tests__/updater.ts   (native modules are stubbed, GitHub is faked)
import Module from 'node:module';

const store = new Map<string, string>();
const esm = (o: object) => ({ __esModule: true, ...o });
const stubs: Record<string, unknown> = {
  '@react-native-async-storage/async-storage': esm({ default: {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => { store.set(k, v); },
  } }),
  'expo-constants': esm({ default: { expoConfig: { version: '1.0.10', extra: { buildNumber: 10, updateRepo: 'o/r' } } } }),
  'expo-application': esm({ nativeBuildVersion: '10', nativeApplicationVersion: '1.0.10' }),
  'expo-file-system': esm({ File: class {}, Directory: class {}, Paths: { cache: '/tmp' } }),
  'expo-intent-launcher': esm({}),
  'react-native': esm({ Platform: { OS: 'android' } }),
};
const load = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) { return req in stubs ? stubs[req] : load.call(this, req, ...rest); };
(globalThis as any).__DEV__ = false;

let release: any = null;
let status = 200;
let manifest: any = null; // latest.json on the release CDN; null = 404 (release from before the manifest existed)
let redirectTo: string | null = null; // where github.com/<repo>/releases/latest redirects
const calls: string[] = [];
(globalThis as any).fetch = async (url: string) => {
  calls.push(url);
  if (url.endsWith('/releases/latest/download/latest.json')) return manifest ? { status: 200, ok: true, json: async () => manifest } : { status: 404, ok: false, json: async () => ({}) };
  if (url.startsWith('https://api.github.com/')) return { status, ok: status >= 200 && status < 300, json: async () => release };
  if (url.endsWith('/releases/latest')) return redirectTo ? { status: 200, ok: true, url: redirectTo } : { status: 404, ok: false, url };
  throw new Error(`unexpected fetch ${url}`);
};
const rel = (tag: string, body = 'notes\n\nCo-Authored-By: x <x@y>') => ({ tag_name: tag, name: `Zenith ${tag}`, body, published_at: 'now', assets: [{ name: 'zenith.apk', size: 1000, browser_download_url: 'https://x/zenith.apk' }] });

let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} got ${JSON.stringify(got)}${ok ? '' : `  want ${JSON.stringify(want)}`}`);
};

(async () => {
  const u = require('../src/lib/updater') as typeof import('../src/lib/updater');
  check('current build read from app config', u.CURRENT_BUILD, 10);
  check('auto updates enabled in a release build', u.autoUpdatesSupported(), true);

  release = rel('v1.0.11');
  const v = await u.checkForUpdate();
  check('v<major>.<minor>.<n> tags work: build parsed', v.status === 'available' ? v.info.build : 0, 11);
  check('v<major>.<minor>.<n> tags work: version shown', v.status === 'available' ? v.info.version : '', '1.0.11');
  check('installed version is read from the app', u.CURRENT_VERSION, '1.0.10');

  release = rel('build-10');
  check('same build: up to date', (await u.checkForUpdate()).status, 'current');
  release = rel('build-9');
  check('older release: up to date', (await u.checkForUpdate()).status, 'current');

  release = rel('build-11');
  const r = await u.checkForUpdate();
  check('newer build: available', r.status, 'available');
  check('release notes drop co-author trailers', r.status === 'available' ? r.info.notes : '', 'notes');
  check('build number parsed from the tag', r.status === 'available' ? r.info.build : 0, 11);

  await u.skipUpdate(11);
  check('skipped build: not offered automatically', (await u.checkForUpdate()).status, 'skipped');
  check('skipped build: still shown on a manual check', (await u.checkForUpdate(true)).status, 'available');
  release = rel('build-12');
  check('a newer build after a skip is offered again', (await u.checkForUpdate()).status, 'available');

  await u.snoozeUpdate(12);
  check('snoozed build: held back', (await u.checkForUpdate()).status, 'snoozed');
  check('snoozed build: shown on a manual check', (await u.checkForUpdate(true)).status, 'available');
  store.set('zenith:update:snooze', JSON.stringify({ build: 12, until: Date.now() - 1 }));
  check('snooze expires after its 24 h', (await u.checkForUpdate()).status, 'available');
  release = rel('build-13');
  await u.snoozeUpdate(12);
  check('a snooze does not hide a newer build', (await u.checkForUpdate()).status, 'available');

  release = { tag_name: 'build-14', assets: [] };
  check('release without an APK is ignored', (await u.checkForUpdate()).status, 'current');
  status = 404;
  const e = await u.checkForUpdate();
  check('private/missing repo: clear error', e.status === 'error' && /public/.test(e.message), true);
  status = 200; release = rel('build-15');

  // rate limits: the manifest on the download CDN avoids the API entirely
  store.delete('zenith:update:skip'); store.delete('zenith:update:snooze');
  status = 403; release = null;
  manifest = { tag: 'v1.0.16', version: '1.0.16', build: 16, name: 'Zenith v1.0.16', apk: 'zenith-v1.0.16.apk', size: 2048, notes: 'faster\n\nCo-Authored-By: x <x@y>' };
  calls.length = 0;
  const m = await u.checkForUpdate();
  check('manifest: update found while the API is rate limited', m.status === 'available' ? m.info.build : 0, 16);
  check('manifest: APK download URL built from the tag', m.status === 'available' ? m.info.url : '', 'https://github.com/o/r/releases/download/v1.0.16/zenith-v1.0.16.apk');
  check('manifest: size and cleaned notes', m.status === 'available' ? [m.info.sizeBytes, m.info.notes] : null, [2048, 'faster']);
  check('manifest: the rate-limited API is not called', calls.some((c) => c.includes('api.github.com')), false);
  manifest = null; redirectTo = 'https://github.com/o/r/releases/tag/v1.0.17';
  const rd = await u.checkForUpdate();
  check('no manifest + API 403: falls back to the latest-release redirect', rd.status === 'available' ? rd.info.build : 0, 17);
  check('redirect: APK URL follows the release naming', rd.status === 'available' ? rd.info.url : '', 'https://github.com/o/r/releases/download/v1.0.17/zenith-v1.0.17.apk');
  redirectTo = null;
  const rl = await u.checkForUpdate();
  check('everything rate limited: clear message', rl.status === 'error' && /rate-limiting/.test(rl.message), true);
  status = 200; release = rel('build-15');

  // automatic check is throttled to once per few hours
  store.delete('zenith:update:lastCheck'); store.delete('zenith:update:skip'); store.delete('zenith:update:snooze');
  check('auto check finds the update', (await u.autoCheck())?.build, 15);
  check('auto check is then throttled', await u.autoCheck(), null);

  if (fail) { console.log(`\n${fail} FAILED`); process.exit(1); }
  console.log('\nALL UPDATER CHECKS PASSED');
})();
