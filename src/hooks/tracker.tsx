import * as Location from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchPlanes, planeAt, planeEvent, type RawPlane } from '@/lib/adsb';
import { Observer } from '@/lib/geo';
import { Pass, periodMinutes, type SatDef } from '@/lib/orbit';
import { isFresh, loadPasses, savePasses, storeKey, topUp, type Store } from '@/lib/passStore';
import { classify, typeMeta } from '@/lib/satinfo';
import { GroupId, loadGroup } from '@/lib/tle';
import { useSettings } from '@/store/settings';
import { isBooting } from '@/lib/boot';
import { reportSpeed } from '@/lib/report';
import { useNow } from './clock';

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

/** Everything that changes now and then. What moves every second is in `useLive()`, the time itself in `useNow()`. */
type TrackerState = {
  observer: Observer | null;
  locStatus: 'loading' | 'ok' | 'denied' | 'manual';
  satStatus: 'loading' | 'ok' | 'error';
  satError: string | null;
  epochAgeH: number;
  /** progress of the latest satellite download (groups done / total), and what came back */
  satSync: SatSync;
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

/** what the live positions are computed from (see hooks/live) */
export type LiveIn = { observer: Observer | null; sats: SatDef[]; satTypes: Map<number, string>; feed: { planes: RawPlane[]; at: number }; planesOn: boolean };
export const LiveInputs = createContext<LiveIn>({ observer: null, sats: [], satTypes: new Map(), feed: { planes: [], at: 0 }, planesOn: false });

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
/** pass prediction runs in slices this long between yields to the UI: short, so taps and scrolling stay smooth... */
const SLICE_MS = 12;
/** ...but longer behind the launch animation, where every yield is a whole redraw nobody sees (it runs on the UI thread) */
const BOOT_SLICE_MS = 60;
/** progress goes out no more often than this */
const PROGRESS_MS = 600;

export function TrackerProvider({ children }: { children: React.ReactNode }) {
  const settings = useSettings();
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
  // Per satellite and saved on the phone (lib/passStore): adding a group only predicts the new satellites, removing one just
  // filters, and a launch starts from what the last one worked out. Topped up every hour, because predictions look 24 h ahead.
  const hour = useNow(3600e3);
  const store = useRef<Store | null>(null);
  useEffect(() => {
    if (!observer || !sats.length) return;
    let dead = false;
    (async () => {
      const key = storeKey(observer, settings.minElev);
      if (store.current?.key !== key) {
        const saved = await loadPasses(key);
        if (dead) return;
        store.current = saved;
      }
      const C = store.current!, at = Date.now();
      const leo = sats.filter((s) => periodMinutes(s.rec) < 225);
      const collect = () => leo.flatMap((s) => C.by.get(s.norad)?.p ?? []).filter((p) => p.setT > at).sort((a, b) => a.riseT - b.riseT);
      const todo = leo.filter((s) => !isFresh(C, s, at));
      if (!todo.length) { setPasses(collect()); setPassProgress(1); return; }
      // Time-sliced: work for SLICE_MS, then hand the thread back so taps, tab switches and animations stay responsive.
      // Progress goes out at most every PROGRESS_MS, because every update re-renders everything that reads the tracker.
      let sliceAt = Date.now(), shownAt = 0;
      for (let i = 0; i < todo.length; i++) {
        topUp(C, todo[i], observer, settings.minElev, at);
        const now = Date.now();
        if (now - sliceAt >= (isBooting() ? BOOT_SLICE_MS : SLICE_MS)) {
          if (dead) return;
          if (now - shownAt >= PROGRESS_MS) { setPassProgress((i + 1) / todo.length); shownAt = now; }
          await tick();
          sliceAt = Date.now();
        }
      }
      if (dead) return;
      setPasses(collect());
      setPassProgress(1);
      reportSpeed('passes', Date.now() - at);
      // satellites that are no longer loaded, and long finished ones, are not carried along for ever
      for (const [k, v] of C.by) if (v.to < at) C.by.delete(k);
      savePasses(C);
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sats, obsKey, settings.minElev, hour]);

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
  const inputs = useMemo<LiveIn>(() => ({ observer, sats, satTypes, feed, planesOn: settings.planesOn }), [observer, sats, satTypes, feed, settings.planesOn]);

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

  // ---- merged upcoming events. Looked at every ~3 s, but the list only changes (and re-renders anyone) when something starts,
  // ends or comes into view.
  const beat = useNow(3000);
  const shown = useRef<{ from: unknown[]; sig: string; list: UpcomingEvent[] }>({ from: [], sig: '', list: [] });
  const events = useMemo(() => {
    if (!observer) return [] as UpcomingEvent[];
    const t = Math.max(Date.now(), beat);
    const list: UpcomingEvent[] = [];
    for (const p of passes) {
      if (p.setT < t) continue;
      if (p.visibility !== 'visible' && p.visibility !== 'daylight') continue;
      const start = p.visFrom ?? p.riseT;
      list.push({
        key: p.id, kind: 'sat', id: `sat-${p.norad}`, name: p.name, detail: satTypes.get(p.norad),
        startT: start, startAz: p.riseAz, startEl: 10,
        peakT: p.peakT, peakAz: p.peakAz, peakEl: p.peakEl,
        endT: p.visTo ?? p.setT, endAz: p.setAz,
        visibleNow: start <= t && (p.visTo ?? p.setT) >= t && p.visibility === 'visible',
        passId: p.id, visibility: p.visibility,
      });
    }
    for (const e of planeEvents) if (e.endT >= t) list.push({ ...e, visibleNow: e.startT <= t });
    list.sort((a, b) => a.startT - b.startT);
    const from = [passes, planeEvents, satTypes], sig = list.map((e) => `${e.key}${e.visibleNow ? '!' : ''}`).join();
    const S = shown.current;
    if (S.sig === sig && from.every((x, i) => x === S.from[i])) return S.list;
    shown.current = { from, sig, list };
    return list;
  }, [beat, passes, planeEvents, observer, satTypes]);

  // Used by the launch animation. Each wait is skipped when it cannot apply (no location yet chosen, aircraft off, a feed that
  // failed), and before onboarding there is nothing to populate; the animation has its own hard 9 s limit on top of this.
  const bootReady = !settings.onboarded
    || (locStatus !== 'loading'
      && satStatus !== 'loading'
      && (!observer || !settings.planesOn || planeStatus !== 'loading')
      && (!observer || sats.length === 0 || passProgress >= 1));
  const refresh = useCallback(() => setReload((n) => n + 1), []);
  const value: TrackerState = useMemo(() => ({
    observer, locStatus,
    satStatus, satError, epochAgeH, satSync, passes, passProgress,
    planeStatus, planeError, planeFetchedAt: feed.at, planeSource: feed.src, planeCount: feed.planes.length, bootReady,
    events, satDefs, rawPlanes, trails, refresh,
  }), [observer, locStatus, satStatus, satError, epochAgeH, satSync, passes, passProgress,
    planeStatus, planeError, feed, events, satDefs, rawPlanes, trails, refresh, bootReady]);
  return <Ctx.Provider value={value}><LiveInputs.Provider value={inputs}>{children}</LiveInputs.Provider></Ctx.Provider>;
}
