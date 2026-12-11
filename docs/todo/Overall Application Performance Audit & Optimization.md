# 3D Picker – Overall Application Performance Audit & Optimization

Act as a senior React Native performance engineer specializing in Expo, React Native, SQLite, Zustand, and Android applications.

Perform a comprehensive performance audit of the entire 3D Picker application. Identify actual bottlenecks, document findings, and implement targeted optimizations.

**Primary objective:** Make the application feel fast, responsive, stable, and efficient, especially when handling large collections and historical Results data.

## 1. Inspect Before Making Changes

Read `AGENTS.md` and inspect the entire project architecture.

Review:

- Expo and React Native versions.
- Expo Router navigation and screen lifecycle.
- Zustand stores and selectors.
- SQLite database initialization, repositories, and queries.
- FlatList, SectionList, ScrollView, and virtualized components.
- Component hierarchy and shared UI components.
- Search and filtering implementations.
- Bottom sheets, top sheets, dialogs, and animations.
- Data import/export operations.
- Event listeners and subscriptions.
- Asset loading and image usage.
- Dependencies and application configuration.

Do not assume the slowest screen is the biggest problem. Profile the application before choosing what to optimize.

## 2. Establish a Performance Baseline

Measure current performance before changing implementation.

Evaluate:

- Cold application startup.
- Warm application startup.
- Navigation between tabs and screens.
- Screen mounting and unmounting.
- Initial SQLite loading.
- Search responsiveness.
- Filter responsiveness.
- List scrolling.
- Selection mode.
- Bulk operations.
- Bottom-sheet and top-sheet opening/closing.
- Import and export operations.
- Large dataset handling.

Use React Native development profiling tools and Android profiling tools where appropriate.

Distinguish development-mode overhead from actual release-build performance.

Record measurable findings where possible:

- Screen load duration.
- SQLite query duration.
- Number of database queries.
- Component render counts.
- Long JavaScript tasks.
- Frame drops and animation stuttering.
- Memory usage.
- List item counts and virtualization behavior.

Do not invent performance measurements. Clearly identify anything that cannot be measured in the current environment.

## 3. React Rendering Optimization

Audit unnecessary component renders throughout the application.

Look for:

- Parent updates causing entire screens to re-render.
- Zustand subscriptions selecting entire stores.
- Unstable object and array references.
- Inline callbacks passed to large lists.
- Expensive calculations inside render functions.
- Repeated filtering, sorting, grouping, and mapping.
- Components that should use `React.memo`.
- Missing stable keys.
- Unnecessary state duplication.
- Effects that repeatedly trigger state updates.

Optimization requirements:

- Use granular Zustand selectors.
- Use shallow comparison where appropriate.
- Use stable callbacks and memoized derived values.
- Apply `React.memo` selectively when profiling justifies it.
- Avoid unnecessary component remounts.
- Keep frequently updated state isolated from unrelated UI.
- Preserve existing behavior and state consistency.

Do not blindly add `useMemo`, `useCallback`, or `React.memo` everywhere.

## 4. Zustand Performance

Inspect all stores.

Look for:

- Components subscribing to excessive state.
- Large state updates that invalidate unrelated components.
- Duplicated persistent and temporary state.
- Expensive derived selectors.
- Unnecessary state copies.
- Repeated store updates during bulk operations.

Improve state organization where needed.

Requirements:

- Prefer targeted updates.
- Preserve stable references for unchanged data.
- Avoid replacing entire collections when only a few records change.
- Keep transient UI state separate from persistent application data.
- Prevent unnecessary notifications to unrelated subscribers.

Do not replace Zustand or introduce another state-management library.

## 5. SQLite and Data Access

Audit database operations across the application.

Inspect:

- Query execution time.
- N+1 queries.
- Missing or inefficient indexes.
- Unnecessary full-table reads.
- Repeated queries for the same data.
- Large result sets loaded into memory.
- Inefficient joins and relationship loading.
- Transaction usage.
- Connection and statement lifecycle.
- Database initialization.

Optimize:

- Use parameterized SQL.
- Batch related queries.
- Use transactions for bulk operations.
- Use pagination for large datasets.
- Select only required columns.
- Use appropriate indexes based on query patterns.
- Inspect `EXPLAIN QUERY PLAN` before adding indexes.
- Avoid unnecessary database round trips.

### Important project-specific rules

**Results**

- Results SQLite integration is already implemented.
- Results API integration is already implemented.
- Preserve existing cursor-based API pagination.
- Preserve SQLite-based search and filtering.
- Preserve pull-to-refresh.
- Do not rebuild the Results database or API integration.
- Do not change the existing database schema unless a measured issue makes it necessary and the change is explicitly justified.

**Collection**

- Collection uses the existing SQLite infrastructure.
- Optimize Collection queries, tag relationships, favorites, search, and bulk operations.
- Prevent N+1 queries when retrieving tags.
- Batch-load tag assignments for visible records.
- Preserve Taggable relationships and existing Collection behavior.

**Angle Board**

- Board persistence is already working.
- Do not migrate Board persistence to another storage system.
- Optimize rendering and selection handling without changing board behavior.

## 6. Large Lists and Virtualization

Audit all large lists, particularly:

- Results history.
- Collection.
- Favorites.
- Trash.
- Angle Board cells.
- Fun Pick generated combinations.

Inspect:

- FlatList and SectionList configuration.
- `initialNumToRender`.
- `maxToRenderPerBatch`.
- `windowSize`.
- `updateCellsBatchingPeriod`.
- `removeClippedSubviews`.
- Stable keys.
- Item component memoization.
- Item layout calculations.
- Nested scrolling.

Requirements:

- Render only the necessary visible items.
- Use pagination where appropriate.
- Preserve complete date groups and draw rows.
- Avoid loading entire historical datasets into memory.
- Keep scrolling smooth with large datasets.
- Avoid excessive nested ScrollViews.
- Preserve scroll position during search, filtering, and updates where practical.

Tune virtualization empirically rather than applying arbitrary values globally.

## 7. Search and Filtering Performance

Audit all search and filter features.

Check:

- Debouncing where appropriate.
- Stale search requests.
- Repeated SQL queries.
- Repeated grouping and sorting.
- Unnecessary full-history processing.
- Search state synchronization.
- Filter state updates.
- Query cancellation or stale-result handling.

Requirements:

- Preserve SQLite-only Results search and filtering.
- Do not trigger API calls when users search or change filters.
- Preserve Collection search and tag-filter behavior.
- Preserve existing OR/AND filter semantics.
- Avoid recalculating derived values unnecessarily.
- Keep search responsive while typing.

## 8. Animation and Gesture Performance

Audit:

- Fun Pick bottom sheet.
- Reusable BottomSheet.
- ContextualActionSheet.
- Results filter TopSheet.
- Collection swipe actions.
- Row removal animations.
- Selection checkboxes.
- Navigation transitions.

Requirements:

- Avoid animations driven by excessive React state updates.
- Use the existing animation and gesture libraries appropriately.
- Keep gesture handling on the appropriate native/UI execution path where supported.
- Avoid conflicts between vertical scrolling and horizontal swiping.
- Preserve current snap points and interaction behavior.
- Ensure Android Back and safe-area behavior remain correct.

Do not replace existing animation libraries without evidence that they are a performance bottleneck.

## 9. Memory and Resource Management

Inspect:

- Event listeners.
- Subscriptions.
- Timers.
- Pending asynchronous operations.
- Navigation focus effects.
- Cached datasets.
- Large temporary arrays.
- Repeated object creation.
- Unreleased resources.

Prevent:

- Memory leaks.
- Duplicate subscriptions.
- Updates after a screen becomes inactive or unmounted.
- Unnecessary data retention.
- Repeated initialization.

Ensure cleanup is reliable when navigating between screens.

## 10. Application Startup and Dependencies

Review:

- Startup initialization.
- Unnecessary synchronous work.
- Database initialization timing.
- Large imports.
- Dependency usage.
- Asset loading.
- Unnecessary packages.
- Bundle size where measurable.

Improve startup without delaying critical application functionality.

Do not remove dependencies simply because they appear unused without checking dynamic imports and runtime usage.

Do not upgrade Expo or React Native as part of this task unless a verified compatibility or performance issue requires it.

## 11. Screen-by-Screen Performance Audit

Evaluate each major screen independently.

| Screen           | Performance focus                           |
| ---------------- | ------------------------------------------- |
| Dashboard / Home | Startup and navigation                      |
| Angle Board      | Grid rendering and selection                |
| Fun Pick         | Generation, filtering, and result rendering |
| Collection       | SQLite, Taggable, search, and bulk actions  |
| Favorites        | Filtering and list rendering                |
| Trash            | Large list handling                         |
| Results          | SQLite, pagination, search, and filtering   |
| Settings         | Lightweight rendering                       |
| JSON Editor      | Large text input and validation             |

Do not redesign screens or remove features to improve performance.

## 12. Testing and Regression Prevention

After optimization, verify:

- Existing functionality remains intact.
- SQLite data integrity is preserved.
- Leading zeros remain intact.
- Tag assignments and favorites remain correct.
- Results API pagination still works.
- Pull-to-refresh still works.
- Search and filters preserve existing semantics.
- Navigation and sheet behavior remain correct.
- Bulk operations remain transactional.
- No new memory leaks or duplicate subscriptions appear.

Run existing Jest tests and relevant lint/static checks.

Add focused regression tests only where needed.

Do not weaken or delete tests to make the suite pass.

## 13. Strict Project Constraints

- Expo SDK 58.
- JavaScript / ESM only.
- No TypeScript or `.tsx` files.
- npm only.
- Preserve Expo Router.
- Preserve Zustand.
- Local-first architecture.
- No backend or cloud services.
- No PanelUI.
- Avoid unnecessary dependencies.
- Do not migrate Board persistence.
- Do not rebuild Results API or database integration.
- Do not perform unrelated UI redesigns.

## 14. Implementation Strategy

Work in phases:

**Phase 1 – Audit**

- Inspect architecture.
- Profile major screens.
- Identify measurable bottlenecks.
- Record baseline findings.

**Phase 2 – Prioritize**
Classify findings:

- Critical: causes crashes, freezes, severe lag, or data problems.
- High: significantly affects frequent user interactions.
- Medium: causes noticeable but limited slowdowns.
- Low: minor or theoretical improvements.

**Phase 3 – Optimize**

- Fix critical and high-priority issues first.
- Make focused changes.
- Avoid broad rewrites.
- Preserve application behavior.

**Phase 4 – Verify**

- Run tests.
- Re-profile affected screens.
- Compare before-and-after measurements.
- Check Android release-build behavior where possible.

**Phase 5 – Report**
Provide:

- Performance baseline.
- Identified bottlenecks.
- Root cause of each significant issue.
- Files changed.
- Optimizations implemented.
- Before-and-after measurements.
- Test results.
- Remaining bottlenecks.
- Recommended next steps.

## Final Instruction

Do not optimize based on assumptions.

Measure first, identify the actual bottleneck, and implement the smallest effective improvement.

Prioritize real-world Android responsiveness, smooth scrolling, fast search, efficient SQLite operations, low memory usage, and stable application behavior.

**The goal is not simply cleaner code. The goal is a measurably faster and more reliable 3D Picker application.**
