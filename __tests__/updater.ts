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
  'expo-file-system': esm({ File: class {}, Directory: class {}, Paths: { cache: '/tmp' } }),
  'expo-intent-launcher': esm({}),
  'react-native': esm({ Platform: { OS: 'android' } }),
};
const load = (Module as any)._load;
(Module as any)._load = function (req: string, ...rest: unknown[]) { return req in stubs ? stubs[req] : load.call(this, req, ...rest); };
(globalThis as any).__DEV__ = false;

let release: any = null;
let status = 200;
(globalThis as any).fetch = async () => ({ status, ok: status >= 200 && status < 300, json: async () => release });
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

  // automatic check is throttled to once per few hours
  store.delete('zenith:update:lastCheck'); store.delete('zenith:update:skip'); store.delete('zenith:update:snooze');
  check('auto check finds the update', (await u.autoCheck())?.build, 15);
  check('auto check is then throttled', await u.autoCheck(), null);

  if (fail) { console.log(`\n${fail} FAILED`); process.exit(1); }
  console.log('\nALL UPDATER CHECKS PASSED');
})();
