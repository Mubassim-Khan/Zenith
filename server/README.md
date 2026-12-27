# Caching server (optional)

Fetches each public feed once and gives every phone the same answer. The app works without it, and falls back to the feeds themselves whenever it does not answer.

| Path | Feed | Kept |
| --- | --- | --- |
| `/v1/tle/<group>` | CelesTrak orbits | 2 h (up to 5 days if CelesTrak is down) |
| `/v1/satcat/<norad>` | CelesTrak catalogue | 7 days |
| `/v1/weather?lat=&lon=` | Open-Meteo forecast + haze, position rounded to ~11 km | 30 min |
| `/v1/kp` | NOAA aurora forecast | 1 h |
| `/v1/crew` | The Space Devs: who is aboard the ISS and Tiangong | 6 h |
| `/v1/launches` | The Space Devs: the next 30 rocket launches | 30 min |
| `/v1/world` | OpenSky, all aircraft | 90 s; only with an account (below) |
| `/v1/planes?lat=&lon=&nm=` | adsb.fi / adsb.lol, for the web version | 8 s |
| `POST /v1/report` | opt-in crash reports, one log line each | your host's logs |

Nearby aircraft stay direct on phones: adsb.fi limits requests per address, so one server asking for everybody would be slower than each phone asking for itself.

## Run

```bash
node server/node.mjs        # Node 20+, port 8788 (PORT to change)
```

`handler.mjs` is a plain `Request` → `Response` function without dependencies. For Vercel, set the project's root directory to `server` (`api/index.mjs` and `vercel.json` are the entry point; not deployed or tested there yet).

Then build the app with `EXPO_PUBLIC_API_URL=https://your-server`, and the web version also with `EXPO_PUBLIC_ADSB_PROXY=https://your-server/v1/planes`.

| Variable | |
| --- | --- |
| `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | From a free OpenSky account: 4,000 credits a day instead of 400. Without them `/v1/world` answers 502 and phones ask OpenSky themselves. |

Open-Meteo counts all calls from the server together (under 10,000 a day on the free tier): two per place per half hour.
