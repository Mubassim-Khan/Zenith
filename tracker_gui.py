"""
Satellite tracker dashboard (local web GUI).

Computes satellite positions from public TLE data (CelesTrak) with SGP4,
vectorised over every satellite, and serves a live dashboard with a world
map, a sky plot, satellite details, handover log and simulation controls.

Usage:
    python tracker_gui.py                 # opens http://127.0.0.1:8765
    python tracker_gui.py --lat 31.52 --lon 74.35 --group stations
"""
import argparse
import json
import math
import os
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np
from sgp4.api import SatrecArray
from skyfield.api import load

HERE = os.path.dirname(os.path.abspath(__file__))
GROUP_URL = "https://celestrak.org/NORAD/elements/gp.php?GROUP={group}&FORMAT=tle"
GROUPS = ["stations", "weather", "noaa", "gps-ops", "galileo", "visual",
          "amateur", "science", "starlink"]

A = 6378.137
F = 1 / 298.257223563
E2 = F * (2 - F)

ts = load.timescale()
lock = threading.Lock()

# ------------------------------------------------------------- live aircraft
ADSB_URL = "https://api.adsb.lol/v2/point/{lat}/{lon}/{nm}"
PLANE_RADIUS_NM = 250
KT_TO_KMS = 1.852 / 3600.0
planes_lock = threading.Lock()
planes = {"list": [], "fetched": 0.0, "error": None, "enabled": True}


def plane_worker(get_obs):
    """Poll a free public ADS-B aggregator around the observer every few seconds."""
    while True:
        if planes["enabled"]:
            lat, lon = get_obs()
            try:
                req = urllib.request.Request(ADSB_URL.format(lat=f"{lat:.3f}", lon=f"{lon:.3f}", nm=PLANE_RADIUS_NM),
                                             headers={"User-Agent": "satellite-tracker-demo"})
                with urllib.request.urlopen(req, timeout=10) as r:
                    data = json.load(r)
                with planes_lock:
                    planes["list"] = data.get("ac", [])
                    planes["fetched"] = time.time()
                    planes["error"] = None
            except Exception as exc:
                with planes_lock:
                    planes["error"] = str(exc)[:120]
        time.sleep(6)


def plane_states(obs_tuple):
    """Dead-reckon each aircraft to 'now' and compute look angles from the observer."""
    with planes_lock:
        raw, fetched, err = list(planes["list"]), planes["fetched"], planes["error"]
    dt = max(0.0, time.time() - fetched) if fetched else 0.0
    out = []
    for p in raw:
        if p.get("lat") is None or p.get("lon") is None:
            continue
        alt_ft = p.get("alt_geom", p.get("alt_baro"))
        on_ground = p.get("alt_baro") == "ground"
        alt_ft = 0 if on_ground or not isinstance(alt_ft, (int, float)) else alt_ft
        gs, trk = p.get("gs") or 0, p.get("track")
        lat, lon = p["lat"], p["lon"]
        age = dt + (p.get("seen_pos") or 0)
        if trk is not None and gs and not on_ground:
            d = gs * KT_TO_KMS * age / 6371.0
            la, lo, th = math.radians(lat), math.radians(lon), math.radians(trk)
            la2 = math.asin(math.sin(la) * math.cos(d) + math.cos(la) * math.sin(d) * math.cos(th))
            lo2 = lo + math.atan2(math.sin(th) * math.sin(d) * math.cos(la), math.cos(d) - math.sin(la) * math.sin(la2))
            lat, lon = math.degrees(la2), (math.degrees(lo2) + 540) % 360 - 180
        n = A / math.sqrt(1 - E2 * math.sin(math.radians(lat)) ** 2)
        h = alt_ft * 0.0003048
        phi, lam = math.radians(lat), math.radians(lon)
        ecef = np.array([(n + h) * math.cos(phi) * math.cos(lam), (n + h) * math.cos(phi) * math.sin(lam),
                         (n * (1 - E2) + h) * math.sin(phi)])
        az, el, rng = look_angles(ecef, obs_tuple)
        out.append({"id": p.get("hex"), "call": (p.get("flight") or "").strip() or p.get("r") or p.get("hex"),
                    "reg": p.get("r"), "type": p.get("t"), "alt": round(alt_ft), "gs": round(gs),
                    "trk": trk, "vr": p.get("baro_rate") or 0, "lat": round(lat, 4), "lon": round(lon, 4),
                    "az": round(float(az), 1), "el": round(float(el), 1), "rng": round(float(rng), 1),
                    "gnd": on_ground})
    return out, fetched, err


