import * as Location from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchPlanes, planeAt, planeEvent, type RawPlane } from '@/lib/adsb';
import { KT_TO_KMH, Observer } from '@/lib/geo';
import {
  makeCtx, MIN_SUN_DEPRESSION, Pass, periodMinutes, predictPasses, satLook, type SatDef,
} from '@/lib/orbit';
import { GroupId, loadGroup } from '@/lib/tle';
import { hydrateSettings, useSettings } from '@/store/settings';

export type Obj = {
  kind: 'sat' | 'air';
  id: string; // sat-25544 | air-abc123
  name: string;
  sub: string;
  az: number;
  el: number;
  rangeKm: number;
  altKm: number;
  speedKmh: number;
  lat: number;
  lon: number;
  sunlit?: boolean;
  track?: number | null;
  vrFpm?: number;
  type?: string;
  reg?: string;
};

export type UpcomingEvent = {
  key: string;
  kind: 'sat' | 'air';
  id: string;
  name: string;
  startT: number; // when it becomes clearly visible
  startAz: number; startEl: number;
  peakT: number; peakAz: number; peakEl: number;
  endT: number; endAz: number;
  visibleNow: boolean;
  passId?: string;
  visibility?: Pass['visibility'];
};

type TrackerState = {
  now: number;
  observer: Observer | null;
  locStatus: 'loading' | 'ok' | 'denied' | 'manual';
  sun: { el: number; az: number };
  darkness: 'day' | 'twilight' | 'night';
  satStatus: 'loading' | 'ok' | 'error';
  satError: string | null;
  epochAgeH: number;
  objects: Obj[];
  passes: Pass[];
  passProgress: number;
  planeStatus: 'off' | 'loading' | 'ok' | 'error';
  planeError: string | null;
  planeFetchedAt: number;
  planeCount: number;
  events: UpcomingEvent[];
  satDefs: Map<number, SatDef>;
  rawPlanes: Map<string, RawPlane>;
  /** recent positions per aircraft hex (oldest first), for Flightradar-style trails */
  trails: Map<string, { lat: number; lon: number; altFt: number; t: number }[]>;
  refresh: () => void;
};

