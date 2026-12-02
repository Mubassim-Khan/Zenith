import { useEffect, useState } from 'react';
import { fetchTrack, type TrackPoint } from '@/lib/adsb';

/** The selected aircraft's flown track since take-off, refreshed every 90 s while it stays selected. */
export function useTrack(hex: string | undefined) {
  const [got, setGot] = useState<{ hex: string; pts: TrackPoint[] | null } | null>(null);
  useEffect(() => {
    if (!hex) return;
    let dead = false;
    const pull = () => fetchTrack(hex).then((pts) => { if (!dead) setGot({ hex, pts }); });
    pull();
    const id = setInterval(pull, 90_000);
    return () => { dead = true; clearInterval(id); };
  }, [hex]);
  // a track fetched for the previously selected aircraft is never shown for this one
  return hex && got?.hex === hex ? got.pts : null;
}
