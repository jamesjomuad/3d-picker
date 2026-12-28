# Changelog

All notable changes to 3D Picker are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [semantic versioning](https://semver.org/).

## [2.18.0] - 2026-12-28

### Added
- Mark all unread Collection matches as read, with read status persisted locally and unread counts shown on the Collection tab.
- Set numeric amounts on Collection tags.

### Improved
- Reuse the Add Combination screen when adding combinations from Results search.
- Simplify Collection by removing sorting controls and improving tab readability and header actions.
- Make Collection tag selection clearer and keep Create Tag accessible at the bottom of the tag picker.
- Compact Results filter controls.

### Fixed
- Retry Collection snapshots when SQLite is temporarily locked.

## [2.17.0] - 2026-12-27

### Added
- Search Results with Exact, Rambol, or Contains matching, including positional wildcards and comma-separated OR terms.
- Assign custom colors to tags with a visual picker and reuse recently applied colors.

### Improved
- Copy assigned tags alongside Collection combinations.
- Use a numeric keyboard for Results search.
- Schedule fresh Results hard refreshes for 2:10 PM, 5:10 PM, and 9:10 PM Asia/Manila.

## [2.16.1] - 2026-12-26

### Improved
- Reduce the Android release APK size with ARM64-only release packaging, Hermes, and R8/resource shrinking.

### Fixed
- Allow repeated manual Results refreshes after success, failure, timeout, or restored connectivity.
- Preserve saved Results when a manual refresh fails.

## [2.16.0] - 2026-12-24

### Added
- Results can be filtered by Zeros, Doubles, and Eskalera combination types.
- Combination type filters highlight matching loaded Results and combine with existing filters.

### Improved
- Removed Collection drag-and-drop ordering.

## [2.15.0] - 2026-12-23

### Added
- Collection tracks saved pick matches with daily Exact and Rambol result details.
- Collection match details show draw dates and outcomes for matching combinations.
- Manual combination entry includes a unique-permutation picker for Rambol arrangements.

### Improved
- Collection toolbar consolidates filters and preserves match history across loaded result updates.
- Collection controls and match indicators are clearer and more compact.

### Fixed
- Collection match badges only use Results that are loaded and available locally.

## [2.14.0] - 2026-12-23

### Added
- Results sync retrieves the latest Lottobalita draws directly and recovers missing historical records.

### Improved
- Manual Results refresh can fetch outside scheduled Manila refresh windows.

### Fixed
- Shortened Android CMake object paths to prevent Windows filename-length build failures.

## [2.13.0] - 2026-12-22

### Added
- Added an Activity Log for Collection changes and pick history.
- Added a Collection Activities tab and single-pick activity history.

### Improved
- Collection preview actions are reordered and close after the final action.
- Collection sheet spacing uses consistent design tokens.

## [2.12.0] - 2026-12-18

### Added
- Results Search highlights Exact and Rambol combinations and can focus on dates containing matches.

### Improved
- Results Search uses a numeric keyboard.
- Results filter controls and Collection selection actions are more compact.

### Fixed
- Collection Search clears after combinations are added.
- Results refresh works in Android APK builds.

## [2.11.1] - 2026-12-17

### Fixed
- Android APK builds can now connect to the Results webhook and refresh draw results.

## [2.11.0] - 2026-12-17

### Added
- Add missing Results draws manually, with edit and delete controls.
- Select unique permutations before adding them to Collection.

### Improved
- Collection match indicators distinguish Exact and Rambol results.
- Manual Results are protected from automatic synchronization overwrites and included in backups.

## [2.10.0] - 2026-12-12

### Added
- Results detail sheet plots the displayed combination on an embedded Angle Board preview.

### Improved
- Results detail sheet closes by dragging its handle down.
- Collection adds combinations from a Plus button in the header instead of the context menu.
- Picker drops the idle hint and the combination search label.
- Collection cell coordinates live in the pick sheet header instead of each row.

## [2.9.0] - 2026-12-11

### Improved
- Collection selection sheet lays actions out two per row, with denser buttons that keep full touch targets.

## [2.8.0] - 2026-12-11

### Added
- Results sum filters support individual draws or daily totals, with exact values, lists, and ranges. Filtering uses saved SQLite data without fetching new results.

### Improved
- Results keeps search visible and groups date and sum filters in a reusable top sheet.
- Results can filter by multiple months and page through matching saved history.
- Results search loads matching date groups in batches instead of one database query per date.
- Results search automatically loads matching saved dates as you scroll.

### Fixed
- Collection plotting adds saved combinations to Picker search, matching Results.

## [2.7.0] - 2026-12-10

### Added
- Results preview has a Copy action that copies the winning combination, keeping leading zeros.
- Plot appends each combination to the Angle Board search as a comma-separated list, skipping exact duplicates.

### Improved
- Results preview actions use a compact two-row layout, and Outcome and duplicate draw-date details are removed.

### Fixed
- Plot now fills the Angle Board search field, whether the Picker tab is already mounted or not.

## [2.6.0] - 2026-12-09

### Added
- Create and manage custom tags, assign them to Collection picks individually or in bulk, and filter by tags.
- Include tags and assignments in backups.
- Suggest adding a valid new combination when a Collection search has no match.

### Improved
- Collection batches tag updates and uses smaller virtualized groups for smoother filtering.
- Tag filter chips scroll horizontally, and a loading indicator appears while clearing filters.
- Collection pick tag chips appear inline before the time.

### Fixed
- Initialize tag tables for existing databases before loading tags.

## [2.5.0] - 2026-12-07

### Added
- Collection can import combinations from pasted text and preview duplicates before saving.
- Results previews let users choose unique digit permutations before adding them to Collection.
- Move active Collection picks to Today from selection mode or the pick preview.

### Improved
- Collection actions have a clearer hierarchy and contextual preview actions.
- Board editing shows grid dimensions and visual editing guidance, with simpler JSON actions.

## [2.4.3] - 2026-12-06

### Improved
- Collection search matches combinations with exactly the same digits in any order, using the numeric keyboard.
- Results table rows are more compact and the lottery balls are slightly larger.
- Results scrolling and updates re-render fewer rows.
- Bottom tab labels and Collection filter chips are denser.

### Fixed
- Adding a duplicate combination to the Collection now shows an alert.

## [2.4.2] - 2026-12-05

### Improved
- Collection search accepts coordinate references such as A1 from the on-screen keyboard.
- Collection tabs have larger touch targets and tab accessibility semantics.

### Fixed
- Failed initial Collection loads show an error and retry action instead of an empty state.
- Collection favorite and Trash mutations correctly use Expo SQLite write results.

## [2.4.1] - 2026-12-05

### Improved
- Collection All, Favorites and Trash switch using the loaded Zustand dataset instead of reloading SQLite.
- Unchanged tab views and date groups are reused, and each tab retains its scroll position.

### Fixed
- Collection counts and in-memory entries stay synchronized after mutations and external match updates.
- Fun Pick duplicate detection uses all active Collection entries, independent of the selected tab or search.

## [2.4.0] - 2026-12-03

### Added
- **Share selected combinations** — share only selected Collection entries, preserving leading zeros and including saved coordinates when available.

### Changed
- Collection and Results detail sheets keep their actions visible while longer content scrolls independently.
- Settings option sheets adapt to the available screen height and Android safe-area inset.
- Updated the Android app icon.

### Fixed
- Bottom actions no longer get clipped by sheet height limits or system navigation areas.

## [2.3.0] - 2026-12-02

### Added
- **Collection draw match detection** — saved combinations can show their matching Results draw.

## [2.2.0] - 2026-11-30

### Added
- **Results digit search** — comma-separated, order-independent matching with repeated digits and leading zeros preserved.
- **Day-of-month filter** — multi-select days 1–31 across all saved Results, combined with month and search filters.

### Changed
- Search highlights matching draws in yellow and other draws on matching dates in grey.
- Date rows without a matching draw are hidden during search.
- Clear filter buttons keep icons and labels inline; back-to-top floats near the bottom tab menu.

### Fixed
- Search and day filtering stay local to SQLite and do not trigger API requests.
- Matching date rows keep all three draws so nonmatching draws remain visually distinct.
- Day chips remain available when no draw dates are loaded, and exact-date filters clear when day filtering starts.

## [2.1.0] - 2026-11-29

### Added
- **Collection editing** — edit saved combinations from swipe actions or the pick detail sheet. One shared editor preserves dates, favorite state, result metadata and coordinates.
- **Manual combination entry** — add a saved combination by typing exactly three digits, with optional coordinates.
- **Results picks** — save combinations from cached Results into Collection.
- **Full backup merge** — restore or merge boards, collection and SQLite Results from versioned backup files.
- **Android build** — [v2.1.0 APK](https://expo.dev/artifacts/eas/UmB3XoxMHS_08ikYdh8-J56nji_o0QfHLCQM-Ujo76E.apk).

### Changed
- Results search is debounced and draw months come from one compact SQLite query.
- Boards use a virtualized list; board previews reuse cell styles.
- Library writes are serialized, flushable and report storage errors.
- README now documents setup, architecture, conventions and scope.

### Fixed
- Clear App Data wipes cached SQLite Results and Collection data, then resets all stores.
- Backup import refreshes the UI from saved state after restore or merge.
- Invalid month chips reset filters without running an extra query.
- Gesture drags skip unchanged updates; collection derivations avoid redundant recomputation.
- Backup restore uses prepared statements and keeps parameter binding intact.

## [2.0.0] - 2026-11-28

### Added
- **Cached Results** — local SQLite results with draw history, pending/upcoming states, pull-to-refresh and cursor-based paging.
- **Results filters** — month picker, seven day chips per page, numeric search, and combined filtering of cached draws.
- **Collection persistence** — basket saved in SQLite with swipe actions, bulk select and a modal sheet.

### Changed
- Filtered results show `—` for missing sessions instead of inferred `PENDING`.
- Fun Pick accepts straight board walks as well as 90-degree turns.

### Fixed
- Contextual sheets hide bottom tabs and pass outside taps through.
- Collection select mode, hidden checkbox spacing and row highlight behavior.

## [1.4.0] - 2026-11-27

### Added
- **Configurable grid size** — resize boards from 2–20 rows and 2–12 columns in the visual editor.
- **Board card options** — tap a board card to open More options instead of switching boards.
- **Set Board** — choose the active board from the Boards page and see a success toast.
- **Board preview** — open a read-only grid preview from board options.

### Changed
- Angle Board selection now requires a double tap; double tap and drag extends the range.
- Editable cells open with an empty field on double tap.
- Edit board action buttons share one compact row in both editor modes.

### Fixed
- JSON Apply validates the current text without requiring Preview first.
- JSON board output keeps each grid row on one line.
- Visual cell edits save before closing the sheet, switching editors, or opening Replace.
- Toast uses a valid Android accessibility role.

## [1.3.0] - 2026-11-25

### Added
- **Backup and restore** — export saved boards and collection as versioned JSON, then import with strict validation and destructive confirmation.
- **In-app info pages** — What's New, Privacy Policy and open-source licenses are available from Settings.

### Changed
- Selected Cells Insights now sits in a simple themed bordered card.
- Active dark-mode tab icons use the app primary color.
- Clear App Data now clears cached draw results in memory as well as on device.

### Fixed
- Foldable cards and option sheets no longer nest web buttons, avoiding React hydration warnings on web.

## [1.2.0] - 2026-11-25

### Added
- **JSON board editor** — advanced edit mode with syntax highlighting, line numbers, line/column errors, preview, and apply. Visual Editor stays the default.
- **New board naming** — New Board asks for a name before creating a board.
- **Fun Pick bottom sheet** — generate and filter picks while the board stays visible.
- **Multi-select Fun Pick filters** — digit, direction and L-pattern filters each support multiple choices, with Distinct grouping.
- **Saved-pick plotting** — Collection detail sheets preview a saved pick on the active board and highlight matching paths without changing the board.
- **Numeric search keyboard** — Android combination search opens the numeric keypad.

### Changed
- Board edit view puts the grid at the top and groups all actions in a fixed bottom footer.
- Replace tool uses clearer action buttons and still matches against the original edit snapshot.
- Fun Pick generation is fixed at 3D; direction chips filter results.
- Collection basket list is virtualized and share text is shorter.
- Board cards no longer draw the temporary highlight border.

### Fixed
- Board More-menu actions now work: Open, Edit, Rename, Duplicate, Favorite, Delete and Cancel.
- Dialogs and option sheets respond to outside taps, hardware back and Cancel.
- Duplicated boards deep-copy the grid and do not inherit favorite or active status.

## [1.1.0] - 2026-11-24

### Added
- **Settings screen rebuilt** — grouped panels (Appearance, Notifications, Data & Storage, Share & Updates, About) built from reusable `SettingsSection`, `SettingsRow`, `ComingSoonCard` and `OptionSheet` components.
- **Theme mode** — System / Light / Dark, persisted on-device and applied app-wide, including the bottom tabs.
- **Check for Update** — compares the installed version with the latest GitHub release and links the release page for the download.
- **Clear App Data** — confirmation-gated factory reset of boards, collection and settings.
- **Share 3D Picker** — native Android share sheet from Settings.
- **Collection tab** — the Selection Basket is now its own tab: every saved pick with the date and time it was added, share to other apps, delete individual picks.
- **Add to Collection** — one tap collects every combination currently shown in Fun Pick results (respects the active filter and search).
- **Fun Pick sequence search** — comma-separated sequences, each matched as a consecutive in-order run of a combination.
- **Exhaustive Fun Pick generation** — every valid angle walk is generated instead of a sample, with digit filters (With 0 / 1 / 2) and L-shape pattern filters (Г ㄱ ┘ L); results render progressively via "Show more".
- Board cards gained a favorite star, relative "updated" time, and an Active badge.
- Foldable card component with animated expand/collapse, used across selection, search and settings cards.
- Selected-cells insights row: cells, digits, combinations and start counts.

### Changed
- Fun Pick rules (type and direction) moved into a collapsible card; board columns labeled A–J with Excel-style cell references.
- Selected Cells card hides when empty, with Clear moved into its header.
- Bottom tab icons: Collection uses a list glyph, Settings its own gear icon; Collection shows the saved-picks count as a badge.

### Fixed
- Android navigation bar stays visible (only the status bar is hidden now).
- Duplicated boards appear in the library immediately.
- The board "⋯ More" options sheet now dismisses on outside tap, hardware back, or Cancel.
- The seeded Angle Board stores its real digits instead of an all-zero grid; repairs devices already affected.
- Drag selection on the Angle Board: correct coordinate space, stable responder, no ScrollView interception.
- Valid URL scheme and Android package/versionCode for builds.

## [1.0.0]

### Added
- Initial local-first Android release.
- **Angle Board** — 10×10 digit grid with Excel-style drag selection and fill.
- **Combination search** — find digit paths across the board.
- **Fun Pick** — angle-walk generator card with the 90-degree bend rule, direction options, and copy-to-clipboard.
- **Board library** — editable grids, board creation, persistence on-device, boards screen.
- Reusable UI primitives (button, input, text, confirm dialog) with light/dark theming.

[2.4.3]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.4.3
[2.4.2]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.4.2
[2.4.1]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.4.1
[2.4.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.4.0
[2.3.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.3.0
[2.2.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.2.0
[2.1.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.1.0
[2.0.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v2.0.0
[1.4.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v1.4.0
[1.3.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v1.3.0
[1.2.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v1.2.0
[1.1.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v1.1.0
[1.0.0]: https://github.com/jamesjomuad/3d-picker/releases/tag/v1.0.0
