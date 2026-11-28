import { useEffect, useRef, useState } from 'react';
import { wrap180, wrap360 } from '@/lib/geo';

/**
 * Eases a noisy sensor pose (heading, pitch in degrees) toward its latest value once per frame.
 * The gain grows with the square of the remaining error: a degree or two of hand tremor barely moves the picture, while a
 * deliberate turn catches up within a few frames. There is no dead-zone threshold, so nothing ticks back and forth at its edge.
 */
export function useSmoothPose(heading: number, pitch: number, active: boolean) {
  const target = useRef({ h: heading, p: pitch });
  const cur = useRef({ h: heading, p: pitch });
  const [pose, setPose] = useState({ h: heading, p: pitch });

  useEffect(() => { target.current = { h: heading, p: pitch }; }, [heading, pitch]);

  useEffect(() => {
    if (!active) { cur.current = { ...target.current }; setPose(cur.current); return; }
    let id = 0;
    const step = () => {
      const c = cur.current, t = target.current;
      const dh = wrap180(t.h - c.h), dp = t.p - c.p, d = Math.hypot(dh, dp);
      if (d > 0.01) {
        const k = d > 30 ? 1 : Math.min(0.45, (d / 5) ** 2);
        cur.current = { h: wrap360(c.h + dh * k), p: c.p + dp * k };
        setPose(cur.current);
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [active]);

  // drag-to-look (no sensors) must follow the finger exactly, so only the sensor path is smoothed
  return active ? { heading: pose.h, pitch: pose.p } : { heading, pitch };
}
