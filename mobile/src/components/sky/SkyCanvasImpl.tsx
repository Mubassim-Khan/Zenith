import {
  BlurStyle, Canvas, createPicture, PaintStyle, Picture, Skia, StrokeCap, TileMode, useFont, type SkCanvas, type SkFont, type SkPaint,
} from '@shopify/react-native-skia';
import React, { useMemo } from 'react';
import type { Obj } from '@/hooks/tracker';
import { cardinal8 } from '@/lib/geo';
import { enu, limitingMag, makeProjector, type Scene, type Vec, type View } from '@/lib/skyProject';
import type { Settings } from '@/store/settings';
import type { Mode, Palette } from '@/theme';

export type SkyCanvasProps = {
  view: View;
  scene: Scene;
  sunAlt: number;
  objects: Obj[];
  selectedId?: string | null;
  layers: Settings['layers'];
  c: Palette;
  mode: Mode;
  /** AR overlay: no sky gradient, no ground fill */
  transparent?: boolean;
  trail?: { az: number; el: number }[];
  showLabels?: boolean;
};

const col = (s: string, a = 1) => { const c = Skia.Color(s); c[3] = c[3] * a; return c; };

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
    [props.view, props.scene, props.sunAlt, props.objects, props.selectedId, props.layers, props.mode, props.transparent, props.trail, sans, mono]);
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

  // ---- sky background
  if (!transparent) {
    const [top, hor] = sky(P.sunAlt, c, mode);
    const hz = pr.p(enu(view.az, 0));
    const hy = hz ? hz[1] : h;
    const bg = paint();
    bg.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: hy - h * 1.1 }, { x: 0, y: hy }, [col(top), col(hor)], null, TileMode.Clamp));
    cv.drawRect(Skia.XYWHRect(0, 0, w, h), bg);
  }
  const dark = P.sunAlt < -8;

  // ---- Milky Way
  if (layers.milkyWay && dark) {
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

  // ---- constellations
  if (layers.constellations && P.sunAlt < -4) {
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
  if (layers.stars) {
    const lim = limitingMag(P.sunAlt, view.fov);
    const sp = paint();
    const glow = paint(); glow.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 3.5, false));
    for (const s of scene.stars) {
      if (s.mag > lim) break; // sorted by magnitude
      if (s.alt < -0.5) continue;
      const q = pr.p(s.v);
      if (!onScreen(q, 6)) continue;
      const r = Math.max(0.55, (lim + 0.6 - s.mag) * 0.42) * Math.min(1.8, Math.sqrt(zoom));
      const extinction = s.alt < 8 ? 0.45 + s.alt * 0.07 : 1;
      const color = red ? c.star : s.color;
      if (s.mag < 1.6) { glow.setColor(col(color, 0.35 * extinction)); cv.drawCircle(q[0], q[1], r * 2.6, glow); }
      sp.setColor(col(color, Math.min(1, 0.55 + (lim - s.mag) * 0.12) * extinction));
      cv.drawCircle(q[0], q[1], r, sp);
      if (s.name && (s.mag < 1.2 || zoom > 1.6)) labels.push({ x: q[0] + r + 4, y: q[1] + 4, text: s.name, color: red ? c.text2 : 'rgba(236,230,218,0.72)', font: sans, prio: 2 });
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
  for (const o of P.objects) {
    if (o.el < -0.5) continue;
    if (o.kind === 'sat' ? !layers.sats : !layers.planes) continue;
    const q = pr.p(enu(o.az, o.el));
    if (!onScreen(q, 10)) continue;
    const sel = o.id === P.selectedId;
    const color = o.kind === 'sat' ? c.sat : c.plane;
    const d = paint(); d.setColor(col(color, o.kind === 'sat' && o.sunlit === false ? 0.5 : 1));
    if (o.kind === 'sat') cv.drawCircle(q[0], q[1], sel ? 4.5 : 3, d);
    else {
      const s = sel ? 6 : 4.5; const path = Skia.PathBuilder.Make();
      path.moveTo(q[0], q[1] - s); path.lineTo(q[0] + s * 0.8, q[1] + s * 0.7); path.lineTo(q[0] - s * 0.8, q[1] + s * 0.7); path.close();
      cv.drawPath(path.build(), d);
    }
    if (sel) {
      const ring = paint(); ring.setStyle(PaintStyle.Stroke); ring.setStrokeWidth(1.5); ring.setColor(col(c.accent));
      cv.drawCircle(q[0], q[1], 13, ring);
    }
    if (sel || (o.kind === 'sat' && o.el > 30 && zoom > 1.2)) labels.push({ x: q[0] + 8, y: q[1] - 6, text: o.name, color: sel ? c.accent : color, font: sans, prio: sel ? 9 : 3 });
  }

  // ---- ground + horizon
  const pts: [number, number][] = [];
  // only the half of the horizon in front of the viewer: points behind project to the far side and would zig-zag
  for (let a = -105; a <= 105; a += 1.5) { const q = pr.p(enu(view.az + a, 0)); if (q && Math.abs(q[0] - w / 2) < w * 4) pts.push(q); }
  if (pts.length > 2) {
    if (!transparent) {
      const gp = paint(); gp.setColor(col(c.ground, 0.97));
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
  for (let a = 0; a < 360; a += 45) {
    const q = pr.p(enu(a, 0));
    if (!onScreen(q, -14)) continue;
    labels.push({ x: q[0] - 6, y: q[1] + 18, text: cardinal8(a), color: a === 0 ? c.accent : red ? c.text2 : 'rgba(237,233,225,0.8)', font: mono, prio: 8 });
  }

  // ---- labels (simple collision avoidance, highest priority first)
  if (P.showLabels !== false) {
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

/** 'rgba(r,g,b,a)' → ['#rrggbb', a] (Skia.Color handles hex best across platforms) */
function rgbaHex(s: string): [string, number] {
  const m = s.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (!m) return [s, 1];
  const hx = (n: string) => Number(n).toString(16).padStart(2, '0');
  return [`#${hx(m[1])}${hx(m[2])}${hx(m[3])}`, Number(m[4])];
}

export type { Vec };
