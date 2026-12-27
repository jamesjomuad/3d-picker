# 3D Picker

Local-first Android app for exploring a manually defined 2D digit grid called the **Angle Board**. The app helps users inspect digit layouts, build combinations, and save picks on-device.

3D Picker has no backend. It does not track historical draws, predict outcomes, authenticate users, or sync to the cloud.

## What is in the app

- **Picker** — Angle Board grid, digit/cell selection, combination input, and plot highlights.
- **Collection** — saved combinations with search, filters, favorites, details, swipe actions, editing, and pasted-text import.
- **Boards** — board library with create, rename, duplicate, delete, favorite, resize, and JSON editing.
- **Settings** — theme, local backup/restore/merge, update check, app data controls, and in-app information pages.

To import picks, open **Collection → More → Import**, paste text, and preview before
confirming. Only standalone three-digit combinations are accepted; leading
zeros are preserved. Separate period-delimited picks with spaces (for example,
`123 . 456`): decimal-like sequences such as `123.456` are ignored. Existing
picks, including those in Trash, are skipped without changing them.
In Collection, **More** contains Add, Import, Share Collection, and Clear All
when applicable. Shared lists contain a heading followed by one pick per line.
Choose **Move to Today** in an active pick's preview, or select active picks to
update their saved date together.
In a Results preview, **Add to Collection** lets you select unique digit
arrangements before saving. Existing picks, including Trash, are skipped.

## Requirements

- Node.js with npm
- Expo SDK 58 toolchain
- Android device or emulator for Android runs

Expo Go can run the app when all native modules are bundled. Use a development build when testing native-only changes or config plugin changes:

```bash
npx expo run:android
```

## Get started

```bash
npm install
npx expo start --android
```

Open the project with a development build, Android emulator, or Expo Go. The app uses [Expo Router](https://docs.expo.dev/router/introduction/) file-based routing from `src/app`.

## Common commands

| Command | Purpose |
| --- | --- |
| `npx expo start` | Start the Metro dev server |
| `npx expo start --android` | Start and target Android |
| `npx expo lint` | Run ESLint |
| `npm test -- --runInBand` | Run Jest tests serially |
| `npx expo-doctor` | Check dependency and config health |
| `npx expo install --fix` | Align package versions with the installed Expo SDK |

Add packages with `npx expo install <package>`, not `npm install <package>`. That resolves SDK-compatible versions.

## Build an Android release APK

From the project root, first sync the generated Android project with the current Expo config, then build the release APK:

```powershell
npx --yes @expo/agent-cli@latest prebuild --platform android
cd android
.\gradlew.bat assembleRelease
```

The APK is generated at `android\app\build\outputs\apk\release\app-release.apk`.

If the Reanimated `externalNativeBuildRelease` task fails because Windows cannot delete files in its CMake `obj` directory, close other Android Studio or Gradle builds, then run these commands from the `android` directory:

```powershell
.\gradlew.bat --stop
Remove-Item -LiteralPath "..\node_modules\react-native-reanimated\android\build\intermediates\cmake\release\obj" -Recurse -Force
.\gradlew.bat assembleRelease
```

This removes only Reanimated's generated release objects so Gradle can recreate them.

Use EAS for cloud builds and over-the-air updates:

```bash
npx eas-cli@latest build --platform android
npx eas-cli@latest update
```

## Project structure

```text
src/
├── app/                  # Expo Router screens and layouts
│   ├── _layout.jsx       # Root stack and app providers
│   └── (tabs)/           # Picker, Collection, Boards, Settings tabs
├── components/           # Reusable UI
│   ├── angle-board/      # Grid, cells, gestures, board card
│   ├── basket/           # Collection rows, sheets, dialogs
│   ├── library/          # Board cards and previews
│   ├── results/          # Results screen components
│   ├── settings/         # Settings panels and rows
│   └── ui/               # Shared primitives
├── features/             # Feature-scoped persistence and logic
│   ├── angle-board/      # Fun Pick and plot helpers
│   ├── collection/       # Collection SQLite repository
│   └── results/          # Results schema, repository, sync
├── store/                # Zustand stores
├── data/                 # Static board JSON
├── services/             # Storage, backup, API, normalization
├── utils/                # Pure validation, formatting, parsing
├── constants/            # Theme tokens and configuration
└── hooks/                # Shared React hooks

test/                     # Jest mocks and test helpers
docs/todo/                # Planning documents
```

## Architecture

### Navigation

Navigation stays on Expo Router with the generated `(tabs)` group. `src/app/_layout.jsx` owns the root stack and providers. Tab configuration belongs in `src/app/(tabs)/_layout.jsx`.

### State

Zustand holds shared UI state, split by domain:

- `angleBoardStore.js` — active board selection state
- `libraryStore.js` — boards, active board, save state, serialized writes
- `basketStore.js` — loaded active and trashed Collection entries, filtered views and counts
- `resultsStore.js` — Results pages, filters, loading state
- `settingsStore.js` — appearance and app preferences
- `collectionSelectionStore.js` — multi-select state
- `contextualSheetStore.js` — shared action sheet host

Ephemeral state such as animation progress, focus, and dialog drafts stays local to components.

### Persistence

- **SQLite** is the source of truth for Results and Collection data. Repository code lives in `src/features/results/database/` and `src/features/collection/database/`. Both features share one local database file.
- **AsyncStorage** stores the board library and app settings through services in `src/services/`.
- **Backup files** are local files chosen through Android's file picker. Restore and merge update SQLite and AsyncStorage together.

Library writes are serialized through `libraryStore.js`. Call `flushWrites()` before exporting, importing, or clearing data so pending writes cannot race with storage changes.

### Angle Board data

The board data file is `data/angle-board.json`. It contains one board object:

```json
{
  "name": "Angle Board 001",
  "grid": [
    [6, 0, 3, 8, 1, 0, 7, 4, 9, 5],
    [4, 2, 7, 5, 2, 6, 8, 3, 6, 8]
  ]
}
```

Rules:

- Do not wrap the board in a `boards` array.
- Do not store explicit row or column counts. Derive them from `grid.length` and `grid[0].length`.
- Keep `0` as a valid digit.
- Validate rectangular rows and integer digits from `0` through `9`.

## Conventions

- JavaScript and ES Modules only. Screens and JSX components use `.jsx`; logic, hooks, stores, and services use `.js`.
- Do not add TypeScript app files or a new navigation library.
- Use npm and npx only. Never use Bun.
- Put reusable components outside `src/app`.
- Use Zustand selectors so components subscribe only to the state they need.
- Use design tokens from `src/constants/theme.js`.
- Keep grid cells touch-friendly at 44×44dp or larger.
- Preserve the default tab navigation and Expo Router structure.

## Testing and quality

Run lint before finishing a change:

```bash
npx expo lint
```

Run tests with:

```bash
npm test -- --runInBand
```

Jest uses `jest-expo`. Native SQLite and storage behavior is mocked under `test/`, so run real-device checks when changing persistence, file picking, gestures, or native modules.

## Scope boundaries

In scope:

- Angle Board display and interaction
- Digit and cell selection
- Saved combinations and board management
- Local SQLite and AsyncStorage persistence
- Local backup, restore, and merge
- Android-first mobile UI

Out of scope unless explicitly requested:

- Historical draw tracking
- Prediction features
- Backend services
- Authentication
- Cloud sync

## Documentation

Project-specific planning notes live in `docs/todo/`. Expo SDK 58 documentation is available at <https://docs.expo.dev/versions/v58.0.0/>.
