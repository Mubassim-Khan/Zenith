import {
  BlurStyle, Canvas, createPicture, PaintStyle, Picture, PointMode, Skia, StrokeCap, TileMode, useFont, type SkCanvas, type SkFont, type SkPaint,
} from '@shopify/react-native-skia';
import React, { useMemo } from 'react';
import type { Obj } from '@/hooks/tracker';
import { cardinal8, D2R } from '@/lib/geo';
import { PLANE_POINTS } from '@/lib/planeShape';
import { enu, limitingMag, makeProjector, type Scene, type Vec, type View } from '@/lib/skyProject';
import { DEFAULT_SKY, type Settings } from '@/store/settings';
import type { Mode, Palette } from '@/theme';

export type SkyCanvasProps = {
  view: View;
  scene: Scene;
  sunAlt: number;
  objects: Obj[];
  selectedId?: string | null;
  layers: Settings['layers'];
  /** Stellarium-style viewing options (atmosphere, ground, labels, grids, star density, light pollution) */
  opts?: Settings['sky'];
  /** faintest star visible to the eye here and now (light index); null = a perfect dark sky */
  faintest?: number | null;
  c: Palette;
  mode: Mode;
  /** AR overlay: no sky gradient, no ground fill */
  transparent?: boolean;
  trail?: { az: number; el: number }[];
  showLabels?: boolean;
  /** the view is being dragged/pinched: draw a lighter frame (fewer stars, no glow or Milky Way) to keep 60 fps */
  moving?: boolean;
};

const col = (s: string, a = 1) => { const c = Skia.Color(s); c[3] = c[3] * a; return c; };

const shade = (s: string, f: number) => { const k = Skia.Color(s); k[0] *= f; k[1] *= f; k[2] *= f; k[3] = 1; return k; };

function sky(sunAlt: number, c: Palette, mode: Mode): [string, string] {
  if (mode === 'red') return [c.skyTop, c.skyHorizon];
  if (sunAlt > 2) return ['#3C6EA6', '#A8C8E6'];
  if (sunAlt > -4) return ['#203B66', '#C7845E'];
  if (sunAlt > -10) return ['#101C38', '#4A4466'];
  if (sunAlt > -16) return ['#080E1E', '#1E2440'];
  return [c.skyTop, c.skyHorizon];
}

export default function SkyCanvasImpl(props: SkyCanvasProps) {
  const sans = useFont(require('@expo-google-fonts/geist/500Medium/Geist_500Medium.ttf'), 11.5);
  const mono = useFont(require('@expo-google-fonts/geist-mono/500Medium/GeistMono_500Medium.ttf'), 10);
  const { view } = props;
  const picture = useMemo(() => createPicture((canvas) => draw(canvas, props, sans, mono), { width: view.w, height: view.h }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.view, props.scene, props.sunAlt, props.objects, props.selectedId, props.layers, props.opts, props.faintest, props.mode, props.transparent, props.trail, props.moving, sans, mono]);
  return (
    <Canvas style={{ width: view.w, height: view.h }}>
      <Picture picture={picture} />
    </Canvas>
  );
}

