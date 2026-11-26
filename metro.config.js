// Learn more: https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// satellite.js's main entry also pulls in a WebAssembly build that imports Node-only modules (`node:module`),
// which breaks the Android/iOS bundle. Resolve the package to a JS-only re-export of the same API instead.
const SATELLITE_CORE = path.resolve(__dirname, 'src/lib/vendor/satellite-core.js');
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'satellite.js') return { type: 'sourceFile', filePath: SATELLITE_CORE };
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