# ---------------------------------------------------------------- geometry
def observer_basis(lat, lon, elev_m):
    phi, lam = math.radians(lat), math.radians(lon)
    n = A / math.sqrt(1 - E2 * math.sin(phi) ** 2)
    h = elev_m / 1000.0
    pos = np.array([(n + h) * math.cos(phi) * math.cos(lam),
                    (n + h) * math.cos(phi) * math.sin(lam),
                    (n * (1 - E2) + h) * math.sin(phi)])
    up = np.array([math.cos(phi) * math.cos(lam), math.cos(phi) * math.sin(lam), math.sin(phi)])
    east = np.array([-math.sin(lam), math.cos(lam), 0.0])
    north = np.array([-math.sin(phi) * math.cos(lam), -math.sin(phi) * math.sin(lam), math.cos(phi)])
    return pos, up, east, north


def teme_to_ecef(r, gmst_rad):
    """r: (..., T, 3) with gmst_rad shape (T,)."""
    c, s = np.cos(gmst_rad), np.sin(gmst_rad)
    x, y, z = r[..., 0], r[..., 1], r[..., 2]
    return np.stack([x * c + y * s, -x * s + y * c, z], axis=-1)


def look_angles(ecef, obs):
    pos, up, east, north = obs
    rel = ecef - pos
    rng = np.linalg.norm(rel, axis=-1)
    el = np.degrees(np.arcsin(np.clip((rel @ up) / rng, -1, 1)))
    az = np.degrees(np.arctan2(rel @ east, rel @ north)) % 360
    return az, el, rng


def geodetic(ecef):
    x, y, z = ecef[..., 0], ecef[..., 1], ecef[..., 2]
    lon = np.degrees(np.arctan2(y, x))
    p = np.hypot(x, y)
    lat = np.arctan2(z, p * (1 - E2))
    h = np.zeros_like(lat)
    for _ in range(5):
        n = A / np.sqrt(1 - E2 * np.sin(lat) ** 2)
        h = p / np.cos(lat) - n
        lat = np.arctan2(z, p * (1 - E2 * n / (n + h)))
    return np.degrees(lat), lon, h


