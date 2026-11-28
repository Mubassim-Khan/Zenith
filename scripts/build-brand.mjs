// Renders the Zenith mark to every icon/splash asset. Run: node scripts/build-brand.mjs
// The mark: a "Z" drawn as one continuous pass across the sky, with a target ring marking the zenith at its top corner.
// White on a warm orange gradient: the same orange that floods the screen in the launch animation.
// Geometry is shared with src/components/Logo.tsx (1024 box); keep the numbers in sync.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const WHITE = '#FFFFFF';
const CORE = '#E4572B'; // the target's centre: the background orange showing through
const G0 = '#FF9A5C', G1 = '#E4532A'; // icon gradient, top-left to bottom-right

export function geometry(s = 1) {
  const k = (v) => 512 + (v - 512) * s;
  const L = k(280), R = k(744), T = k(310), B = k(714);
  return { L, R, T, B, w: 60 * s, dotR: 52 * s, coreR: 20 * s, haloR: 88 * s, d: `M ${L} ${T} H ${R} L ${L} ${B} H ${R}` };
}

function mark({ s = 1, ink = WHITE, core = CORE, withCore = true }) {
  const g = geometry(s);
  return `
    <path d="${g.d}" fill="none" stroke="${ink}" stroke-width="${g.w}" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${g.R}" cy="${g.T}" r="${g.haloR}" fill="none" stroke="${ink}" stroke-opacity="0.45" stroke-width="${9 * s}"/>
    <circle cx="${g.R}" cy="${g.T}" r="${g.dotR}" fill="${ink}"/>
    ${withCore ? `<circle cx="${g.R}" cy="${g.T}" r="${g.coreR}" fill="${core}"/>` : ''}`;
}

const gradient = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${G0}"/><stop offset="1" stop-color="${G1}"/></linearGradient></defs>`;
const svg = (body, bg = false, vb = '0 0 1024 1024', w = 1024, h = 1024) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${h}">${bg ? `${gradient}<rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#g)"/>` : ''}${body}</svg>`);
const asset = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
const out = (name, buf, size = 1024) => sharp(buf).resize(size, size).png().toFile(asset(name));

await out('icon.png', svg(mark({ s: 1.2 }), true));
await out('android-icon-background.png', svg('', true));
await out('android-icon-foreground.png', svg(mark({ s: 0.95 })));      // inside the adaptive-icon safe zone
await out('android-icon-monochrome.png', svg(mark({ s: 0.95, withCore: false })));
// Native splash: only the pen's starting dot, cropped to the same box the launch animation uses (viewBox 180 210 664 604), white
// on transparent over the orange splash colour. The animation then draws the Z from that dot, so the hand-off is seamless.
{
  const g = geometry(1);
  await sharp(svg(`<circle cx="${g.L}" cy="${g.T}" r="${g.w / 2}" fill="${WHITE}"/>`, false, '180 210 664 604', 664, 604)).png().toFile(asset('splash-icon.png'));
}
await out('favicon.png', svg(mark({ s: 1.2 }), true), 64);
console.log('brand assets written');