const Ctx = createContext<TrackerState | null>(null);
export const useTracker = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('TrackerProvider missing');
  return c;
};

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export function TrackerProvider({ children }: { children: React.ReactNode }) {
  const settings = useSettings();
  const [now, setNow] = useState(Date.now());
  const [gpsObs, setGpsObs] = useState<Observer | null>(null);
  const [locDenied, setLocDenied] = useState(false);
  const [sats, setSats] = useState<SatDef[]>([]);
  const [satStatus, setSatStatus] = useState<TrackerState['satStatus']>('loading');
  const [satError, setSatError] = useState<string | null>(null);
  const [epochAgeH, setEpochAgeH] = useState(0);
  const [passes, setPasses] = useState<Pass[]>([]);
  const [passProgress, setPassProgress] = useState(0);
  const [feed, setFeed] = useState<{ planes: RawPlane[]; at: number }>({ planes: [], at: 0 });
  const [planeStatus, setPlaneStatus] = useState<TrackerState['planeStatus']>('loading');
  const [planeError, setPlaneError] = useState<string | null>(null);
  const [events, setEvents] = useState<UpcomingEvent[]>([]);
  const [reload, setReload] = useState(0);
  const tickN = useRef(0);
  const trailsRef = useRef(new Map<string, { lat: number; lon: number; altFt: number; t: number }[]>());

  useEffect(() => { hydrateSettings(); }, []);

  // ---- observer (manual override > GPS)
  const manual = settings.manualLocation;
  // memoised: effects below depend on this object's identity
  const observer: Observer | null = useMemo(
    () => (manual ? { lat: manual.lat, lon: manual.lon, altM: 0 } : gpsObs),
    [manual?.lat, manual?.lon, gpsObs]); // eslint-disable-line react-hooks/exhaustive-deps
  const locStatus: TrackerState['locStatus'] = settings.manualLocation ? 'manual' : gpsObs ? 'ok' : locDenied ? 'denied' : 'loading';

  useEffect(() => {
    let sub: Location.LocationSubscription | undefined;
    let cancelled = false;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        const granted = perm.granted || (await Location.requestForegroundPermissionsAsync()).granted;
        if (!granted) { setLocDenied(true); return; }
        setLocDenied(false);
        const last = await Location.getLastKnownPositionAsync();
        if (last && !cancelled) setGpsObs({ lat: last.coords.latitude, lon: last.coords.longitude, altM: last.coords.altitude ?? 0 });
        const cur = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) setGpsObs({ lat: cur.coords.latitude, lon: cur.coords.longitude, altM: cur.coords.altitude ?? 0 });
        sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 1000 }, (l) =>
          setGpsObs({ lat: l.coords.latitude, lon: l.coords.longitude, altM: l.coords.altitude ?? 0 }));
      } catch { if (!cancelled) setLocDenied(true); }
    })();
    return () => { cancelled = true; sub?.remove(); };
  }, [reload, settings.onboarded]);

  // ---- clock
  useEffect(() => {
    const id = setInterval(() => { tickN.current++; setNow(Date.now()); }, 1000);
    return () => clearInterval(id);
  }, []);

  // ---- orbital elements
  const groupsKey = settings.groups.join(',');
  useEffect(() => {
    let dead = false;
    setSatStatus('loading');
    (async () => {
      try {
        const results = await Promise.all((settings.groups as GroupId[]).map((g) => loadGroup(g, reload > 0)));
        if (dead) return;
        const byId = new Map<number, SatDef>();
        results.forEach((r) => r.sats.forEach((s) => byId.set(s.norad, s)));
        setSats([...byId.values()]);
        setEpochAgeH(Math.max(...results.map((r) => r.epochAgeH), 0));
        setSatStatus('ok'); setSatError(null);
      } catch (e: any) {
        if (dead) return;
        setSatStatus('error'); setSatError(e?.message ?? 'Could not load satellite data');
      }
    })();
    return () => { dead = true; };
  }, [groupsKey, reload]);

  const satDefs = useMemo(() => new Map(sats.map((s) => [s.norad, s])), [sats]);

  // ---- passes (background, chunked)
  const obsKey = observer ? `${observer.lat.toFixed(1)},${observer.lon.toFixed(1)}` : '';
  useEffect(() => {
    if (!observer || !sats.length) return;
    let dead = false;
    (async () => {
      const leo = sats.filter((s) => periodMinutes(s.rec) < 225);
      const out: Pass[] = [];
      const from = Date.now();
      for (let i = 0; i < leo.length; i++) {
        try { out.push(...predictPasses(leo[i], observer, from, 24, settings.minElev)); } catch { /* skip */ }
        if (i % 6 === 5) {
          if (dead) return;
          setPassProgress((i + 1) / leo.length);
          await tick();
        }
      }
      if (dead) return;
      out.sort((a, b) => a.riseT - b.riseT);
      setPasses(out);
      setPassProgress(1);
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sats, obsKey, settings.minElev]);

  // ---- aircraft feed
  const obsRef = useRef(observer);
  obsRef.current = observer;
  useEffect(() => {
    if (!settings.planesOn) { setPlaneStatus('off'); return; }
    let dead = false;
    const pull = async () => {
      const o = obsRef.current;
      if (!o || dead || AppState.currentState !== 'active') return;
      try {
        const f = await fetchPlanes(o, settings.planeRadiusNm);
        if (dead) return;
        // remember each aircraft's track so maps can draw where it has been
        const tr = trailsRef.current;
        const seen = new Set<string>();
        for (const p of f.planes) {
          if (p.lat == null || p.lon == null) continue;
          seen.add(p.hex);
          const arr = tr.get(p.hex) ?? [];
          const last = arr[arr.length - 1];
          if (!last || last.lat !== p.lat || last.lon !== p.lon) arr.push({ lat: p.lat, lon: p.lon, altFt: typeof p.alt_baro === 'number' ? p.alt_baro : 0, t: f.fetchedAt });
          if (arr.length > 90) arr.splice(0, arr.length - 90);
          tr.set(p.hex, arr);
        }
        for (const k of [...tr.keys()]) if (!seen.has(k) && (tr.get(k)!.at(-1)!.t < f.fetchedAt - 5 * 60e3)) tr.delete(k);
        setFeed({ planes: f.planes, at: f.fetchedAt });
        setPlaneStatus('ok'); setPlaneError(null);
      } catch (e: any) {
        if (!dead) { setPlaneStatus('error'); setPlaneError(e?.message ?? 'Aircraft feed unavailable'); }
      }
    };
    pull();
    const id = setInterval(pull, 10000);
    return () => { dead = true; clearInterval(id); };
  }, [settings.planesOn, settings.planeRadiusNm, obsKey, reload]);

  // ---- live objects
  const rawPlanes = useMemo(() => new Map(feed.planes.map((p) => [p.hex, p])), [feed]);
  const live = useMemo(() => {
    if (!observer) return { objects: [] as Obj[], sun: { el: -90, az: 0 } };
    const ctx = makeCtx(new Date(now), observer);
    const objects: Obj[] = [];
    for (const s of sats) {
      const l = satLook(s, ctx);
      if (!l || l.el < -1) continue;
      objects.push({
        kind: 'sat', id: `sat-${s.norad}`, name: s.name, sub: `NORAD ${s.norad}`,
        az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600,
        lat: l.lat, lon: l.lon, sunlit: l.sunlit,
      });
    }
    if (settings.planesOn) {
      for (const p of feed.planes) {
        const l = planeAt(p, feed.at, now, observer);
        if (!l || l.onGround) continue;
        objects.push({
          kind: 'air', id: `air-${l.id}`, name: l.call, sub: [l.type, l.reg].filter(Boolean).join(' · ') || 'Aircraft',
          az: l.az, el: l.el, rangeKm: l.rangeKm, altKm: (l.altFt * 0.0003048), speedKmh: l.gsKt * KT_TO_KMH,
          lat: l.lat, lon: l.lon, track: l.track, vrFpm: l.vrFpm, type: l.type, reg: l.reg,
        });
      }
    }
    return { objects, sun: { el: ctx.sunEl, az: ctx.sunAz } };
  }, [now, observer, sats, feed, settings.planesOn]);

  const darkness: TrackerState['darkness'] = live.sun.el <= MIN_SUN_DEPRESSION ? 'night' : live.sun.el < 0 ? 'twilight' : 'day';

  // ---- merged upcoming events (every ~3 s)
  useEffect(() => {
    if (!observer || (tickN.current % 3 !== 0 && events.length > 0)) return;
    const list: UpcomingEvent[] = [];
    const t = Date.now();
    for (const p of passes) {
      if (p.setT < t) continue;
      if (p.visibility !== 'visible' && p.visibility !== 'daylight') continue;
      const start = p.visFrom ?? p.riseT;
      list.push({
        key: p.id, kind: 'sat', id: `sat-${p.norad}`, name: p.name,
        startT: Math.max(start, t), startAz: p.riseAz, startEl: 10,
        peakT: p.peakT, peakAz: p.peakAz, peakEl: p.peakEl,
        endT: p.visTo ?? p.setT, endAz: p.setAz,
        visibleNow: start <= t && (p.visTo ?? p.setT) >= t && p.visibility === 'visible',
        passId: p.id, visibility: p.visibility,
      });
    }
    if (settings.planesOn) {
      for (const raw of feed.planes) {
        const l = planeAt(raw, feed.at, t, observer);
        if (!l || l.onGround || l.groundKm > 160) continue;
        const ev = planeEvent(raw, feed.at, t, observer, 900);
        if (!ev) continue;
        list.push({
          key: `air-${raw.hex}`, kind: 'air', id: `air-${raw.hex}`, name: l.call,
          startT: ev.appearT, startAz: ev.appearAz, startEl: ev.appearEl,
          peakT: ev.closestT, peakAz: ev.closestAz, peakEl: ev.closestEl,
          endT: ev.vanishT, endAz: ev.vanishAz, visibleNow: ev.visibleNow,
        });
      }
    }
    list.sort((a, b) => a.startT - b.startT);
    setEvents(list);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, passes, feed, observer, settings.planesOn]);

  const value: TrackerState = {
    now, observer, locStatus, sun: live.sun, darkness,
    satStatus, satError, epochAgeH, objects: live.objects, passes, passProgress,
    planeStatus, planeError, planeFetchedAt: feed.at, planeCount: feed.planes.length,
    events, satDefs, rawPlanes, trails: trailsRef.current,
    refresh: useCallback(() => setReload((n) => n + 1), []),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
