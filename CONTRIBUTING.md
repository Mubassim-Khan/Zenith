# Contributing to Zenith

Thanks for wanting to help. Zenith is a small Expo / React Native app with no backend, so getting started takes a few minutes.

## Setup

```bash
npm install
npx expo start      # press w for web, or open it in a development build on your phone
```

The camera, gyroscope and notifications only work on a real phone. Native modules mean Expo Go is not enough: build a development client with `npx expo run:android` (or `eas build --profile development`).

## Before you open a pull request

```bash
npx tsc --noEmit    # types
npx expo lint       # lint: don't add new problems
npm test            # orbit, astronomy, orientation, updater and parser checks
```

- **Add packages with `npx expo install <name>`**, not `npm install`, so versions match the Expo SDK.
- **Never edit `android/` or `ios/`.** They are generated (Continuous Native Generation). Native changes go in `app.json` or a config plugin in `plugins/`.
- Screens live in `src/app/` (Expo Router: every file is a route). Components, hooks and logic go in `src/components`, `src/hooks` and `src/lib`.
- Keep it key-less: any new data source must be public and free without an API key, and must be credited in the README.
- Put logic in `src/lib` as pure functions and add a check in `__tests__/` when you can (parsers and maths especially).
- Write UI text in plain words for someone who has never used a telescope.

## Good first contributions

- Descriptions for more satellite families (`src/lib/satinfo.ts`).
- A European geostationary imagery source (Meteosat) that works without a key.
- Translations.
- Testing on iOS and on older Android phones, with notes on what breaks.

## Reporting a bug

Say which phone and Android / iOS version, the app version (Settings → Data), what you did, what you expected, and what happened. A screenshot helps a lot.

By contributing you agree that your work is released under the [MIT License](LICENSE.md).
