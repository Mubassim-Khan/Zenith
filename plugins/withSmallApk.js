// Makes the Android build much smaller without removing anything.
//
// Why the APK was 60 MB+: since Android 6 an app may keep its native libraries (React Native, Hermes, Skia, camera) stored
// uncompressed in the APK, which is what Expo's default does, so they were not compressed at all. Those libraries are
// the bulk of the file. `useLegacyPackaging` compresses them again (the APK roughly halves; the app is a little larger once
// installed, as Android unpacks them), and `reactNativeArchitectures` builds only for 64-bit ARM (every phone of the last
// ~8 years) instead of carrying four copies of every library. CI can still override the architectures with -PreactNativeArchitectures.
const { withGradleProperties } = require('expo/config-plugins');

const PROPS = { 'expo.useLegacyPackaging': 'true', reactNativeArchitectures: 'arm64-v8a' };

module.exports = function withSmallApk(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((i) => !(i.type === 'property' && i.key in PROPS));
    for (const [key, value] of Object.entries(PROPS)) cfg.modResults.push({ type: 'property', key, value });
    return cfg;
  });
};