function draw(cv: SkCanvas, P: SkyCanvasProps, sans: SkFont | null, mono: SkFont | null) {
  const { view, scene, c, layers, mode, transparent } = P;
  const { w, h } = view;
  const pr = makeProjector(view);
  const red = mode === 'red';
  const paint = () => { const p = Skia.Paint(); p.setAntiAlias(true); return p; };
  const onScreen = (q: [number, number] | null, m = 40): q is [number, number] => !!q && q[0] > -m && q[0] < w + m && q[1] > -m && q[1] < h + m;
  const labels: { x: number; y: number; text: string; color: string; font: SkFont | null; prio: number }[] = [];
  const zoom = Math.max(1, 60 / view.fov);
  const moving = !!P.moving;
  const SO = P.opts ?? DEFAULT_SKY;
  // atmosphere off = black space: behave as if the Sun were far below the horizon
  const sunAlt = SO.atmosphere || transparent ? P.sunAlt : -30;

  // ---- sky background
  if (!transparent) {
    const [top, hor] = sky(sunAlt, c, mode);
    const hz = pr.p(enu(view.az, 0));
    const hy = hz ? hz[1] : h;
    const bg = paint();
    bg.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: hy - h * 1.1 }, { x: 0, y: hy }, [col(top), col(hor)], null, TileMode.Clamp));
    cv.drawRect(Skia.XYWHRect(0, 0, w, h), bg);
  }
  const dark = sunAlt < -8;

  // ---- Milky Way
  if (layers.milkyWay && dark && !moving && (P.faintest == null || P.faintest >= 5.4)) {
    const mwP = paint();
    mwP.setColor(col(red ? c.star : '#C8D4FF', transparent ? 0.03 : 0.045));
    for (const level of scene.mw) {
      for (const ring of level) {
        const path = Skia.PathBuilder.Make();
        let started = false, ok = true;
        for (const v of ring) {
          const q = pr.p(v);
          if (!q) { ok = false; break; }
          if (!started) { path.moveTo(q[0], q[1]); started = true; } else path.lineTo(q[0], q[1]);
        }
        if (ok && started) { path.close(); cv.drawPath(path.build(), mwP); }
      }
    }
  }

  // ---- alt/az grid
  if (layers.grid) {
    const g = paint(); g.setStyle(PaintStyle.Stroke); g.setStrokeWidth(0.7); g.setColor(col(c.grid.startsWith('rgba') ? '#A0B4DC' : c.grid, 0.18));
    for (let alt = 15; alt < 90; alt += 15) {
      const path = Skia.PathBuilder.Make(); let pen = false;
      for (let az = 0; az <= 360; az += 3) { const q = pr.p(enu(az, alt)); if (onScreen(q, 400)) { pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } else pen = false; }
      cv.drawPath(path.build(), g);
    }
    for (let az = 0; az < 360; az += 30) {
      const path = Skia.PathBuilder.Make(); let pen = false;
      for (let alt = 0; alt <= 88; alt += 4) { const q = pr.p(enu(az, alt)); if (onScreen(q, 400)) { pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } else pen = false; }
      cv.drawPath(path.build(), g);
    }
  }

  // ---- equatorial grid (RA/Dec), drawn warmer than the alt/az grid so the two read apart
  if (SO.eqGrid) {
    const g = paint(); g.setStyle(PaintStyle.Stroke); g.setStrokeWidth(0.7); g.setColor(col(red ? c.star : '#D9A66A', 0.28));
    const path = Skia.PathBuilder.Make();
    for (const line of scene.eq) {
      let pen = false;
      for (const v of line) { const q = pr.p(v); if (q && onScreen(q, 400)) { pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } else pen = false; }
    }
    cv.drawPath(path.build(), g);
  }

  // ---- constellations
  if (layers.constellations && sunAlt < -4) {
    const lp = paint(); lp.setStyle(PaintStyle.Stroke); lp.setStrokeWidth(transparent ? 1.1 : 0.9); lp.setStrokeCap(StrokeCap.Round);
    lp.setColor(col(red ? c.star : '#A6B9E0', transparent ? 0.45 : 0.32));
    const path = Skia.PathBuilder.Make();
    for (const k of scene.consts) {
      for (const [a, b] of k.segs) {
        if (a[2] < -0.05 && b[2] < -0.05) continue;
        const qa = pr.p(a), qb = pr.p(b);
        if (!qa || !qb || (!onScreen(qa, 200) && !onScreen(qb, 200))) continue;
        if (Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) > w * 1.2) continue;
        path.moveTo(qa[0], qa[1]); path.lineTo(qb[0], qb[1]);
      }
      if (k.labelAlt > 2) {
        const q = pr.p(k.label);
        if (onScreen(q, -10)) labels.push({ x: q[0], y: q[1], text: k.name.toUpperCase(), color: red ? c.text3 : 'rgba(170,190,230,0.55)', font: mono, prio: 1 });
      }
    }
    cv.drawPath(path.build(), lp);
  }

  // ---- stars
  // Stars are bucketed by (colour, size, brightness) and each bucket is one drawPoints call, instead of thousands of
  // separate drawCircle calls across the JS↔native bridge. That is the difference between ~15 ms and ~3 ms per frame.
  if (layers.stars) {
    let lim = limitingMag(sunAlt, view.fov) + SO.starDensity;
    // zooming in is like raising binoculars: it reaches fainter stars from the same place
    if (P.faintest != null) lim = Math.min(lim, P.faintest + SO.starDensity + Math.max(0, Math.log2(90 / Math.max(5, view.fov))) * 0.8);
    lim -= moving ? 0.7 : 0;
    const buckets = new Map<string, { color: string; r: number; a: number; pts: { x: number; y: number }[] }>();
    const glow = paint(); glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 3.5, false));
    const zs = Math.min(1.8, Math.sqrt(zoom));
    for (const s of scene.stars) {
      if (s.mag > lim) break; // sorted by magnitude
      if (s.alt < -0.5) continue;
      const q = pr.p(s.v);
      if (!onScreen(q, 6)) continue;
      const r = Math.max(0.55, (lim + 0.6 - s.mag) * 0.42) * zs;
      const extinction = s.alt < 8 ? 0.45 + s.alt * 0.07 : 1;
      const color = red ? c.star : s.color;
      if (!moving && s.mag < 1.6) { glow.setColor(col(color, 0.35 * extinction)); cv.drawCircle(q[0], q[1], r * 2.6, glow); }
      const rq = Math.round(r * 5) / 5, aq = Math.round(Math.min(1, 0.55 + (lim - s.mag) * 0.12) * extinction * 8) / 8;
      const key = `${color}|${rq}|${aq}`;
      let bk = buckets.get(key);
      if (!bk) buckets.set(key, (bk = { color, r: rq, a: aq, pts: [] }));
      bk.pts.push({ x: q[0], y: q[1] });
      if (!moving && s.name && (s.mag < 1.2 || zoom > 1.6)) labels.push({ x: q[0] + r + 4, y: q[1] + 4, text: s.name, color: red ? c.text2 : 'rgba(236,230,218,0.72)', font: sans, prio: 2 });
    }
    const sp = paint(); sp.setStyle(PaintStyle.Stroke); sp.setStrokeCap(StrokeCap.Round);
    for (const bk of buckets.values()) {
      sp.setColor(col(bk.color, bk.a)); sp.setStrokeWidth(bk.r * 2);
      cv.drawPoints(PointMode.Points, bk.pts, sp);
    }
  }

  // ---- deep sky (Messier)
  if (layers.deepSky && dark) {
    const mp = paint(); mp.setStyle(PaintStyle.Stroke); mp.setStrokeWidth(1); mp.setColor(col(red ? c.star : '#9FD3C7', 0.7));
    for (const m of scene.messier) {
      if (m.alt < 0 || m.mag > 9) continue;
      const q = pr.p(m.v);
      if (!onScreen(q, 4)) continue;
      cv.drawCircle(q[0], q[1], 3.2, mp);
      if (zoom > 1.4 || m.mag < 5) labels.push({ x: q[0] + 6, y: q[1] + 4, text: m.name ? `${m.id} ${m.name}` : m.id, color: red ? c.text3 : 'rgba(159,211,199,0.85)', font: mono, prio: 1 });
    }
  }

  // ---- Sun, Moon, planets
  if (layers.planets) {
    for (const b of scene.bodies) {
      if (b.alt < -1) continue;
      // Uranus and Neptune need a dark sky (or binoculars), so they fade out with the stars in "My sky"
      if (P.faintest != null && b.mag > Math.max(P.faintest, 1) && b.id !== 'moon' && b.id !== 'sun') continue;
      const q = pr.p(b.v);
      if (!onScreen(q, 20)) continue;
      const color = red ? c.star : b.color;
      const r = b.id === 'sun' ? 10 : b.id === 'moon' ? 9 : Math.max(2.6, Math.min(5.5, 4.2 - b.mag * 0.55));
      const g = paint(); g.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, b.id === 'sun' ? 14 : 5, false));
      g.setColor(col(color, b.id === 'sun' ? 0.55 : 0.35)); cv.drawCircle(q[0], q[1], r * 2.2, g);
      const d = paint(); d.setColor(col(color, 1)); cv.drawCircle(q[0], q[1], r, d);
      if (b.id === 'moon') {
        // terminator: shade the unlit fraction
        const shade = paint(); shade.setColor(col('#0B0C10', 0.78));
        const off = (b.illum * 2 - 1) * r * 2;
        cv.save(); const clip = Skia.PathBuilder.Make(); clip.addCircle(q[0], q[1], r); cv.clipPath(clip.build(), 1, true);
        cv.drawCircle(q[0] - off, q[1], r, shade); cv.restore();
      }
      labels.push({ x: q[0] + r + 5, y: q[1] + 4, text: b.name, color: red ? c.text : color, font: sans, prio: 4 });
    }
  }

  // ---- trail of the selected object
  if (P.trail && P.trail.length > 1) {
    const tp = paint(); tp.setStyle(PaintStyle.Stroke); tp.setStrokeWidth(1.6); tp.setStrokeCap(StrokeCap.Round);
    tp.setColor(col(c.accent, 0.9));
    tp.setPathEffect(Skia.PathEffect.MakeDash([2, 6], 0));
    const path = Skia.PathBuilder.Make(); let pen = false;
    for (const t of P.trail) { const q = pr.p(enu(t.az, t.el)); if (onScreen(q, 300)) { pen ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); pen = true; } else pen = false; }
    cv.drawPath(path.build(), tp);
  }

  // ---- satellites & aircraft
  {
    const satLit: { x: number; y: number }[] = [], satDark: { x: number; y: number }[] = [];
    const dot = paint(), ring = paint();
    ring.setStyle(PaintStyle.Stroke); ring.setStrokeWidth(1.5); ring.setColor(col(c.accent));
    const planes = Skia.PathBuilder.Make(), planesSel = Skia.PathBuilder.Make();
    for (const o of P.objects) {
      if (o.el < -0.5) continue;
      if (o.kind === 'sat' ? !layers.sats : !layers.planes) continue;
      const q = pr.p(enu(o.az, o.el));
      if (!onScreen(q, 10)) continue;
      const sel = o.id === P.selectedId;
      const color = o.kind === 'sat' ? c.sat : c.plane;
      if (o.kind === 'sat') {
        if (sel) { dot.setColor(col(color)); cv.drawCircle(q[0], q[1], 4.5, dot); }
        else (o.sunlit === false ? satDark : satLit).push({ x: q[0], y: q[1] });
      } else {
        // airliner silhouette, nose along the direction the aircraft is moving across the sky
        const pb = sel ? planesSel : planes, k = sel ? 0.52 : 0.4;
        let ang = 0;
        if (o.next) { const q2 = pr.p(enu(o.next.az, o.next.el)); if (q2 && (q2[0] !== q[0] || q2[1] !== q[1])) ang = Math.atan2(q2[0] - q[0], -(q2[1] - q[1])); }
        const ca = Math.cos(ang), sa = Math.sin(ang);
        PLANE_POINTS.forEach(([px, py], i) => {
          const x = q[0] + (px * ca - py * sa) * k, y = q[1] + (px * sa + py * ca) * k;
          if (i) pb.lineTo(x, y); else pb.moveTo(x, y);
        });
        pb.close();
      }
      if (sel) cv.drawCircle(q[0], q[1], 13, ring);
      if (sel || (!moving && o.kind === 'sat' && o.el > 30 && zoom > 1.2)) labels.push({ x: q[0] + 8, y: q[1] - 6, text: o.name, color: sel ? c.accent : color, font: sans, prio: sel ? 9 : 3 });
    }
    const sp = paint(); sp.setStyle(PaintStyle.Stroke); sp.setStrokeCap(StrokeCap.Round); sp.setStrokeWidth(6);
    if (satDark.length) { sp.setColor(col(c.sat, 0.5)); cv.drawPoints(PointMode.Points, satDark, sp); }
    if (satLit.length) { sp.setColor(col(c.sat)); cv.drawPoints(PointMode.Points, satLit, sp); }
    dot.setColor(col(c.plane)); cv.drawPath(planes.build(), dot);
    dot.setColor(col(c.plane)); cv.drawPath(planesSel.build(), dot);
  }

  // ---- ground + horizon
  const pts: [number, number][] = [];
  // only the half of the horizon in front of the viewer: points behind project to the far side and would zig-zag
  for (let a = -105; a <= 105; a += 1.5) { const q = pr.p(enu(view.az + a, 0)); if (q && Math.abs(q[0] - w / 2) < w * 4) pts.push(q); }
  if (pts.length > 2) {
    const g = grass(sunAlt, mode);
    if (!transparent && SO.ground && !drawGround(cv, view, pr.scale, shade(sky(sunAlt, c, mode)[1], 0.55), g)) {
      // fallback (no runtime shaders): fill under the horizon polyline with the grass colour
      const gp = paint(); gp.setColor(col(g.flat, 0.98));
      const path = Skia.PathBuilder.Make();
      path.moveTo(pts[0][0], h + 4000);
      for (const q of pts) path.lineTo(q[0], q[1]);
      path.lineTo(pts[pts.length - 1][0], h + 4000); path.close();
      cv.drawPath(path.build(), gp);
    }
    const hl = paint(); hl.setStyle(PaintStyle.Stroke); hl.setStrokeWidth(1); hl.setColor(col(transparent ? '#FFFFFF' : c.groundLine, transparent ? 0.4 : 1));
    const line = Skia.PathBuilder.Make(); pts.forEach((q, i) => (i ? line.lineTo(q[0], q[1]) : line.moveTo(q[0], q[1])));
    cv.drawPath(line.build(), hl);
  }
  for (let a = 0; a < 360 && SO.cardinals; a += 45) {
    const q = pr.p(enu(a, 0));
    if (!onScreen(q, -14)) continue;
    labels.push({ x: q[0] - 6, y: q[1] + 18, text: cardinal8(a), color: a === 0 ? c.accent : red ? c.text2 : 'rgba(237,233,225,0.8)', font: mono, prio: 8 });
  }

  // ---- labels (simple collision avoidance, highest priority first)
  if (P.showLabels !== false && SO.labels) {
    labels.sort((a, b) => b.prio - a.prio);
    const placed: [number, number, number, number][] = [];
    const lp: SkPaint = paint();
    for (const L of labels) {
      if (!L.font) continue;
      const tw = L.font.measureText(L.text).width, th = 12;
      const box: [number, number, number, number] = [L.x, L.y - th, L.x + tw, L.y + 2];
      if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > h) continue;
      if (placed.some((p) => !(box[2] < p[0] || box[0] > p[2] || box[3] < p[1] || box[1] > p[3]))) continue;
      placed.push(box);
      lp.setColor(col(L.color.startsWith('rgba') ? rgbaHex(L.color)[0] : L.color, L.color.startsWith('rgba') ? rgbaHex(L.color)[1] : 1));
      cv.drawText(L.text, L.x, L.y, lp, L.font);
    }
  }
}

