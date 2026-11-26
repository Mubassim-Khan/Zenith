// Rough benchmark: how long does a 24 h pass scan take for a "visual"-sized group?
import * as sat from 'satellite.js';
import { readFileSync } from 'node:fs';
import { predictPasses, periodMinutes, type SatDef } from '../src/lib/orbit';

const txt = readFileSync(new URL('../python/visual.tle', import.meta.url), 'utf8').split(/\r?\n/).filter(Boolean);
const sats: SatDef[] = [];
for (let i = 0; i + 2 < txt.length; i += 3) {
  const rec = sat.twoline2satrec(txt[i + 1], txt[i + 2]);
  if (!rec.error) sats.push({ norad: +txt[i + 2].slice(2, 7), name: txt[i].trim(), rec, group: 'visual' });
}
const leo = sats.filter((s) => periodMinutes(s.rec) < 225);
const t = performance.now();
let n = 0;
for (const s of leo) n += predictPasses(s, { lat: 31.52, lon: 74.35, altM: 200 }, Date.now(), 24, 10).length;
console.log(`${sats.length} sats, ${leo.length} LEO, ${n} passes in ${((performance.now() - t) / 1000).toFixed(1)} s`);
