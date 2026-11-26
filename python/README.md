# Satellite Tracker (Python tools)

Desktop companions to the Zenith app (see the [main README](../README.md)). Run these commands from this folder (`cd python`).

Computes live position, altitude, speed and look angles for satellites from public TLE data
(CelesTrak) and auto-switches ("hands over") to the next best satellite when the current one leaves your sky.
This is calculation, not a radio link; a real connection needs an SDR + antenna.

```
pip install -r requirements.txt
```

## Dashboard (recommended)

```
python tracker_gui.py --lat 31.52 --lon 74.35 --group stations
```

Opens http://127.0.0.1:8765 with a world map (ground track + coverage footprint), a sky plot, live details,
a handover log and simulation controls (pause, 1x-1000x time warp, group, min elevation, location,
handover strategy: longest remaining pass or highest in sky). Click the map to move your location, or click a satellite to lock on it.

**Data sources:** satellite positions are *calculated* (SGP4) from CelesTrak orbital elements (auto-refreshed when >12 h old; accurate to ~1 km when fresh). Aircraft are *live* ADS-B reports from adsb.lol (free, no key, within 250 nm of you), dead-reckoned between 6 s polls. The map uses Esri's free Dark / Satellite / Light basemaps. Aircraft are always real-time; time-warp only affects satellites.

## Terminal version

```
python satellite_tracker.py --lat 31.52 --lon 74.35 --group stations [--warp 300]
```

Groups: stations, weather, noaa, gps-ops, galileo, visual, amateur, science, starlink.

