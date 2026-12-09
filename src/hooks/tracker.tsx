import * as Location from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchPlanes, planeAt, planeEvent, type RawPlane } from '@/lib/adsb';
import { KT_TO_KMH, Observer } from '@/lib/geo';
import {
  makeCtx, MIN_SUN_DEPRESSION, Pass, periodMinutes, predictPasses, satLook, type SatDef,
} from '@/lib/orbit';
import { classify, typeMeta } from '@/lib/satinfo';
import { GroupId, loadGroup } from '@/lib/tle';
import { useSettings } from '@/store/settings';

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
  /** sky position 5 s from now (aircraft only): lets the sky draw the icon pointing the way it is moving */
  next?: { az: number; el: number };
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
  /** what it is: the satellite's category ("Space station") or the aircraft type */
  detail?: string;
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
  /** progress of the latest satellite download (groups done / total), and what came back */
  satSync: SatSync;
  objects: Obj[];
  passes: Pass[];
  passProgress: number;
  planeStatus: 'off' | 'loading' | 'ok' | 'error';
  planeError: string | null;
  planeFetchedAt: number;
  planeSource: string;
  planeCount: number;
  /** true once the first screen has its data: location, orbital elements, first aircraft reply, pass predictions */
  bootReady: boolean;
  events: UpcomingEvent[];
  satDefs: Map<number, SatDef>;
  rawPlanes: Map<string, RawPlane>;
  /** recent positions per aircraft hex (oldest first), for Flightradar-style trails */
  trails: Map<string, { lat: number; lon: number; altFt: number; t: number }[]>;
  refresh: () => void;
};

export type SatSync = {
  busy: boolean; done: number; total: number;
  /** when the data on screen was downloaded, and whether it came from CelesTrak or the copy on the phone */
  updatedAt: number; source: 'network' | 'cache' | null; count: number;
  /** a refresh that fell back to the saved copy (offline, CelesTrak down) */
  note: string | null;
};

