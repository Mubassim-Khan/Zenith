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

// MapLibre travels with the app as a text file (assets/maplibre), so Metro must treat .txt as an asset.
config.resolver.assetExts.push('txt');

// Browsers can't read the ADS-B feeds directly (no CORS headers), so the dev server relays them for the web build:
// GET /__adsb?lat=..&lon=..&nm=..  ->  adsb.fi, falling back to adsb.lol. Native builds call the feeds directly.
const FEEDS = [
  (la, lo, nm) => `https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/${nm}`,
  (la, lo, nm) => `https://api.adsb.lol/v2/point/${la}/${lo}/${nm}`,
];
const prevEnhance = config.server && config.server.enhanceMiddleware;
config.server = {
  ...config.server,
  enhanceMiddleware: (middleware, server) => {
    const base = prevEnhance ? prevEnhance(middleware, server) : middleware;
    return async (req, res, next) => {
      // GET /__opensky -> every aircraft in the world (OpenSky blocks browsers with CORS; native builds call it directly)
      if (req.url && req.url.startsWith('/__opensky')) {
        try {
          const r = await fetch('https://opensky-network.org/api/states/all', { signal: AbortSignal.timeout(25000) });
          res.statusCode = r.status;
          const wait = r.headers.get('X-Rate-Limit-Retry-After-Seconds');
          if (wait) res.setHeader('X-Rate-Limit-Retry-After-Seconds', wait);
          res.setHeader('Content-Type', 'application/json');
          return res.end(await r.text());
        } catch { res.statusCode = 502; return res.end('opensky unavailable'); }
      }
      if (!req.url || !req.url.startsWith('/__adsb')) return base(req, res, next);
      const q = new URL(req.url, 'http://localhost').searchParams;
      const [la, lo, nm] = ['lat', 'lon', 'nm'].map((k) => Number(q.get(k)));
      if (![la, lo, nm].every(Number.isFinite) || Math.abs(la) > 90 || Math.abs(lo) > 180 || nm <= 0 || nm > 250) { res.statusCode = 400; return res.end('bad query'); }
      for (const f of FEEDS) {
        try {
          const r = await fetch(f(la.toFixed(3), lo.toFixed(3), Math.round(nm)), { signal: AbortSignal.timeout(8000) });
          if (!r.ok) continue;
          res.setHeader('Content-Type', 'application/json');
          return res.end(await r.text());
        } catch { /* try the next feed */ }
      }
      res.statusCode = 502; res.end('aircraft feeds unavailable');
    };
  },
};

module.exports = config;
