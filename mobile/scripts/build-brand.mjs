// Renders the Zenith mark to every icon/splash asset. Run: node scripts/build-brand.mjs
// The mark: a pass rising over the horizon, a point where it is now, and its predicted path.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const INK = '#EDE7DB';
const CLAY = '#D97757';
const BG = '#0E0D0B';

/**
 * Mark geometry inside a 1024 box, scaled by `s` around the centre: a pass across the sky.
 * Solid arc = where it has been, clay dot = where it is now, faint dashes = where it will go.
 * (Shared with src/components/Logo.tsx; keep the numbers in sync.)
 */
export function geometry(s = 1) {
  const k = (v, c = 512) => c + (v - c) * s;
  const cx = k(600), cy = k(722), r = 400 * s, w = 34 * s;
  const p = (deg) => [cx + r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
  return { cx, cy, r, w, p, x1: k(150), x2: k(870), dotR: 46 * s, start: 180, now: 78, end: 44 };
}
function mark({ s = 1, stroke = INK, dot = CLAY }) {
  const g = geometry(s);
  const [ax, ay] = g.p(g.start), [nx, ny] = g.p(g.now), [ex, ey] = g.p(g.end);
  return `
    <line x1="${g.x1}" y1="${g.cy}" x2="${g.x2}" y2="${g.cy}" stroke="${stroke}" stroke-width="${g.w}" stroke-linecap="round"/>
    <path d="M ${ax} ${ay} A ${g.r} ${g.r} 0 0 1 ${nx} ${ny}" fill="none" stroke="${stroke}" stroke-width="${g.w}" stroke-linecap="round"/>
    <path d="M ${nx} ${ny} A ${g.r} ${g.r} 0 0 1 ${ex} ${ey}" fill="none" stroke="${stroke}" stroke-opacity="0.38" stroke-width="${g.w * 0.62}" stroke-linecap="round" stroke-dasharray="${2 * s} ${58 * s}"/>
    <circle cx="${nx}" cy="${ny}" r="${g.dotR}" fill="${dot}"/>`;
}

const svg = (body, bg) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${body}</svg>`);

const out = (name, buf, size = 1024) => sharp(buf).resize(size, size).png().toFile(fileURLToPath(new URL(`../assets/${name}`, import.meta.url)));

await out('icon.png', svg(mark({ s: 0.92 }), BG));
await out('android-icon-background.png', svg('', BG));
await out('android-icon-foreground.png', svg(mark({ s: 0.62 })));          // inside the adaptive-icon safe zone
await out('android-icon-monochrome.png', svg(mark({ s: 0.62, stroke: '#FFFFFF', dot: '#FFFFFF' })));
// Native splash: only the horizon, cropped to the same box the in-app launch animation uses (viewBox 120 270 800 480),
// so the animation can trace the pass up from it seamlessly. Rendered at 800x480; app.json sets imageWidth 150.
{
  const g = geometry(1);
  const line = `<line x1="${g.x1}" y1="${g.cy}" x2="${g.x2}" y2="${g.cy}" stroke="${INK}" stroke-width="${g.w}" stroke-linecap="round"/>`;
  const buf = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="120 270 800 480" width="800" height="480">${line}</svg>`);
  await sharp(buf).png().toFile(fileURLToPath(new URL('../assets/splash-icon.png', import.meta.url)));
}
await out('favicon.png', svg(mark({ s: 1.05 }), BG), 64);
console.log('brand assets written');
