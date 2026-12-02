import { useEffect, useRef, useState } from 'react';
import type { Pose } from '@/hooks/orientation';
import { wrap180, wrap360 } from '@/lib/geo';

/**
 * Turns the sensor pose (already de-jittered by the orientation hook's one-euro filter, updated ~50×/s without re-rendering)
 * into one React state update per display frame. A light constant easing interpolates between sensor samples so motion
 * looks continuous at 60/120 Hz; nothing re-renders while the phone is still.
 */
export function useSmoothPose(getPose: () => Pose, active: boolean, fallback: { heading: number; pitch: number }) {
  const [pose, setPose] = useState(() => { const p = getPose(); return { h: p.heading, p: p.pitch, r: p.roll }; });
  const cur = useRef(pose);

  useEffect(() => {
    if (!active) return;
    let id = 0;
    const step = () => {
      const c = cur.current, t = getPose();
      const dh = wrap180(t.heading - c.h), dp = t.pitch - c.p, dr = wrap180(t.roll - c.r);
      if (Math.abs(dh) > 0.02 || Math.abs(dp) > 0.02 || Math.abs(dr) > 0.1) {
        const k = Math.abs(dh) > 45 || Math.abs(dp) > 45 ? 1 : 0.45;
        cur.current = { h: wrap360(c.h + dh * k), p: c.p + dp * k, r: c.r + dr * k };
        setPose(cur.current);
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [active, getPose]);

  // drag-to-look (no sensors) must follow the finger exactly, so only the sensor path is smoothed
  return active ? { heading: pose.h, pitch: pose.p, roll: pose.r } : { heading: fallback.heading, pitch: fallback.pitch, roll: 0 };
}
