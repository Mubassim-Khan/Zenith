"""
Satellite tracker with automatic "handover".

Calculates (not connects to) satellite positions from public TLE data using
SGP4 via skyfield. Picks the highest satellite above your horizon, shows its
name, position, altitude, speed and look angles, and switches to the next
best one when the current one sets.

Usage:
    python satellite_tracker.py --lat 31.52 --lon 74.35 --group stations
"""
import argparse
import time

import numpy as np
from skyfield.api import load, wgs84

GROUP_URL = "https://celestrak.org/NORD/elements/gp.php?GROUP={group}&FORMAT=tle".replace("NORD", "NORAD")


def parse_args():
    p = argparse.ArgumentParser(description="Live satellite tracker with auto-switching.")
    p.add_argument("--lat", type=float, required=True, help="Your latitude (deg)")
    p.add_argument("--lon", type=float, required=True, help="Your longitude (deg)")
    p.add_argument("--elev", type=float, default=0.0, help="Your elevation in metres")
    p.add_argument("--group", default="stations",
                   help="CelesTrak group: stations, weather, starlink, gps-ops, active ...")
    p.add_argument("--min-elev", type=float, default=10.0, help="Minimum elevation (deg) to count as in range")
    p.add_argument("--interval", type=float, default=1.0, help="Seconds between updates")
    p.add_argument("--warp", type=float, default=1.0,
                   help="Time-warp factor (e.g. 120 = 2 simulated minutes per real second) to test switching")
    return p.parse_args()


def main():
    args = parse_args()
    ts = load.timescale()
    # skyfield caches the file locally and re-downloads when older than max_days
    sats = load.tle_file(GROUP_URL.format(group=args.group), filename=f"{args.group}.tle", reload=False)
    print(f"Loaded {len(sats)} satellites from group '{args.group}'")
    me = wgs84.latlon(args.lat, args.lon, elevation_m=args.elev)

    def elevation(sat, t):
        alt, _, _ = (sat - me).at(t).altaz()
        return alt.degrees

    current = None
    start = time.time()
    try:
        while True:
            now = ts.now()
            t = now if args.warp == 1.0 else ts.tt_jd(now.tt + (time.time() - start) * (args.warp - 1) / 86400.0)

            if current is not None and elevation(current, t) < args.min_elev:
                print(f"\n--- {current.name} out of range, switching ---")
                current = None

            if current is None:
                visible = [(elevation(s, t), s) for s in sats]
                visible = [(e, s) for e, s in visible if e >= args.min_elev]
                if not visible:
                    print("No satellite in range, waiting...", end="\r")
                    time.sleep(5)
                    continue
                current = max(visible, key=lambda x: x[0])[1]
                print(f"\n=== Locked on {current.name} ===")

            geo = current.at(t)
            sub = wgs84.subpoint_of(geo)
            speed = float(np.linalg.norm(geo.velocity.km_per_s))
            alt, az, dist = (current - me).at(t).altaz()

            print(f"{current.name:<22} lat {sub.latitude.degrees:7.2f}  lon {sub.longitude.degrees:8.2f}  "
                  f"alt {wgs84.height_of(geo).km:6.0f} km speed {speed:5.2f} km/s  "
                  f"az {az.degrees:5.1f}  el {alt.degrees:4.1f}  range {dist.km:6.0f} km", end="\r")
            time.sleep(args.interval)
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
