# IssieTime

A visual countdown timer for children in physical therapy (kindergarten → middle school). While the child holds an exercise, a themed scene shows the time running out and distracts from the effort. The look is "cool game", not toddler-ish.

## Flow
- **Home** – the timers the teacher defined (cards).
- **Ready** – the child picks a theme *within the timer's category* (live preview), then Start. The pick is remembered on the timer (`themeId`).
- **Run** – full-screen scene, optional time pill, pause/exit, end overlay + end sound + haptic. Screen kept awake.
- **Settings** (teacher, gear; the 3 s hold is disabled for now – `REQUIRE_HOLD` in `src/ui/components.tsx`) – language (device/he/ar/en) and timers (name, duration, category, music, ticking, show time left, end sound).

Categories: **Adventure** (distracting, game-like) and **Relax** (calm, stays in the background).

## Architecture
- RN 0.88.1 + TS, same stack as the sibling apps (IssieDice/IssieSays). No navigation lib – a `Route` union in `src/App.tsx`.
- Rendering: `@shopify/react-native-skia` (2.14 – paths are built with `Skia.PathBuilder.Make()…build()`, `SkPath` is immutable) + Reanimated 4. Lottie files can be played via Skia's `Skottie` if a theme needs designer animation.
- **Themes** (`src/themes/`): a `Scene` gets `progress` (0..1) and `elapsedMs` shared values and draws *everything* from them – no internal timers. This makes pause, backgrounding and any duration work for free. Register new themes in `src/themes/index.ts`. Scenes draw into `SceneCanvas` (`src/themes/scene-canvas.tsx`), not Skia's `Canvas` – it works around a mount race that left canvases blank. `__tests__/themes.test.tsx` smoke-renders every scene. Scenes should scale their content with `durationSec` (e.g. number of orbs). **Rule: the end must be readable from the start** – the goal (finish, fill line, unlit stones, pale fish…) is visible from the first frame and progress toward it is even, so the child always senses how much time is left.
- **Timer** (`src/timer-engine.ts`): wall-clock based (`accumulated + now - startedAt`); UI-thread frame callback drives `progress`, a 100 ms JS interval drives the seconds display, ticks and done.
- **Sounds** (`src/sounds.ts`): nitro-sound, copied to a temp file at startup like IssieDice. Placeholder sounds are synthesized by `npm run sounds` (`scripts/generate-sounds.py`) into `assets/sounds/` and `android/app/src/main/assets/` – keep file names when replacing them with real sounds.
- **Strings**: `src/lang.ts` (en/he/ar) on top of issie-shared's lang. Imported by deep path (`@beitissieshapiro/issie-shared/dist/lang`) because the package index pulls in firebase, which this app does not have yet. Direction is applied with a root `direction` style (device RTL is disabled in `index.js`).
- **Storage**: MMKV (`src/storage.ts`).

## Development
- Developer prefers to commit on their own — do not create commits without being asked.
- Do not run Metro yourself; the developer starts it manually.
- `npm run typecheck`, `npm test`.

## Icon & splash
- Sources in `design-resources/`: `icon-glyph.svg` (white stopwatch) composited over the shared Issie cyan + Beit Issie logo band → `app-icon-1024.png`; `splash-logo.svg` for the splash.
- iOS uses a single 1024 universal AppIcon; Android mipmaps (square + round) are resized from the same PNG.
- Splash: `react-native-bootsplash` (regenerate with `npx react-native-bootsplash generate design-resources/splash-logo.svg --platforms=android,ios --background=00BCF5 --logo-width=100 --assets-output=assets/bootsplash`). Hidden in `App.tsx` after the first render.

## iOS build gotcha
RN 0.88 uses prebuilt React core + Hermes and swaps Debug/Release flavors in a build phase, tracked by `ios/Pods/React-Core-prebuilt/.last_build_configuration` and `ios/Pods/hermes-engine/.last_build_configuration`. After a Release build + `pod install` the binaries can stay Release while the marker says Debug → link errors (`facebook::react::Sealable`) or a launch crash (`hermes::cdp::CDPDebugAPI` symbol missing). Fix: write `Release` into both marker files and rebuild Debug (the phase then swaps back).

## iOS TestFlight deploy
- `npm run deploy:ios` (archive + upload next build), `npm run deploy:ios:check` (settings + ASC access). Fastlane in `ios/fastlane`, ported from IssieDice; the build number is max(latest TestFlight, local) + 1.
- Needs `.env` (gitignored): `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` (the team .p8 in issie-shared).
- iOS bundle id is `com.issieshapiro.issietime` (lowercase - matches the existing App Store Connect record).
- Run `pod install` through `ios/Gemfile` (`cd ios && BUNDLE_GEMFILE=$PWD/Gemfile BUNDLE_PATH=$PWD/../vendor/bundle/ios bundle exec pod install`, Homebrew Ruby) - the lane installs pods in deployment mode and fails if `Podfile.lock` was written by another Ruby/CocoaPods setup.