const Ctx = createContext<TrackerState | null>(null);
export const useTracker = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('TrackerProvider missing');
  return c;
};

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
/** pass prediction runs in slices this long between yields to the UI... */
const SLICE_MS = 12;
/** ...and reports its progress no more often than this */
const PROGRESS_MS = 300;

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
  const [feed, setFeed] = useState<{ planes: RawPlane[]; at: number; src: string }>({ planes: [], at: 0, src: '' });
  const [planeStatus, setPlaneStatus] = useState<TrackerState['planeStatus']>('loading');
  const [planeError, setPlaneError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [satSync, setSatSync] = useState<SatSync>({ busy: false, done: 0, total: 0, updatedAt: 0, source: null, count: 0, note: null });
  const [trails] = useState(() => new Map<string, { lat: number; lon: number; altFt: number; t: number }[]>());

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
    // no ticking (and so no re-rendering of every screen) while the app is in the background
    const id = setInterval(() => { if (AppState.currentState !== 'background') setNow(Date.now()); }, 1000);
    return () => clearInterval(id);
  }, []);

  // ---- orbital elements
  // Debounced: tapping three group chips in a row is one reload, not three. Already-loaded data stays on screen meanwhile.
  const groupsKey = [...settings.groups].sort().join(',');
  const hasSats = useRef(false);
  useEffect(() => { hasSats.current = sats.length > 0; }, [sats]);
  useEffect(() => {
    let dead = false;
    if (!hasSats.current) setSatStatus('loading');
    const timer = setTimeout(async () => {
      const groups = settings.groups as GroupId[];
      const force = reload > 0;
      let done = 0;
      setSatSync((p) => ({ ...p, busy: true, done: 0, total: groups.length, note: null }));
      try {
        const results = await Promise.all(groups.map((g) => loadGroup(g, force).then((r) => {
          done++;
          if (!dead) setSatSync((p) => ({ ...p, done }));
          return r;
        })));
        if (dead) return;
        const byId = new Map<number, SatDef>();
        results.forEach((r) => r.sats.forEach((s) => byId.set(s.norad, s)));
        setSats([...byId.values()]);
        setEpochAgeH(Math.max(...results.map((r) => r.epochAgeH), 0));
        setSatStatus('ok'); setSatError(null);
        const fromCache = results.some((r) => r.source === 'cache');
        setSatSync({
          busy: false, done, total: groups.length, count: byId.size,
          updatedAt: Math.min(...results.map((r) => r.fetchedAt)), source: fromCache ? 'cache' : 'network',
          note: force && fromCache ? 'Could not reach CelesTrak, showing the copy saved on this phone' : null,
        });
      } catch (e: any) {
        if (dead) return;
        setSatStatus('error'); setSatError(e?.message ?? 'Could not load satellite data');
        setSatSync((p) => ({ ...p, busy: false, note: e?.message ?? 'Could not load satellite data' }));
      }
    }, hasSats.current ? 350 : 0);
    return () => { dead = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupsKey, reload]);

  const satDefs = useMemo(() => new Map(sats.map((s) => [s.norad, s])), [sats]);
  // each satellite's family (station, comms, weather…), worked out once per catalogue, shown wherever it is listed
  const satTypes = useMemo(() => new Map(sats.map((s) => [s.norad, typeMeta(classify(s.name, s.group)).one])), [sats]);

  // ---- passes (background, chunked)
  const obsKey = observer ? `${observer.lat.toFixed(1)},${observer.lon.toFixed(1)}` : '';
  // Per-satellite pass cache: adding a group only predicts the new satellites; removing one just filters. Recomputed in full
  // when the place, the elevation cut-off or the hour changes (predictions look 24 h ahead).
  const passCache = useRef<{ key: string; from: number; by: Map<string, Pass[]> }>({ key: '', from: 0, by: new Map() });
  useEffect(() => {
    if (!observer || !sats.length) return;
    let dead = false;
    (async () => {
      const key = `${obsKey}|${settings.minElev}`;
      const C = passCache.current;
      if (C.key !== key || Date.now() - C.from > 3600e3) { C.key = key; C.from = Date.now(); C.by = new Map(); }
      const leo = sats.filter((s) => periodMinutes(s.rec) < 225);
      const todo = leo.filter((s) => !C.by.has(`${s.norad}`));
      const collect = () => {
        const out: Pass[] = [];
        for (const s of leo) out.push(...(C.by.get(`${s.norad}`) ?? []));
        return out.sort((a, b) => a.riseT - b.riseT);
      };
      if (!todo.length) { setPasses(collect()); setPassProgress(1); return; }
      // Time-sliced: work for SLICE_MS, then hand the thread back so taps, tab switches and animations stay responsive.
      // Progress goes out at most every PROGRESS_MS, because every update re-renders everything that reads the tracker.
      let sliceAt = Date.now(), shownAt = 0;
      for (let i = 0; i < todo.length; i++) {
        try { C.by.set(`${todo[i].norad}`, predictPasses(todo[i], observer, C.from, 24, settings.minElev)); } catch { C.by.set(`${todo[i].norad}`, []); }
        const now = Date.now();
        if (now - sliceAt >= SLICE_MS) {
          if (dead) return;
          if (now - shownAt >= PROGRESS_MS) { setPassProgress((i + 1) / todo.length); shownAt = now; }
          await tick();
          sliceAt = Date.now();
        }
      }
      if (dead) return;
      setPasses(collect());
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
      // only skip while truly backgrounded: `currentState` can be null/'unknown' right after launch on Android
      if (!o || dead || AppState.currentState === 'background') return;
      try {
        const f = await fetchPlanes(o, settings.planeRadiusNm);
        if (dead) return;
        // remember each aircraft's track so maps can draw where it has been
        const tr = trails;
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
        setFeed({ planes: f.planes, at: f.fetchedAt, src: f.source });
        setPlaneStatus('ok'); setPlaneError(null);
      } catch (e: any) {
        if (!dead) { setPlaneStatus('error'); setPlaneError(e?.message ?? 'Aircraft feed unavailable'); }
      }
    };
    pull();
    const id = setInterval(pull, 10000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') pull(); });
    return () => { dead = true; clearInterval(id); sub.remove(); };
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
        kind: 'sat', id: `sat-${s.norad}`, name: s.name, sub: `${satTypes.get(s.norad) ?? 'Satellite'} · NORAD ${s.norad}`, type: satTypes.get(s.norad),
        az: l.az, el: l.el, rangeKm: l.range, altKm: l.altKm, speedKmh: l.speedKms * 3600,
        lat: l.lat, lon: l.lon, sunlit: l.sunlit,
      });
    }
    if (settings.planesOn) {
      for (const p of feed.planes) {
        const l = planeAt(p, feed.at, now, observer);
        if (!l || l.onGround) continue;
        const n = planeAt(p, feed.at, now + 5000, observer);
        objects.push({
          kind: 'air', id: `air-${l.id}`, name: l.call, sub: [l.type, l.reg].filter(Boolean).join(' · ') || 'Aircraft',
          az: l.az, el: l.el, rangeKm: l.rangeKm, altKm: (l.altFt * 0.0003048), speedKmh: l.gsKt * KT_TO_KMH,
          lat: l.lat, lon: l.lon, track: l.track, vrFpm: l.vrFpm, type: l.type, reg: l.reg, next: n ? { az: n.az, el: n.el } : undefined,
        });
      }
    }
    return { objects, sun: { el: ctx.sunEl, az: ctx.sunAz } };
  }, [now, observer, sats, satTypes, feed, settings.planesOn]);

  const darkness: TrackerState['darkness'] = live.sun.el <= MIN_SUN_DEPRESSION ? 'night' : live.sun.el < 0 ? 'twilight' : 'day';

  // ---- plane windows: computed once per feed refresh (times are absolute, so they stay valid between refreshes)
  const planeEvents = useMemo(() => {
    if (!observer || !settings.planesOn) return [] as UpcomingEvent[];
    const t = feed.at || Date.now();
    const out: UpcomingEvent[] = [];
    for (const raw of feed.planes) {
      const l = planeAt(raw, feed.at, t, observer);
      if (!l || l.onGround || l.groundKm > 160) continue;
      const ev = planeEvent(raw, feed.at, t, observer, 900);
      if (!ev) continue;
      out.push({
        key: `air-${raw.hex}`, kind: 'air', id: `air-${raw.hex}`, name: l.call, detail: [l.type, l.reg].filter(Boolean).join(' · ') || undefined,
        startT: ev.appearT, startAz: ev.appearAz, startEl: ev.appearEl,
        peakT: ev.closestT, peakAz: ev.closestAz, peakEl: ev.closestEl,
        endT: ev.vanishT, endAz: ev.vanishAz, visibleNow: ev.visibleNow,
      });
    }
    return out;
  }, [feed, observer, settings.planesOn]);

  // ---- merged upcoming events (re-merged every ~3 s)
  const mergeBucket = Math.floor(now / 3000);
  const events = useMemo(() => {
    if (!observer) return [] as UpcomingEvent[];
    const t = Math.max(Date.now(), mergeBucket * 3000);
    const list: UpcomingEvent[] = [];
    for (const p of passes) {
      if (p.setT < t) continue;
      if (p.visibility !== 'visible' && p.visibility !== 'daylight') continue;
      const start = p.visFrom ?? p.riseT;
      list.push({
        key: p.id, kind: 'sat', id: `sat-${p.norad}`, name: p.name, detail: satTypes.get(p.norad),
        startT: Math.max(start, t), startAz: p.riseAz, startEl: 10,
        peakT: p.peakT, peakAz: p.peakAz, peakEl: p.peakEl,
        endT: p.visTo ?? p.setT, endAz: p.setAz,
        visibleNow: start <= t && (p.visTo ?? p.setT) >= t && p.visibility === 'visible',
        passId: p.id, visibility: p.visibility,
      });
    }
    for (const e of planeEvents) {
      if (e.endT < t) continue;
      list.push({ ...e, startT: Math.max(e.startT, t), visibleNow: e.startT <= t && e.endT >= t });
    }
    list.sort((a, b) => a.startT - b.startT);
    return list;
  }, [mergeBucket, passes, planeEvents, observer, satTypes]);

  // Used by the launch animation. Each wait is skipped when it cannot apply (no location yet chosen, aircraft off, a feed that
  // failed), and before onboarding there is nothing to populate; the animation has its own hard 9 s limit on top of this.
  const bootReady = !settings.onboarded
    || (locStatus !== 'loading'
      && satStatus !== 'loading'
      && (!observer || !settings.planesOn || planeStatus !== 'loading')
      && (!observer || sats.length === 0 || passProgress >= 1));
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const value: TrackerState = useMemo(() => ({
    now, observer, locStatus, sun: live.sun, darkness,
    satStatus, satError, epochAgeH, satSync, objects: live.objects, passes, passProgress,
    planeStatus, planeError, planeFetchedAt: feed.at, planeSource: feed.src, planeCount: feed.planes.length, bootReady,
    events, satDefs, rawPlanes, trails, refresh,
  }), [now, observer, locStatus, live, darkness, satStatus, satError, epochAgeH, satSync, passes, passProgress,
    planeStatus, planeError, feed, events, satDefs, rawPlanes, trails, refresh, bootReady]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
