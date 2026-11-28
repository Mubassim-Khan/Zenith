import { useEffect, useState } from 'react';
import { lookupFlight, type FlightInfo } from '@/lib/adsb';

/** Airline / route / airframe details for an aircraft (undefined while loading, null if the databases know nothing). */
export function useFlight(hex: string | undefined, callsign: string | undefined) {
  const [info, setInfo] = useState<FlightInfo | null | undefined>(undefined);
  useEffect(() => {
    setInfo(undefined);
    if (!hex) return;
    let dead = false;
    lookupFlight(callsign, hex).then((f) => { if (!dead) setInfo(f); });
    return () => { dead = true; };
  }, [hex, callsign]);
  return info;
}
