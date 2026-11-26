// satellite.js without its WebAssembly build.
// The package's main entry also re-exports `./wasm/index.js`, whose Emscripten loader imports `node:module`;
// Metro can't bundle that for Android/iOS ("No resolver is registered for the 'node:' URI scheme").
// We only use the classic JS SGP4 API, so metro.config.js points `import 'satellite.js'` here instead.
// Keep this list in sync with node_modules/satellite.js/dist/index.js (minus the wasm line).
export * as constants from '../../../node_modules/satellite.js/dist/constants.js';
export { jday, invjday } from '../../../node_modules/satellite.js/dist/ext.js';
export { twoline2satrec, json2satrec, alpha5ToNumber } from '../../../node_modules/satellite.js/dist/io.js';
export { propagate, sgp4, gstime } from '../../../node_modules/satellite.js/dist/propagation.js';
export { checkForDecay } from '../../../node_modules/satellite.js/dist/propagation/check-for-decay.js';
export { dopplerFactor } from '../../../node_modules/satellite.js/dist/dopplerFactor.js';
export {
  radiansToDegrees, degreesToRadians, degreesLat, degreesLong, radiansLat, radiansLong, geodeticToEcf, eciToGeodetic,
  eciToEcf, eciToEcfVelocity, ecfToEci, ecfToEciVelocity, ecfToLookAngles,
} from '../../../node_modules/satellite.js/dist/transforms.js';
export { sunPos } from '../../../node_modules/satellite.js/dist/sun.js';
export * from '../../../node_modules/satellite.js/dist/shadow.js';
export { SatRecError } from '../../../node_modules/satellite.js/dist/propagation/SatRec.js';
