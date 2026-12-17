# Application performance audit

Date: 2026-12-11

## Scope and limitations

Reviewed navigation and startup, stores, Results and Collection repositories,
tag assignments, list rendering, board selection, Fun Pick, sheets, gestures,
backup, assets and configuration. Expo is `~58.1.1` and React Native is
`0.88.1`. This is a source review plus synthetic desktop measurements, not a
completed Android device profile.

No `adb` or Android emulator was available on PATH. Cold/warm startup, tab
transitions, screen mounts, SQLite load on device, scrolling, JS/render counts,
frames, memory, sheet interactions, selection, bulk operations, import/export
and release-build behavior remain **unmeasured**. Desktop timings below do
not predict Hermes or Android performance. Existing `dist` output was not
treated as a current release bundle measurement.

## Measured finding: Results search date queries

**Priority: high for searches matching many dates.** In
`src/features/results/database/results-repository.js`, a search first found
all matching dates, then retrieved complete draw rows with one sequential
SQLite query per date. This preserved nonmatching draws in each date group but
made database round trips grow linearly with matching dates.

Using an in-memory SQLite database with the existing draw-date index, 401
synthetic dates, two rows per date and a matching `007` draw on each date:

| Metric | Before | After |
| --- | ---: | ---: |
| Date-group queries in repository regression test | 401 | 2 |
| Standalone SQLite query median, 100 iterations | 16.178 ms | 2.653 ms |
| Standalone SQLite query p95, 100 iterations | 100.643 ms | 5.712 ms |

Timings use Node 22.23.5 on Windows, synchronous in-memory SQLite, ten warmup
iterations and prepared statements for both variants. They measure only the
date-row queries, exclude React Native, database bridge and search matching,
and are sensitive to desktop scheduling. The repository test separately
executes the real query path and verifies all 802 rows, complete date groups,
descending dates, and leading zeros.

The fix reads dates in parameterized batches of at most 400, retaining the
existing ordering, deduplication and complete groups. `EXPLAIN QUERY PLAN`
for the batched lookup reported
`SEARCH lotto_results USING INDEX idx_results_draw_date (draw_date=?)`.
That query plan and its timings describe the legacy schema at the time of this
audit.

On 2026-12-17, Results moved to the additive `results_v2` table. Its date and
slot indexes now support the same bounded date-group queries. Migration 10
drops `lotto_results` only after verifying every legacy record ID exists in
`results_v2`; older backup files remain supported.

## Search pagination investigation

After batching, a separate synthetic desktop SQLite experiment used 10,000
dates with three rows per date. It ran the same digit-frequency SQL and
date-batch query shapes, then parsed each returned row's JSON. Median times
are from five runs after two warmups:

| Search | Matching rows | Matching dates | Complete date rows read | Median |
| --- | ---: | ---: | ---: | ---: |
| `0` | 8,130 | 6,570 | 19,710 | 99.72 ms |
| `007` | 90 | 90 | 270 | 14.03 ms |

This simplified Node/SQLite experiment is not an end-to-end app or Android
measurement; it excludes React rendering and the repository's additional
matching and snapshot work. It demonstrated that broad searches materialized
rows proportional to matching history.

Search now loads 50 matching date groups at a time and automatically retrieves
the next page while scrolling. The initial snapshot also reads up to 200
ordinary page rows; each matching date is complete, and searching or paging
never requests API history. Loaded pages remain in memory as the user scrolls.
A repeated synthetic query-shape experiment on the same dataset retrieved
150 matching group rows plus 200 ordinary page rows for either search; median
time was 2.51 ms for `0` and 15.93 ms for `007`. Unlike the earlier experiment,
this includes the ordinary page query and a 51-date lookahead; it still excludes
app/UI and other repository work. The narrow query must scan further to find
matching dates. These are desktop measurements, not Android speed claims.

## Other measured baseline

For Fun Pick, generating on fully selected synthetic boards produced 1,800
paths for 10x10 and 4,776 paths for the supported maximum 20x12 board. On
Node 22.23.5, 200 warm iterations of the existing empty-search filter-count
and visible-view calculation measured median/p95 1.879/3.860 ms and
4.934/7.559 ms respectively. These exclude generation, rendering and device
work. This is not enough evidence to change the algorithm.

## Screen and subsystem review

These are structural observations, not measured Android bottlenecks:

- **Startup and navigation:** Expo Router native tabs remain in place.
  Settings load at the root; Collection, board and Results loading is
  screen-driven. The shared SQLite connection and migrations use one open
  promise. Cold/warm timings and tab lifecycle need device traces.
- **Picker and board:** The grid has stable cell keys and memoized display
  cells. Search is debounced. Selection/drag render counts and gesture frames
  are unmeasured; configurable boards can have up to 20x12 cells.
- **Fun Pick:** Results initially render 50 items, with more added on demand
  inside a ScrollView; previously revealed rows are not virtualized. Very
  large revealed batches and filter-count recomputation need device profiling.
- **Collection, Favorites and Trash:** SQLite remains authoritative; Zustand
  holds the full active and trashed snapshot and filters it in memory. Date
  groups are divided into eight-row FlatList blocks, and rows use targeted
  selection/tag subscriptions. Tag assignments load in batches of 400 IDs,
  rather than one query per row. Full-snapshot loading and storing assignments
  for all entries have unbounded memory/work growth; characterize realistic
  collection sizes before changing this established behavior.
- **Results:** FlatList virtualizes date rows; searches are debounced and stale
  requests are guarded. API cursors and refresh remain unchanged. The batch
  fix reduces date queries and search paging bounds the initial matching
  dates. Previously revealed pages remain in memory, and broad searches still
  need on-device profiling.
- **Boards and JSON editor:** Board lists use FlatList; the editor computes
  syntax highlighting from the full text as it changes. Typing latency for
  large imports has not been measured.
- **Settings and informational screens:** These are small ScrollViews; no
  verified performance issue was found.
- **Sheets and gestures:** Bottom/contextual sheets and swipe actions use
  Reanimated shared values and gesture worklets; Back listeners and examined
  timers have cleanup. Top-sheet opening, swipe/scroll arbitration and Android
  Back still require manual device testing.
- **Data operations:** Collection bulk writes and backup restores use
  transactions; tag bulk writes are batched. Backup export reads full tables
  and builds a complete JSON document, so memory and serialization time
  increase with dataset size. No storage migration or dependency change was
  made. Dependency and asset usage were reviewed for architecture; bundle
  attribution and unused-package analysis remain unmeasured.

## Verification

- The initial `npm test -- --runInBand` run had one suite fail to load because
  Jest on Node 22 could not load ESM `standard-navigation`. Updating the Jest
  transform configuration resolved it; after pagination the full rerun passed
  all 76 suites and 1,011 tests.
- Targeted Results repository, real-SQLite, store and screen tests: 4 suites
  and 152 tests passed.
- `npx expo lint --no-cache`: passed.
- Android interaction, release performance, frame timing, memory and
  before/after device measurements: unavailable.

## Next steps

1. Profile a representative Android release build, including cold/warm start,
   tab navigation, large Results searches, selection, scrolling, sheets and
   backup import/export. Record dataset sizes, timings, frames and memory.
2. Measure search with broad and narrow terms on device, including scrolling
   through many pages and returning from a background refresh.
3. Measure Collection snapshot/tag loading and Fun Pick's progressively
   revealed ScrollView on realistic maximum datasets before changing their
   data-loading or virtualization strategies.
4. Repeat the broad/narrow search measurement on Android before and after any
   pagination changes.
