// Signs release builds with your own upload key instead of the Android debug key.
//
// Why: the template signs "release" APKs with the public debug keystore. Google Play Protect treats debug-signed apps as
// suspicious (it asks to scan them on every install / update), and anyone could sign an "update" with that same key.
// A private, stable key gives the app one identity: Play Protect learns it, and Android only accepts updates signed by it.
//
// The key never enters the repository. The build reads four environment variables (GitHub Actions sets them from secrets):
//   ZENITH_UPLOAD_STORE_FILE      absolute path of the .jks / .keystore file
//   ZENITH_UPLOAD_STORE_PASSWORD  keystore password
//   ZENITH_UPLOAD_KEY_ALIAS       key alias inside it
//   ZENITH_UPLOAD_KEY_PASSWORD    key password
// Without them (local builds, forks) the release build falls back to the debug key, exactly as before.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// zenith: release signing';

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes(MARK)) return cfg;
    // 1. a "release" signing config, filled from the environment when present
    g = g.replace(/signingConfigs\s*\{/, `signingConfigs {
        ${MARK}
        release {
            def f = System.getenv('ZENITH_UPLOAD_STORE_FILE')
            if (f && file(f).exists()) {
                storeFile file(f)
                storePassword System.getenv('ZENITH_UPLOAD_STORE_PASSWORD')
                keyAlias System.getenv('ZENITH_UPLOAD_KEY_ALIAS')
                keyPassword System.getenv('ZENITH_UPLOAD_KEY_PASSWORD')
            }
        }`);
    // 2. the release build type uses it when a key was given, the debug key otherwise
    g = g.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/, `$1signingConfig signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug`);
    cfg.modResults.contents = g;
    return cfg;
  });
};
