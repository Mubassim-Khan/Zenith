/**
 * In-app updates for the sideloaded Android APK. GitHub Actions publishes every build as a GitHub Release tagged `build-<n>`
 * with the APK attached (see .github/workflows/android-apk.yml). The app asks GitHub for the latest release, compares its
 * number with the build it is running, and offers: download and install / remind me later / skip this version.
 * Android installs the new APK over the old one as long as it has the same signature and a higher versionCode, both of
 * which the workflow guarantees.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

const extra = (Constants.expoConfig?.extra ?? {}) as { buildNumber?: number; updateRepo?: string };
export const CURRENT_BUILD = Number(extra.buildNumber ?? 0);
/** e.g. "1.0.7" for an installed CI build */
export const CURRENT_VERSION = Constants.expoConfig?.version ?? '';
const REPO = extra.updateRepo ?? 'Mubassim-Khan/Zenith';

export type UpdateInfo = {
  build: number;
  /** shown to people: the release tag without its leading v, e.g. 1.0.8 */
  version: string;
  name: string;
  notes: string;
  url: string;
  sizeBytes: number;
  publishedAt: string;
};

export type CheckResult =
  | { status: 'available'; info: UpdateInfo }
  | { status: 'current'; build: number }
  | { status: 'skipped' | 'snoozed'; info: UpdateInfo }
  | { status: 'error'; message: string };

const KEY_SKIP = 'zenith:update:skip';
const KEY_SNOOZE = 'zenith:update:snooze'; // JSON { build, until }
const KEY_LAST = 'zenith:update:lastCheck';
export const SNOOZE_MS = 24 * 3600_000;
const AUTO_EVERY_MS = 6 * 3600_000;

/** Automatic checks only make sense in an installed release build on Android. */
export const autoUpdatesSupported = () => Platform.OS === 'android' && !__DEV__ && CURRENT_BUILD > 0 && !!REPO;

/** Release notes come from the commit message: drop the co-author and tool-attribution trailer lines. */
const cleanNotes = (body: string) => body.split(/\r?\n/).filter((l) => !/^(co-authored-by|🤖)/i.test(l.trim())).join('\n').trim();

export async function fetchLatest(): Promise<UpdateInfo | null> {
  if (!REPO) throw new Error('No update source is configured');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { signal: ctl.signal, headers: { Accept: 'application/vnd.github+json' } });
    if (res.status === 404) throw new Error('Update source not reachable. The GitHub repository must be public, with at least one release.');
    if (res.status === 403) throw new Error('GitHub is rate-limiting update checks right now. Try again later.');
    if (!res.ok) throw new Error(`GitHub responded ${res.status}`);
    const r = await res.json();
    const build = Number(String(r.tag_name ?? '').match(/(\d+)$/)?.[1]);
    const apk = (r.assets ?? []).find((a: any) => /\.apk$/i.test(a.name));
    if (!Number.isFinite(build) || !apk) return null;
    return { build, version: String(r.tag_name).replace(/^v/i, ''), name: r.name || `Build ${build}`, notes: cleanNotes(String(r.body ?? '')), url: apk.browser_download_url, sizeBytes: Number(apk.size ?? 0), publishedAt: r.published_at ?? '' };
  } finally { clearTimeout(timer); }
}

/**
 * `force` is for the "Check for updates" button: it ignores "skip" and "remind me later", and reports "up to date".
 */
export async function checkForUpdate(force = false): Promise<CheckResult> {
  try {
    const info = await fetchLatest();
    AsyncStorage.setItem(KEY_LAST, String(Date.now())).catch(() => {});
    if (!info || info.build <= CURRENT_BUILD) return { status: 'current', build: CURRENT_BUILD };
    if (!force) {
      if ((await AsyncStorage.getItem(KEY_SKIP)) === String(info.build)) return { status: 'skipped', info };
      try {
        const s = JSON.parse((await AsyncStorage.getItem(KEY_SNOOZE)) ?? 'null');
        if (s && s.build === info.build && s.until > Date.now()) return { status: 'snoozed', info };
      } catch { /* ignore a corrupt value */ }
    }
    return { status: 'available', info };
  } catch (e: any) {
    return { status: 'error', message: e?.name === 'AbortError' ? 'Timed out reaching GitHub.' : e?.message ?? 'Could not check for updates.' };
  }
}

/** The background check on launch / resume: at most once every few hours, silent on failure. */
export async function autoCheck(): Promise<UpdateInfo | null> {
  if (!autoUpdatesSupported()) return null;
  const last = Number((await AsyncStorage.getItem(KEY_LAST)) ?? 0);
  if (Date.now() - last < AUTO_EVERY_MS) return null;
  const r = await checkForUpdate(false);
  return r.status === 'available' ? r.info : null;
}

export const skipUpdate = (build: number) => AsyncStorage.setItem(KEY_SKIP, String(build)).catch(() => {});
export const snoozeUpdate = (build: number) => AsyncStorage.setItem(KEY_SNOOZE, JSON.stringify({ build, until: Date.now() + SNOOZE_MS })).catch(() => {});

// ------------------------------------------------------------------ download + install
const apkFile = (build: number) => new File(new Directory(Paths.cache, 'updates'), `zenith-${build}.apk`);

/** Downloads the APK (reporting 0..1) and returns the file once it is complete. Reuses an earlier complete download. */
export async function downloadUpdate(info: UpdateInfo, onProgress: (fraction: number) => void): Promise<File> {
  const dir = new Directory(Paths.cache, 'updates');
  if (!dir.exists) dir.create();
  for (const item of dir.list()) { try { if (item instanceof File && item.name !== `zenith-${info.build}.apk`) item.delete(); } catch { /* ignore */ } }
  const dest = apkFile(info.build);
  if (dest.exists && info.sizeBytes > 0 && dest.size === info.sizeBytes) { onProgress(1); return dest; }
  if (dest.exists) dest.delete();
  const task = File.createDownloadTask(info.url, dest, {
    onProgress: ({ bytesWritten, totalBytes }) => onProgress(totalBytes > 0 ? Math.min(1, bytesWritten / totalBytes) : info.sizeBytes > 0 ? Math.min(1, bytesWritten / info.sizeBytes) : 0),
  });
  const file = await task.downloadAsync();
  if (!file || !file.exists) throw new Error('The download did not finish.');
  if (info.sizeBytes > 0 && file.size !== info.sizeBytes) { file.delete(); throw new Error('The downloaded file is incomplete. Check your connection and try again.'); }
  return file;
}

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 268435456;

/**
 * Hands the APK to Android's package installer, which installs it over the current app. The first time, Android asks you to
 * allow installs from Zenith (Settings > Install unknown apps); after allowing it, call this again.
 */
export async function installUpdate(file: File): Promise<void> {
  if (Platform.OS !== 'android') throw new Error('Updates can only be installed on Android.');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: file.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
  });
}

export const fmtMB = (bytes: number) => `${(bytes / 1048576).toFixed(bytes > 10485760 ? 0 : 1)} MB`;
