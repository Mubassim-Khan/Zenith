// Builds the compact sky + world datasets bundled with the app.
// Sources (both BSD/ISC-style licensed npm packages): d3-celestial (Hipparcos stars, IAU constellations,
// Messier, Milky Way outline) and world-atlas (Natural Earth land outline).
// Run: node scripts/build-data.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { feature, mesh } from 'topojson-client';

const d = (f) => JSON.parse(readFileSync(new URL(`../node_modules/d3-celestial/data/${f}`, import.meta.url), 'utf8'));
const r = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;
const ra = (lon) => r(lon < 0 ? lon + 360 : lon, 3);

// ---- stars (mag <= 6.0): [ra, dec, mag, bv, hip]
const stars = d('stars.6.json').features
  .map((f) => [ra(f.geometry.coordinates[0]), r(f.geometry.coordinates[1], 3), r(f.properties.mag, 2), r(parseFloat(f.properties.bv) || 0.6, 2), f.id])
  .sort((a, b) => a[2] - b[2]);

// ---- proper names for stars we keep
const keep = new Set(stars.map((s) => String(s[4])));
const rawNames = d('starnames.json');
const names = {};
for (const [hip, n] of Object.entries(rawNames)) {
  if (!keep.has(hip)) continue;
  if (n.name) names[hip] = { n: n.name, c: n.c, b: n.desig || n.bayer || '' };
}

// ---- constellations: name, label position, line segments
const cMeta = Object.fromEntries(d('constellations.json').features.map((f) => [f.id, { name: f.properties.name, en: f.properties.en, pos: f.geometry.coordinates, rank: +f.properties.rank }]));
const consts = d('constellations.lines.json').features.map((f) => ({
  id: f.id,
  name: cMeta[f.id]?.name ?? f.id,
  rank: cMeta[f.id]?.rank ?? 3,
  ra: ra(cMeta[f.id]?.pos?.[0] ?? f.geometry.coordinates[0][0][0]),
  dec: r(cMeta[f.id]?.pos?.[1] ?? f.geometry.coordinates[0][0][1]),
  lines: f.geometry.coordinates.map((line) => line.map(([lo, la]) => [ra(lo), r(la)])),
}));

// ---- Messier objects: [id, name, type, mag, ra, dec]
const messier = d('messier.json').features.map((f) => [f.id, f.properties.alt || '', f.properties.type, f.properties.mag, ra(f.geometry.coordinates[0]), r(f.geometry.coordinates[1])]);

// ---- Milky Way: decimated outlines for 3 brightness levels
const decimate = (ring, minDeg) => {
  const out = [];
  let last = null;
  for (const p of ring) {
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) >= minDeg) { out.push([ra(p[0]), r(p[1], 1)]); last = p; }
  }
  return out.length > 3 ? out : null;
};
const mwRaw = d('mw.json').features;
const mw = mwRaw.slice(0, 3).map((f) => f.geometry.coordinates.flatMap((poly) => poly.map((ring) => decimate(ring, 1.2)).filter(Boolean)));

mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
const sky = { stars, names, consts, messier, mw };
writeFileSync(new URL('../src/data/sky.json', import.meta.url), JSON.stringify(sky));

// ---- land outline (Natural Earth 110m)
const topo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/land-110m.json', import.meta.url), 'utf8'));
const land = feature(topo, topo.objects.land);
const polys = [];
for (const f of land.features ?? [land]) {
  const g = f.geometry;
  const list = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of list) {
    const ring = decimate(poly[0].map(([lo, la]) => [lo, la]), 0.6);
    if (ring) polys.push(ring.map(([lo, la]) => [r(lo > 180 ? lo - 360 : lo, 1), la]));
  }
}
// country borders (interior boundaries only) from Natural Earth 110m
const ctopo = JSON.parse(readFileSync(new URL('../node_modules/world-atlas/countries-110m.json', import.meta.url), 'utf8'));
const borders = mesh(ctopo, ctopo.objects.countries, (a, b) => a !== b).coordinates
  .map((line) => decimate(line, 0.4)).filter(Boolean).map((l) => l.map(([lo, la]) => [r(lo > 180 ? lo - 360 : lo, 1), la]));
writeFileSync(new URL('../src/data/land.json', import.meta.url), JSON.stringify({ coast: polys, borders }));

console.log(`stars ${stars.length}, named ${Object.keys(names).length}, constellations ${consts.length}, messier ${messier.length}, mw rings ${mw.map((l) => l.length).join('/')}, land polys ${polys.length}, border lines ${borders.length}`);