/** Grass colours for the light: bright green by day, warm at golden hour, grey-green at dusk, blue-black at night. */
type Grass = { light: number[]; dark: number[]; flat: string };
const GRASS_KEYS: [number, string, string][] = [
  // sun altitude, lit blades, shadowed base
  [-18, '#1B2721', '#080C0A'],
  [-10, '#24352B', '#0B120D'],
  [-4, '#33452F', '#121A10'],
  [2, '#6E7A35', '#2A3315'],
  [10, '#6A9A3A', '#2C4F1A'],
  [30, '#79B045', '#335C1E'],
];
const hex3 = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
function grass(sunAlt: number, mode: Mode): Grass {
  if (mode === 'red') return { light: [0.2, 0.035, 0.03], dark: [0.05, 0.008, 0.006], flat: '#0E0302' };
  const k = GRASS_KEYS;
  let i = 0;
  while (i < k.length - 2 && sunAlt > k[i + 1][0]) i++;
  const t = Math.max(0, Math.min(1, (sunAlt - k[i][0]) / (k[i + 1][0] - k[i][0])));
  const mix = (a: string, b: string) => hex3(a).map((v, j) => v + (hex3(b)[j] - v) * t);
  const light = mix(k[i][1], k[i + 1][1]), dark = mix(k[i][2], k[i + 1][2]);
  const flat = '#' + dark.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  return { light, dark, flat };
}

