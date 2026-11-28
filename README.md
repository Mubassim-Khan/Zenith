# Zenith

*Everything above you.* A planetarium, a flight and satellite tracker, and an almanac in one app (Expo / React Native). It tells you what is overhead, **when you can actually see it from where you are**, and guides you to it with the camera.

```bash
npm install
npx expo start        # scan the QR code with Expo Go (iOS / Android)
```

### Build an APK to install on your phone

The repo builds its own APK on GitHub Actions ([`.github/workflows/android-apk.yml`](.github/workflows/android-apk.yml)). No Expo account, no build queue.

1. Push to `main` (or open **Actions → Android APK → Run workflow**).
2. When it finishes, download the **zenith-apk** artifact from the run page, unzip it and install the `.apk`.

By default it builds **64-bit ARM only**, which covers practically every current phone and keeps the APK around a quarter of a universal build. Run the workflow manually to add `armeabi-v7a` (old 32-bit phones) or `x86_64` (emulators). Release APKs are signed with the debug key, which is fine for sideloading but not for the Play Store. No API keys are needed anywhere in the app.

### In-app updates

Every GitHub Actions build is also published as a **GitHub Release** (`build-<n>`) with the APK attached. Installed copies of the app check the latest release on launch (at most every 6 hours) and when you return to the app. When a newer build exists they show **Update available** with *Download & install*, *Remind me later* (24 hours) and *Skip this version*. Downloading shows progress, then Android's installer opens and installs the new APK over the old one. **Settings → Data → Check for updates** forces a check and ignores skip/remind.

Things to know:

- **The repository must be public**, because the app reads releases anonymously (`extra.updateRepo` in `app.config.js`).
- **Install the first updater-enabled build by hand once.** Builds from before this feature can't update themselves. After that, updates install in place and keep your data.
- Android asks once to **allow installs from Zenith** ("Install unknown apps"). Allow it, come back and tap *Install* again.
- Updates install over the old app only because every build is signed with the same key and has a higher `versionCode` (the workflow run number, set in `app.config.js`). Keep both true.
- The updater is Android-only and stays quiet in Expo Go and development builds (build number 0).

## Screens

| Tab | What it does |
| --- | --- |
| **Tonight** | A one-line summary of the night, sunset / true darkness / Moon / dark-sky score, a countdown to the next visible pass, "Best tonight" (planets with their time windows, the Moon, bright satellite passes, meteor showers, conjunctions), what's overhead now, and the next calendar events. |
| **Sky** | A Stellarium-style planetarium (Skia): about 5,000 Hipparcos stars in true colour, constellation lines and names, the Milky Way, Messier objects, the Sun, Moon (with phase) and planets, and live satellites and aircraft. Drag to look, pinch to zoom, tap anything to identify it, scrub time ±, or use phone-pointing mode. |
| **Look** (centre button) | Camera AR. The same sky (stars, constellations, planets) projected onto the camera image, a compass tape, a reticle on your target, an arrow for its direction of travel, "turn right 42°, tilt up 18°" pointers, and "appears here" with a countdown for things that haven't risen yet. Works for satellites, aircraft, planets and stars. |
| **Map** | Flightradar-style live map, **free and key-less**: MapLibre GL with OpenFreeMap vector tiles (Dark and Light styles) and EOX Sentinel‑2 cloudless satellite imagery. Aircraft rotate with their heading; the selected aircraft shows its flown trail coloured by altitude and its projected path. Satellites show their ground track. |
| **Almanac** | **Planets**: next good view for each, or when it returns if it's too close to the Sun. **Stars**: tonight's visibility and the best month for each bright star and constellation. **Satellites**: 24 h of passes. **Events**: Moon phases, conjunctions, oppositions, elongations, eclipses (with visibility from your location), solstices and equinoxes, and meteor showers (rated for moonlight). |

Detail pages: aircraft (operator, type, registration, squawk, vertical rate, best-effort route), satellites (orbit, lighting, next pass), planets, stars and constellations (each with a Stellarium-style **altitude-through-the-night chart**), passes and events (with reminders).

## Design

Warm graphite (night) and paper (day) neutrals with one clay accent. Type is Instrument Serif for display, Geist for UI and Geist Mono for data. Hairline lists instead of glowing cards. There is a **red night-vision mode** that keeps your eyes dark-adapted. The logo is a pass rising over the horizon: solid where it has been, a clay point where it is now, and dashes where it is going. The launch animation traces that pass up from the native splash's horizon line.

## How "visible" is decided

- **Satellites**: SGP4 from CelesTrak elements on the device. Visible = above your minimum elevation, in sunlight (Earth-shadow test), and the Sun more than 6° below your horizon.
- **Planets / Moon**: astronomy-engine (~1′ accuracy). A window is when the body is at least 8° up with the Sun below a body-specific limit (−3° for Venus up to −18° for Neptune).
- **Stars / constellations**: Hipparcos positions precessed to today. "Best month" is when the object crosses your meridian at local midnight.
- **Aircraft**: live ADS-B (adsb.fi, with adsb.lol as backup), dead-reckoned between 10 s polls. "Clearly visible" = above 8° and within about 45 km.

## Checks

```bash
npx tsx __tests__/verify.ts   # satellites vs skyfield, AR projection, aircraft dead-reckoning
npx tsx __tests__/astro.ts    # star transform vs astronomy-engine, Sun in two libraries, timings
npx tsc --noEmit
```

Data is rebuilt with `node scripts/build-data.mjs` (stars, constellations, Milky Way, Messier, coastlines and borders) and the icons with `node scripts/build-brand.mjs`.

## Limits

- **Not yet run on a physical phone.** Everything was checked in a browser at phone size (drag-to-look instead of sensors). Compass behaviour with the phone held upright, the motion sign convention, the native map and camera need a device check. If markers look rotated, use the compass buttons, or **Align with the Sun** during the day.
- The free ADS-B feeds send no CORS headers, so aircraft only appear on iOS/Android (or on web through your own relay via `EXPO_PUBLIC_ADSB_PROXY`). Routes come from a community database and may be missing or wrong.
- The Skia planetarium on web loads CanvasKit from `public/canvaskit.wasm` (~7 MB) on first use.
- The map runs in a WebView (phones) or an iframe (web) and loads MapLibre from unpkg, so it needs a connection. OpenFreeMap is free without limits; EOX imagery is free for **non-commercial** use (CC BY-NC-SA 4.0). Both require the small credit shown behind the map's (i) button.

## Python tools (`python/`)

The original desktop tools live in [`python/`](python/README.md): a terminal tracker with automatic satellite hand-over, and a local web dashboard (map, sky plot, live aircraft, time warp).

```bash
pip install -r python/requirements.txt
python python/tracker_gui.py --lat 31.52 --lon 74.35
```