# ------------------------------------------------------------------- state
class Tracker:
    def __init__(self, lat, lon, elev, group, min_elev):
        self.lat, self.lon, self.elev = lat, lon, elev
        self.min_elev = min_elev
        self.strategy = "longest"
        self.group = None
        self.names, self.ids, self.arr = [], [], None
        self.error = None
        # simulation clock
        self.base = time.time()
        self.anchor = time.time()
        self.warp = 1.0
        # tracking
        self.current = None
        self.track = []
        self.sky = []
        self.sets_at = None
        self.log = []
        self.load_group(group)

    # clock
    def now(self):
        return self.base + (time.time() - self.anchor) * self.warp

    def set_warp(self, w):
        self.base, self.anchor, self.warp = self.now(), time.time(), w

    def reset_clock(self):
        self.base, self.anchor = time.time(), time.time()
        self.current = None

    # data
    def load_group(self, group):
        path = os.path.join(HERE, f"{group}.tle")
        # CelesTrak updates a few times a day; refresh anything older than 12 h
        stale = (not os.path.exists(path)) or (time.time() - os.path.getmtime(path) > 12 * 3600)
        try:
            sats = load.tle_file(GROUP_URL.format(group=group), filename=path, reload=stale)
        except Exception as exc:  # network / bad group
            self.error = f"Could not load group '{group}': {exc}"
            return
        self.error = None
        self.group = group
        self.names = [s.name for s in sats]
        self.ids = [int(s.model.satnum) for s in sats]
        self.file_age_h = (time.time() - os.path.getmtime(path)) / 3600 if os.path.exists(path) else None
        epochs = [s.epoch.tt for s in sats]
        self.epoch_age_h = float((ts.now().tt - np.median(epochs)) * 24)
        self.manual = False
        self.recs = [s.model for s in sats]
        self.arr = SatrecArray(self.recs)
        self.current = None
        self.track, self.sky, self.sets_at = [], [], None
        self.log = []

    def propagate(self, unix_times, idx=None):
        """Return ecef positions (S,T,3), TEME speed (S,T), valid mask (S,T), gmst (T)."""
        unix_times = np.atleast_1d(np.asarray(unix_times, dtype=float))
        t0 = ts.from_datetime(__import__("datetime").datetime.fromtimestamp(
            unix_times[0], __import__("datetime").timezone.utc))
        t = ts.tt_jd(t0.tt + (unix_times - unix_times[0]) / 86400.0)
        arr = self.arr if idx is None else SatrecArray([self.recs[i] for i in idx])
        e, r, v = arr.sgp4(np.atleast_1d(t.whole), np.atleast_1d(t.ut1_fraction))
        gmst = np.radians(np.atleast_1d(t.gmst) * 15.0)
        ecef = teme_to_ecef(r, gmst)
        speed = np.linalg.norm(v, axis=-1)
        return ecef, speed, (e == 0) & np.isfinite(ecef).all(-1), gmst

    # selection
    def pick(self, el_now, valid, now):
        """Choose a satellite among those above min_elev."""
        ok = np.where(valid & (el_now >= self.min_elev))[0]
        if len(ok) == 0:
            return None
        if self.strategy == "highest" or len(ok) == 1:
            return int(ok[np.argmax(el_now[ok])])
        cand = ok[np.argsort(-el_now[ok])[:60]]
        offs = now + np.arange(0, 30 * 60 + 1, 30)
        ecef, _, vmask, _ = self.propagate(offs, cand)
        az, el, _ = look_angles(ecef, self.obs())
        below = (el < self.min_elev) | ~vmask
        first_below = np.where(below.any(1), below.argmax(1), el.shape[1])
        best = int(np.argmax(first_below * 1000 + el[:, 0]))
        return int(cand[best])

    def obs(self):
        return observer_basis(self.lat, self.lon, self.elev)

    def plan_pass(self, i, now):
        """Ground track + sky path + set time for satellite i."""
        offs = now + np.arange(0, 95 * 60 + 1, 60)
        ecef, _, valid, _ = self.propagate(offs, [i])
        lat, lon, _ = geodetic(ecef[0])
        self.track = [[round(float(a), 3), round(float(b), 3)] for a, b in zip(lat, lon)]
        offs2 = now + np.arange(0, 40 * 60 + 1, 15)
        ecef2, _, valid2, _ = self.propagate(offs2, [i])
        az, el, _ = look_angles(ecef2[0], self.obs())
        sky, sets_at = [], None
        for k in range(len(offs2)):
            if el[k] < 0:
                break
            sky.append([round(float(az[k]), 1), round(float(el[k]), 1)])
            if sets_at is None and el[k] < self.min_elev:
                sets_at = float(offs2[k])
        self.sky = sky
        self.sets_at = sets_at

    # one tick
    def state(self):
        now = self.now()
        out = {"sim_time": now, "warp": self.warp, "group": self.group, "groups": GROUPS,
               "n": len(self.names), "observer": {"lat": self.lat, "lon": self.lon, "elev": self.elev},
               "min_elev": self.min_elev, "strategy": self.strategy, "error": self.error}
        if self.arr is None:
            return out
        ecef, speed, valid, _ = self.propagate([now])
        ecef, speed, valid = ecef[:, 0], speed[:, 0], valid[:, 0]
        az, el, rng = look_angles(ecef, self.obs())
        lat, lon, alt = geodetic(ecef)

        floor = 0.0 if self.manual else self.min_elev
        if self.current is not None and (not valid[self.current] or el[self.current] < floor):
            old = self.names[self.current]
            self.current = None
            self.manual = False
            self.pending_from = old
        if self.current is None:
            i = self.pick(el, valid, now)
            if i is not None:
                self.current = i
                self.plan_pass(i, now)
                frm = getattr(self, "pending_from", None)
                self.pending_from = None
                self.log.append({"t": now, "from": frm, "to": self.names[i], "el": round(float(el[i]), 1)})
                self.log = self.log[-30:]
            else:
                self.track, self.sky, self.sets_at = [], [], None

        i = self.current
        if i is not None:
            out["current"] = {
                "name": self.names[i], "norad": self.ids[i],
                "lat": float(lat[i]), "lon": float(lon[i]), "alt": float(alt[i]),
                "speed": float(speed[i]), "az": float(az[i]), "el": float(el[i]),
                "range": float(rng[i]),
                "sets_in": None if self.sets_at is None else max(0.0, self.sets_at - now),
            }
        else:
            out["current"] = None
        vis = np.where(valid & (el > 0))[0]
        vis = vis[np.argsort(-el[vis])][:400]
        out["sky_sats"] = [[self.names[k], round(float(az[k]), 1), round(float(el[k]), 1), int(k == i), self.ids[k]] for k in vis]
        out["in_range"] = int((valid & (el >= self.min_elev)).sum())
        mapset = np.where(valid)[0] if len(self.names) <= 300 else vis
        out["map_sats"] = [[round(float(lat[k]), 2), round(float(lon[k]), 2), self.names[k], self.ids[k],
                            int(el[k] >= self.min_elev)] for k in mapset]
        out["manual"] = self.manual
        out["data"] = {"file_age_h": self.file_age_h, "epoch_age_h": self.epoch_age_h}
        plist, fetched, perr = plane_states(self.obs())
        out["planes"] = {"enabled": planes["enabled"], "error": perr, "age_s": (time.time() - fetched) if fetched else None,
                         "radius_nm": PLANE_RADIUS_NM, "list": plist}
        out["track"] = self.track
        out["sky_path"] = self.sky
        out["log"] = self.log[-12:][::-1]
        return out


