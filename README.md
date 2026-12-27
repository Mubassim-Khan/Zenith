<div align="center">

<img src="assets/icon.png" width="96" alt="Zenith logo" />

# Zenith

**A view most people never see.**
The planet from orbit, and everything passing over your head: satellites, the space station, aircraft, planets and stars.
It tells you what is up there, **when you can actually see it from where you stand**, and points your camera at it.

[![Android APK](https://github.com/Mubassim-Khan/Zenith/actions/workflows/android-apk.yml/badge.svg)](https://github.com/Mubassim-Khan/Zenith/actions/workflows/android-apk.yml)
[![Latest release](https://img.shields.io/github/v/release/Mubassim-Khan/Zenith?label=download&color=D97757)](https://github.com/Mubassim-Khan/Zenith/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-EDE9E1.svg)](LICENSE.md)
![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-0E0D0B?logo=expo)
![No API keys](https://img.shields.io/badge/API%20keys-none-6CC08A)

<br />

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/tonight.jpg" width="220" alt="Tonight" /><br /><sub><b>Tonight</b> · the night in one sentence</sub></td>
    <td align="center"><img src="docs/screenshots/sky.jpg" width="220" alt="Sky" /><br /><sub><b>Sky</b> · a live planetarium</sub></td>
    <td align="center"><img src="docs/screenshots/earth-daily.jpg" width="220" alt="Earth, daily picture" /><br /><sub><b>Earth</b> · yesterday, from orbit</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/earth-detail.jpg" width="220" alt="Earth, close up" /><br /><sub>Zoom in: 50 cm photos, <b>with the date they were taken</b></sub></td>
    <td align="center"><img src="docs/screenshots/earth-storms.jpg" width="220" alt="Storms in infrared" /><br /><sub>Storms in infrared, 20 minutes old</sub></td>
    <td align="center"><img src="docs/screenshots/live-map.jpg" width="220" alt="Live map" /><br /><sub>Every satellite and aircraft, live</sub></td>
  </tr>
</table>

<a href="https://github.com/Mubassim-Khan/Zenith/releases/latest"><b>⬇ Download the Android APK</b></a>
&nbsp;·&nbsp; <a href="#run-it-yourself">Run it yourself</a>
&nbsp;·&nbsp; <a href="CONTRIBUTING.md">Contribute</a>

</div>

---

## Why "Zenith"?

The zenith is the point directly above your head. It is the one place in the sky nobody ever looks, and where a satellite or the space station passes highest and brightest. The app is about that change of perspective: Earth seen from above, and the things moving overhead that go unnoticed every day.

## What it does

<table>
<tr><td width="50%" valign="top">

### 🌙 Tonight
The sky outside your window as the forecast has it, then **one answer**: go out, wait until 11, or stay in because storms are forecast. Below it, the whole night on one line (stars, cloud, Moon, passes: slide to read any moment) and the three best things to look at. It knows your light pollution, and can find **somewhere darker** within 150 km. *Observing mode* turns the screen red, times your night vision and warns of storm risk. On Android there is a home-screen widget.

### ✨ Sky
A Stellarium-style planetarium drawn with Skia: ~5,000 Hipparcos stars in true colour, constellations, the Milky Way, Messier objects, the Sun, Moon and planets, plus live satellites and aircraft. Drag, pinch, tap anything, scrub time, or hold the phone up and it follows the gyroscope. The ground turns to grass by daylight.

### 📷 Look (the centre button)
Camera AR: the same sky laid over the camera image, with a compass tape, a reticle on your target and "turn right 42°, tilt up 18°" until you find it. If it has not risen yet, it shows where it will appear and when.

</td><td width="50%" valign="top">

### 🌍 Earth
Two views behind one switch:
- **Imagery**: the ground from orbit. *Daily* true colour from NOAA-20 and NOAA-21 (gaps between their passes are filled pixel by pixel) that sharpens as you zoom: yesterday at 250 m, this week at 30 m (Landsat + Sentinel-2), then street-level photos, *Live clouds* and *Storms (IR)* from GOES and Himawari every 10 minutes, *Night lights*, and *Detail* photos down to ~30 cm. Every picture says **when it was taken**, and you can step back through the days. Active tropical cyclones are marked; any place can be searched.
- **Live map**: every satellite worldwide on a 3D globe, flying at its true height (or on a flat map), or just those above you, filtered by type (stations, navigation, weather, Starlink…), and live aircraft with trails, routes and ETAs. **Street 3D** shows the buildings around you.
- **Rocket launches**: what goes up next, whether you might see it from where you are and which way to look, with an optional alert.
- **ISS across the Moon**: the second it happens, whether it does so from home, and otherwise the nearest place where it does.

### 📖 Almanac
Planets (next good view), stars and constellations (best month), 24 h of satellite passes, and events: Moon phases, conjunctions, oppositions, eclipses visible from you, solstices and meteor showers rated for moonlight.

### 🔔 Alerts
Watch any satellite and get a notification before each pass, or turn on automatic alerts for anything passing overhead or bright enough to see (passes under heavy cloud are skipped). Ask to be told when tonight should clear.

</td></tr>
</table>

Detail pages explain each object in plain words: what a satellite is for, who launched it and when, its orbit; a star's family, type and distance in light years; an aircraft's operator, type and route.

## How it works

Everything is computed **on the phone**. No backend or API key is needed; the app only downloads public data. An optional [caching server](server/README.md) can stand between the app and the busier feeds once many people use it.

```mermaid
flowchart LR
  subgraph Public data
    CT[CelesTrak<br/>orbits + SATCAT]
    ADSB[adsb.fi / adsb.lol<br/>live aircraft]
    GIBS[NASA GIBS<br/>VIIRS, GOES, Himawari]
    ESRI[Esri World Imagery<br/>+ capture dates]
    SIM[SIMBAD<br/>star facts]
    GD[GDACS<br/>cyclones]
  end
  subgraph Phone
    SGP4[SGP4 orbit<br/>propagation]
    AE[astronomy-engine<br/>Sun, Moon, planets]
    HIP[Hipparcos stars<br/>bundled]
    VIS{Visible from<br/>here, now?}
    UI[Tonight · Sky · Look<br/>Earth · Almanac]
  end
  CT --> SGP4 --> VIS
  AE --> VIS
  HIP --> VIS
  ADSB --> VIS
  VIS --> UI
  GIBS --> UI
  ESRI --> UI
  SIM --> UI
  GD --> UI
```

**When is something "visible"?**

| | Rule |
| --- | --- |
| **Satellites** | SGP4 from CelesTrak elements. Above your minimum elevation, in sunlight (Earth-shadow test), and the Sun more than 6° below your horizon. |
| **Planets / Moon** | astronomy-engine (~1′). At least 8° up with the Sun below a per-planet limit (−3° for Venus up to −18° for Neptune). |
| **Stars** | Hipparcos positions precessed to today. "Best month": crosses your meridian at local midnight. |
| **Aircraft** | Live ADS-B, dead-reckoned between 10 s polls. "Clearly visible": above 8° and within ~45 km. |

**Why are parts of the live imagery missing?** The live layers come from geostationary satellites, each watching one disk of the planet: GOES-East (the Americas), GOES-West (the Pacific) and Himawari-9 (East Asia, Australia). Europe's Meteosat imagery is not published by NASA GIBS, so Europe, Africa and West / South Asia fall back to the latest daily picture (or, for infrared, to the polar satellites' passes). The daily pictures themselves are stitched from passes of polar-orbiting satellites, which is why their edges show different times of day.

## Run it yourself

```bash
git clone https://github.com/Mubassim-Khan/Zenith.git
cd Zenith
npm install
npx expo start          # scan the QR code with a development build, or press w for the web version
```

> The camera, gyroscope and notifications need a real phone. On the web, aircraft need a CORS relay (`EXPO_PUBLIC_ADSB_PROXY`) because the free ADS-B feeds do not send CORS headers.

| Command | What it does |
| --- | --- |
| `npm test` | Satellites vs Skyfield, AR projection, aircraft dead-reckoning, star transforms, orientation filter, updater rules, detail parsers, weather verdicts, light index, aurora, text contrast; that the fast pass scan and planet windows match the exact ones; that the sky log survives upgrades and resets; the caching server; tonight’s pick, streaks, the passport and station crews; launches in view, and Moon crossings against an independent calculation |
| `npx tsc --noEmit` | Type check |
| `npx expo lint` | Lint |
| `npx tsx __tests__/bench.ts` | Time a day of pass predictions (needs `python/visual.tle`) |
| `node server/node.mjs` | Run the caching server locally; start the app with `EXPO_PUBLIC_API_URL=http://<your address>:8788` to use it |
| `node scripts/build-data.mjs` | Rebuild bundled stars, constellations, Milky Way, Messier, coastlines |
| `node scripts/build-brand.mjs` | Rebuild icons and splash |

## Releases and updates

Every push to `main` is type-checked, linted and tested; only if that passes does it build an APK on GitHub Actions ([`android-apk.yml`](.github/workflows/android-apk.yml)) and publishes it as a release (`v1.0.<run>`). No Expo account or build queue is needed. By default only 64-bit ARM is built (practically every phone from the last eight years); run the workflow manually for other ABIs.

Code and resources that nothing uses are left out (R8). That can break an app in ways only the real app shows, so try such changes first on a branch named `try/<anything>`: [`try-build.yml`](.github/workflows/try-build.yml) builds the same APK, walks through its screens on an emulator and publishes nothing.

The installed app **checks for a new release every time it opens** and when you come back to it. *Download & install* shows progress and then hands the APK to Android's installer; *Remind me later* waits 24 hours; *Skip this version* waits for the next one. **Settings → Data → Check for updates** always checks.

### Signing releases (stops the Play Protect scan prompts)

Unsigned-by-you APKs are signed with Android's public debug key, which Google Play Protect treats as suspicious on every install and update. Give the build your own key once:

```bash
# 1. create an upload key (keep this file and both passwords safe: losing them means users must reinstall)
keytool -genkeypair -v -keystore zenith-upload.jks -alias zenith -keyalg RSA -keysize 4096 -validity 10000

# 2. encode it for GitHub
base64 -w0 zenith-upload.jks > zenith-upload.jks.b64      # macOS: base64 -i zenith-upload.jks
```

Then add four repository secrets (**Settings → Secrets and variables → Actions**): `ANDROID_KEYSTORE_BASE64` (the contents of the `.b64` file), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`zenith`) and `ANDROID_KEY_PASSWORD`. The config plugin [`plugins/withReleaseSigning.js`](plugins/withReleaseSigning.js) picks them up; without them the build falls back to the debug key, so forks still build.

Switching from the debug key to your own key changes the app's identity, so **the first signed build must be installed after uninstalling** the old one. Every later update installs in place. A sideloaded app can still get a one-time Play Protect check; only Play Store distribution removes that entirely.

## Data and credits

| Data | Source | Licence / terms |
| --- | --- | --- |
| Satellite orbits, catalogue | [CelesTrak](https://celestrak.org) | Free, attribution |
| Space station crews, rocket launches | [The Space Devs, Launch Library 2](https://thespacedevs.com/llapi) | Free for about 15 requests an hour; commercial terms not confirmed |
| Aircraft | [adsb.fi](https://adsb.fi), [adsb.lol](https://adsb.lol), OpenSky tracks | Community feeds, non-commercial |
| Daily, weekly, live and night imagery | [NASA GIBS](https://earthdata.nasa.gov/gibs) / ESDIS (NOAA-20/21 VIIRS, HLS Landsat + Sentinel-2, GOES, Himawari) | Public domain, attribution |
| Detail photos and dates | [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | Esri terms, attribution |
| Map tiles | [OpenFreeMap](https://openfreemap.org), [EOX Sentinel-2 cloudless](https://s2maps.eu) | Free / CC BY-NC-SA 4.0 |
| Stars | Hipparcos; facts from [SIMBAD](https://simbad.cds.unistra.fr) | Free, attribution |
| Planets, Moon, events | [astronomy-engine](https://github.com/cosinekitty/astronomy) | MIT |
| Places | [Photon](https://photon.komoot.io) (OpenStreetMap), [Open-Meteo geocoding](https://open-meteo.com) (GeoNames) | ODbL / CC BY 4.0 |
| Weather, haze | [Open-Meteo](https://open-meteo.com) forecast and air quality (CAMS) | CC BY 4.0, free for non-commercial use |
| Light pollution | [NASA Black Marble](https://earthdata.nasa.gov/gibs) 2016 night lights, turned into an estimated Bortle class | Public domain, attribution |
| Aurora | [NOAA SWPC](https://www.swpc.noaa.gov) Kp forecast | Public domain |
| Cyclones | [GDACS](https://www.gdacs.org) (UN, EU JRC) | Free, attribution |
| Map engine | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) 5.6.0, bundled in `assets/maplibre` | BSD-3-Clause |

**Before earning money with it.** As a free app this is within the terms above as we read them (checked December 2026; this is not legal advice). Ads, a paid version or a subscription would change that:

| Source | Free use | To go commercial |
| --- | --- | --- |
| Open-Meteo | Non-commercial, under 10,000 calls a day in total ([terms](https://open-meteo.com/en/terms)) | Paid plan |
| adsb.fi | Personal, non-commercial, with a link ([terms](https://github.com/adsbfi/opendata/blob/main/README.md)) | Ask them |
| OpenSky | Research and non-commercial; 400 credits a day without an account, 4,000 with one ([docs](https://openskynetwork.github.io/opensky-api/rest.html)) | Ask them |
| EOX Sentinel-2 cloudless | Non-commercial ([licence](https://cloudless.eox.at/documentation/license)) | Paid licence |
| Esri World Imagery | Not confirmed for apps without an ArcGIS account | Check the item's terms first |

## Privacy

Your position stays on the phone except as part of a request for something near you (weather, aircraft, place names, map tiles). The sky log never leaves it, unless you share a picture of a sighting yourself; that picture never says where you were. **Crash and speed reports** (Settings → Data) are off unless you turn them on, and carry no location and no identifier. Without `EXPO_PUBLIC_API_URL` they are not sent anywhere: you can read and share them yourself.

## Design

Warm graphite (night) and paper (day) neutrals with one clay accent. Instrument Serif for display, Geist for UI, Geist Mono for data. Glass surfaces (Liquid Glass on iOS 26), hairline lists, and a **red night-vision mode** that keeps your eyes dark-adapted. The logo is a pass rising over the horizon: solid where it has been, a clay point where it is now, dashes where it is going.

## Python tools

The original desktop tools live in [`python/`](python/README.md): a terminal tracker with automatic satellite hand-over and a local web dashboard.

```bash
pip install -r python/requirements.txt
python python/tracker_gui.py --lat 31.52 --lon 74.35
```

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Good first areas: more satellite descriptions, translations, iOS testing, and a European geostationary source for live imagery.

## License

[MIT](LICENSE.md) © 2026 Mubassim Ahmed Khan. Imagery and data keep their own licences (see above).
