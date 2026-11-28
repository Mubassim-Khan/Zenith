// Extends app.json with values that only exist at build time.
// GitHub Actions passes BUILD_NUMBER (the workflow run number). It becomes:
//  - android.versionCode: Android only installs an APK over an installed one if this number is higher
//  - extra.buildNumber: what the in-app updater compares against the latest GitHub release ("build-<n>")
// Local / Expo Go runs have no BUILD_NUMBER, so the build number is 0 and the updater stays quiet.
// extra.updateRepo is the GitHub repository whose releases hold the APKs; it must be public for the app to read it.
module.exports = ({ config }) => {
  const build = parseInt(process.env.BUILD_NUMBER || '0', 10) || 0;
  // 1.0.0 in app.json + build 7 -> versionName 1.0.7, the number people see in the release name and in Settings
  const [major, minor] = String(config.version ?? '1.0.0').split('.');
  return {
    ...config,
    ...(build > 0 ? { version: `${major}.${minor ?? 0}.${build}` } : {}),
    android: {
      ...config.android,
      ...(build > 0 ? { versionCode: build } : {}),
    },
    extra: {
      ...config.extra,
      buildNumber: build,
      updateRepo: 'Mubassim-Khan/Zenith',
    },
  };
};