T = None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, ctype="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/", "/index.html"):
            with open(os.path.join(HERE, "dashboard.html"), "rb") as f:
                return self._send(f.read(), "text/html; charset=utf-8")
        if u.path == "/api/state":
            with lock:
                return self._send(T.state())
        if u.path == "/api/config":
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            with lock:
                if "lat" in q and "lon" in q:
                    T.lat, T.lon = float(q["lat"]), float(q["lon"])
                    T.current = None
                if "min_elev" in q:
                    T.min_elev = float(q["min_elev"])
                if "strategy" in q and q["strategy"] in ("longest", "highest"):
                    T.strategy = q["strategy"]
                    T.current = None
                if "warp" in q:
                    T.set_warp(float(q["warp"]))
                if q.get("reset"):
                    T.reset_clock()
                if "planes" in q:
                    planes["enabled"] = q["planes"] == "1"
                if q.get("auto"):
                    T.manual, T.current = False, None
                if "lock" in q and int(q["lock"]) in T.ids:
                    k = T.ids.index(int(q["lock"]))
                    now = T.now()
                    ecef, _, v, _ = T.propagate([now], [k])
                    if v[0, 0] and look_angles(ecef[0, 0], T.obs())[1] > 0:
                        T.current, T.manual = k, True
                        T.plan_pass(k, now)
                        T.log.append({"t": now, "from": None, "to": T.names[k] + " (manual)", "el": 0})
                if "group" in q and q["group"] != T.group:
                    T.load_group(q["group"])
                return self._send(T.state())
        self.send_response(404)
        self.end_headers()


def main():
    global T
    p = argparse.ArgumentParser(description="Satellite tracker dashboard")
    p.add_argument("--lat", type=float, default=31.52)
    p.add_argument("--lon", type=float, default=74.35)
    p.add_argument("--elev", type=float, default=0.0)
    p.add_argument("--group", default="stations")
    p.add_argument("--min-elev", type=float, default=10.0)
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--no-browser", action="store_true")
    a = p.parse_args()
    print(f"Loading '{a.group}' ...")
    T = Tracker(a.lat, a.lon, a.elev, a.group, a.min_elev)
    print(f"Loaded {len(T.names)} satellites. Dashboard: http://127.0.0.1:{a.port}")
    threading.Thread(target=plane_worker, args=(lambda: (T.lat, T.lon),), daemon=True).start()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), Handler)
    if not a.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(f"http://127.0.0.1:{a.port}")).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("Stopped.")


if __name__ == "__main__":
    main()