/**
 * The ground, shaded per pixel: every pixel is turned back into a sky direction (inverse stereographic projection) and
 * painted when that direction is below the horizon. Exact for any pose, including a phone pointed straight at the floor,
 * which a "fill under the horizon line" polygon can't express.
 * It is a grassy field: each ground pixel is projected onto a flat plane under the viewer, so the noise that draws the
 * grass is in perspective (coarse tufts at your feet, fine texture towards the horizon), with thin blade streaks on top and
 * a haze of the horizon sky colour in the distance. The colours follow the Sun (see `grass`).
 */
let groundFx: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;
function drawGround(cv: SkCanvas, view: View, scale: number, horizon: Float32Array, g: Grass): boolean {
  if (view.proj !== 'stereo') return false;
  if (groundFx === undefined) {
    groundFx = Skia.RuntimeEffect.Make(`
      uniform float2 res; uniform float scale; uniform float3 f; uniform float3 r; uniform float3 u;
      uniform float4 horizon; uniform float3 lit; uniform float3 base;
      float hash(float2 q) { q = fract(q * float2(123.34, 456.21)); q += dot(q, q + 45.32); return fract(q.x * q.y); }
      float noise(float2 q) {
        float2 i = floor(q); float2 w = fract(q); w = w * w * (3.0 - 2.0 * w);
        return mix(mix(hash(i), hash(i + float2(1, 0)), w.x), mix(hash(i + float2(0, 1)), hash(i + float2(1, 1)), w.x), w.y);
      }
      float fbm(float2 q) { float v = 0.0; float a = 0.5; for (int k = 0; k < 4; k++) { v += a * noise(q); q *= 2.03; a *= 0.5; } return v; }
      half4 main(float2 p) {
        float X = (p.x - res.x * 0.5) / scale;
        float Y = -(p.y - res.y * 0.5) / scale;
        float rho = length(float2(X, Y));
        float c = 2.0 * atan(rho * 0.5);
        float s = rho > 0.000001 ? sin(c) / rho : 1.0;
        float3 d = cos(c) * f + s * (X * r + Y * u);
        float a = smoothstep(0.0, -0.004, d.z);
        if (a <= 0.0) return half4(0);
        // where this ray meets a flat field 1.6 m below the eye
        float depth = max(-d.z, 0.012);
        float2 gp = d.xy / depth * 1.6;
        float dist = length(gp);
        // patches of lighter and darker grass, then finer clumps
        float patches = fbm(gp * 0.18);
        float clumps = fbm(gp * 1.7 + 7.0);
        // blades: thin streaks in screen space, fading out where the field is far away and too fine to resolve
        float blades = noise(float2(p.x * 0.55, p.y * 0.06)) * smoothstep(0.02, 0.35, depth);
        float v = clamp(0.25 + 0.55 * patches + 0.25 * (clumps - 0.5) + 0.3 * (blades - 0.5), 0.0, 1.0);
        float3 col = mix(base, lit, v);
        // a little warmth and dryness in places
        col *= 1.0 + 0.08 * (noise(gp * 0.05 + 3.0) - 0.5);
        // distance haze into the horizon sky colour
        float haze = 1.0 - exp(-dist * 0.012);
        col = mix(col, horizon.rgb, clamp(haze, 0.0, 0.85));
        // slightly darker right under the viewer (own shadow, looking down)
        col *= mix(1.0, 0.8, smoothstep(0.6, 1.0, depth));
        return half4(half3(col * a), half(a));
      }`);
  }
  if (!groundFx) return false;
  const h = view.az * D2R, pt = view.alt * D2R;
  const f = [Math.sin(h) * Math.cos(pt), Math.cos(h) * Math.cos(pt), Math.sin(pt)];
  const r = [Math.cos(h), -Math.sin(h), 0];
  const u = [-Math.sin(h) * Math.sin(pt), -Math.cos(h) * Math.sin(pt), Math.cos(pt)];
  const shader = groundFx.makeShader([view.w, view.h, scale, ...f, ...r, ...u, ...Array.from(horizon), ...g.light, ...g.dark]);
  const p = Skia.Paint(); p.setShader(shader);
  cv.drawRect(Skia.XYWHRect(0, 0, view.w, view.h), p);
  return true;
}

/** 'rgba(r,g,b,a)' → ['#rrggbb', a] (Skia.Color handles hex best across platforms) */
function rgbaHex(s: string): [string, number] {
  const m = s.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (!m) return [s, 1];
  const hx = (n: string) => Number(n).toString(16).padStart(2, '0');
  return [`#${hx(m[1])}${hx(m[2])}${hx(m[3])}`, Number(m[4])];
}

export type { Vec };
