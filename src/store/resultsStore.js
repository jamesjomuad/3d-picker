import { create } from 'zustand';

import {
  addManualResult,
  applyResultCorrection,
  deleteManualResult,
  getMatchingResultIds,
  getResultsPage,
  getResultsSnapshot,
  getResultsSyncState,
  getSearchFilteredPage,
  getSumFilteredPage,
  restoreOriginalResult,
  setDisplayLimit,
  SEARCH_RESULTS_PAGE_SIZE,
  updateManualResult,
} from '@/features/results/database/results-repository';
import { formatCombination } from '@/services/lottery-normalize';
import { combinationMatchesSearchQuery } from '@/utils/results-search';
import {
  RESULTS_DISPLAY_LIMIT_STEP,
  RESULTS_PAGE_SIZE,
} from '@/features/results/database/results-schema';
import {
  syncLoadOlder,
  syncRefresh,
} from '@/features/results/database/results-sync';
import { getMonthBounds, normalizeSelectedDays } from '@/utils/results-history';
import { normalizeCombinationTypes } from '@/utils/results-combination-type';
import { flushMatchNotification } from '@/store/collectionMatchStore';

/**
 * Draw results store
 * SQLite is read immediately, refresh runs behind the screen, and a failed
 * network or database write never removes results already cached on device.
 */

const FILTER_ALL = 'all';

let refreshController = null;
let olderController = null;
let refreshGeneration = 0;
let olderGeneration = 0;
let filterGeneration = 0;
const seenCursors = new Set();

function resultFilters(state, overrides = {}) {
  const date = overrides.date !== undefined
    ? overrides.date
    : state.dateFilter !== FILTER_ALL ? state.dateFilter : null;
  const month = overrides.month !== undefined
    ? overrides.month
    : state.monthFilter !== FILTER_ALL ? state.monthFilter : null;
  const searchQuery = overrides.searchQuery !== undefined
    ? overrides.searchQuery
    : state.searchQuery || null;
  const days = overrides.days !== undefined
    ? normalizeSelectedDays(overrides.days)
    : normalizeSelectedDays(state.selectedDays);
  const sumFilter = overrides.sumFilter !== undefined ? overrides.sumFilter : state.sumFilter;
  return { date, month, days, searchQuery, sumFilter };
}

function nextFilterGeneration() {
  filterGeneration += 1;
  const state = useResultsStore.getState();
  if ((state.sumFilter || state.searchQuery || state.monthFilter !== FILTER_ALL) && state.isLoadingMore) {
    useResultsStore.setState({ isLoadingMore: false });
  }
  return filterGeneration;
}

function rememberCursors(cursors) {
  if (!cursors || typeof cursors !== 'object') return;
  for (const cursor of Object.values(cursors)) {
    if (typeof cursor === 'string' && cursor) seenCursors.add(cursor);
  }
}

function messageForRefresh(result, hasCachedResults) {
  if (result?.reason === 'database') {
    return 'Could not save new results locally. Showing saved results.';
  }
  return hasCachedResults
    ? 'Could not refresh. Showing saved results.'
    : 'Could not reach draw results. Check your connection and try again.';
}

function messageForOlder(result) {
  if (result?.reason === 'database') {
    return 'Could not save older results locally. Saved results are unchanged.';
  }
  return 'Could not load older results. Saved results are unchanged.';
}

/**
 * Replaces one row in place after a manual correction.
 *
 * Scroll position and every active filter are preserved: only the affected
 * record and, when searching, its match membership change.
 */
function patchRecordLocally(state, updated) {
  const records = state.records.map((record) =>
    record.id === updated.id ? updated : record
  );

  let matchingIds = state.matchingIds;
  if (state.searchQuery) {
    const matches = combinationMatchesSearchQuery(
      formatCombination(updated.result),
      state.searchQuery
    );
    const ids = new Set(state.matchingIds);
    if (matches) ids.add(updated.id);
    else ids.delete(updated.id);
    matchingIds = [...ids];
  }

  return { records, matchingIds };
}

/** Cancel in-flight Results requests. Safe to call on blur, background or unmount. */
export function cancelResultsRequests() {
  refreshGeneration += 1;
  olderGeneration += 1;
  filterGeneration += 1;
  refreshController?.abort();
  olderController?.abort();
  refreshController = null;
  olderController = null;
  useResultsStore.setState({ isRefreshing: false, isLoadingMore: false });
}

/** Test helper: clears request guards between independent cases. */
export function resetResultsRequestStateForTests() {
  cancelResultsRequests();
  seenCursors.clear();
}

export const useResultsStore = create((set, get) => ({
  /** @type {Object[]} Draw records for the active date filter, newest first */
  records: [],

  /** @type {string[]} Cached draw dates for the active filters, newest first */
  drawDates: [],

  /** @type {string[]} Cached month keys for search, newest first */
  drawMonths: [],

  /** @type {string} Active date filter or 'all' */
  dateFilter: FILTER_ALL,

  /** @type {string|string[]} Active months or 'all' */
  monthFilter: FILTER_ALL,

  /** @type {number[]} Selected calendar days, from 1 to 31 */
  selectedDays: [],

  /** @type {string} Active cached-results search query */
  searchQuery: '',

  searchCursor: null,
  searchHasMore: false,

  sumFilter: null,
  sumCursor: null,
  sumHasMore: false,
  combinationTypes: [],

  /** @type {string[]} IDs of rows matching the active digit search */
  matchingIds: [],

  /** @type {boolean} Whether SQLite has been read */
  isLoaded: false,

  /** @type {boolean} Whether a first-page refresh is running */
  isRefreshing: false,

  /** @type {boolean} Whether an older page is loading */
  isLoadingMore: false,

  /** @type {boolean} Whether older history remains */
  hasMore: false,

  /** @type {string|null} First active cursor, kept for compatibility */
  nextCursor: null,

  /** @type {string[]} Discovered active 3D Lotto game codes */
  gameCodes: [],

  /** @type {Object<string,string>} Per-game cursors for the next history page */
  historyCursors: {},

  /** @type {number} Number of newest cached rows shown by the Results screen */
  displayLimit: RESULTS_PAGE_SIZE,

  /** @type {string|null} ISO time of the last successful refresh */
  lastSyncAt: null,

  /** @type {number} Total cached rows, independent of the active page */
  totalCount: 0,

  /** @type {string|null} Subtle message shown over cached results on refresh failure */
  error: null,

  /** @type {string|null} Message shown in the list footer on pagination failure */
  olderError: null,

  /** @type {boolean} Whether the last older page had no records but more pages remain */
  emptyOlderPage: false,

  /**
   * Reads the cached results from SQLite. Idempotent.
   * @returns {Promise<void>}
   */
  load: async () => {
    if (get().isLoaded) return;
    try {
      const snapshot = await getResultsSnapshot();
      seenCursors.clear();
      rememberCursors(snapshot.historyCursors);
      set({
        ...snapshot,
        matchingIds: snapshot.matchingIds ?? [],
        drawMonths: snapshot.drawMonths ?? [],
        displayLimit: snapshot.displayLimit ?? get().displayLimit,
        dateFilter: FILTER_ALL,
        monthFilter: FILTER_ALL,
        selectedDays: [],
        searchQuery: '',
        searchCursor: null,
        searchHasMore: false,
        sumFilter: null,
        sumCursor: null,
        sumHasMore: false,
        combinationTypes: [],
        isLoaded: true,
      });
    } catch (error) {
      console.warn('Failed to load draw results from SQLite:', error);
      set({ isLoaded: true });
    }
  },

  /**
   * Returns Results to an empty, fully reset state after local data is wiped.
   * Cancels in-flight work and clears every module-level request guard.
   */
  reset: () => {
    cancelResultsRequests();
    seenCursors.clear();
    set({
      records: [],
      drawDates: [],
      drawMonths: [],
      dateFilter: FILTER_ALL,
      monthFilter: FILTER_ALL,
      selectedDays: [],
      searchQuery: '',
      searchCursor: null,
      searchHasMore: false,
      sumFilter: null,
      sumCursor: null,
      sumHasMore: false,
      combinationTypes: [],
      matchingIds: [],
      isLoaded: true,
      isRefreshing: false,
      isLoadingMore: false,
      hasMore: false,
      nextCursor: null,
      gameCodes: [],
      historyCursors: {},
      displayLimit: RESULTS_PAGE_SIZE,
      lastSyncAt: null,
      totalCount: 0,
      error: null,
      olderError: null,
      emptyOlderPage: false,
    });
  },

  /**
   * Switches the date filter using a targeted SQLite query.
   * @param {string} nextFilter
   * @returns {Promise<void>}
   */
  setDateFilter: async (nextFilter) => {
    const dateFilter = typeof nextFilter === 'string' && nextFilter
      ? nextFilter
      : FILTER_ALL;
    const generation = nextFilterGeneration();
    const isCurrent = () => generation === filterGeneration;
    set({
      dateFilter, error: null, olderError: null, emptyOlderPage: false,
      searchCursor: null, searchHasMore: false,
      ...(get().sumFilter ? { sumCursor: null, sumHasMore: false } : {}),
    });

    try {
      if (get().sumFilter) {
        await get()._loadSumPage({ generation });
        return;
      }
      if (get().searchQuery) {
        const snapshot = await getResultsSnapshot(resultFilters(get()));
        if (!isCurrent()) return;
        set({ ...snapshot });
        return;
      }
      const filters = resultFilters(get(), {
        date: dateFilter === FILTER_ALL ? null : dateFilter,
      });
      const [records, matchingIds] = await Promise.all([
        getResultsPage({
          date: filters.date,
          month: filters.month,
          days: filters.days,
          limit: RESULTS_PAGE_SIZE,
        }),
        getMatchingResultIds(filters.searchQuery, {
          date: filters.date,
          month: filters.month,
          days: filters.days,
        }),
      ]);
      if (!isCurrent()) return;
      set({ records, matchingIds });
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('Failed to filter saved draw results:', error);
      set({ error: 'Could not filter saved results.' });
    }
  },

  /**
   * Switches the month filter and reloads that month's cached dates.
   * @param {string|string[]} nextFilter
   * @returns {Promise<void>}
   */
  setMonthFilter: async (nextFilter) => {
    const candidate = Array.isArray(nextFilter)
      ? [...new Set(nextFilter)].sort().reverse()
      : typeof nextFilter === 'string' ? nextFilter : FILTER_ALL;
    const isValidMonth = Array.isArray(candidate)
      ? candidate.every((month) => Boolean(getMonthBounds(month)))
      : candidate === FILTER_ALL || Boolean(getMonthBounds(candidate));
    const monthFilter = isValidMonth && (!Array.isArray(candidate) || candidate.length)
      ? candidate : FILTER_ALL;
    const generation = nextFilterGeneration();
    const isCurrent = () => generation === filterGeneration;
    set({
      monthFilter,
      dateFilter: FILTER_ALL,
      error: null,
      olderError: null,
      emptyOlderPage: false,
      searchCursor: null,
      searchHasMore: false,
      ...(get().sumFilter ? { sumCursor: null, sumHasMore: false } : {}),
    });

    // An invalid month is a reset, not a new query. Stale records stay visible
    // until the caller explicitly reloads or applies another valid filter.
    if (!isValidMonth) return;

    try {
      if (get().sumFilter) {
        await get()._loadSumPage({ generation });
        return;
      }
      const snapshot = await getResultsSnapshot(resultFilters(get(), {
        date: null,
        month: monthFilter === FILTER_ALL ? null : monthFilter,
      }));
      if (!isCurrent()) return;
      set({
        records: snapshot.records ?? [],
        drawDates: snapshot.drawDates ?? [],
        drawMonths: snapshot.drawMonths ?? get().drawMonths,
        matchingIds: snapshot.matchingIds ?? [],
        searchCursor: snapshot.searchCursor ?? null,
        searchHasMore: snapshot.searchHasMore ?? false,
        totalCount: snapshot.totalCount ?? get().totalCount,
      });
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('Failed to filter saved draw results by month:', error);
      set({ error: 'Could not filter saved results.' });
    }
  },

  /**
   * Switches the calendar-day filter without clearing month or search.
   * An exact date is cleared because day results span multiple months.
   * @param {number[]} nextDays
   * @returns {Promise<void>}
   */
  setDayFilter: async (nextDays) => {
    const selectedDays = normalizeSelectedDays(nextDays);
    const generation = nextFilterGeneration();
    const isCurrent = () => generation === filterGeneration;
    set({
      dateFilter: FILTER_ALL,
      selectedDays,
      error: null,
      olderError: null,
      emptyOlderPage: false,
      searchCursor: null,
      searchHasMore: false,
      ...(get().sumFilter ? { sumCursor: null, sumHasMore: false } : {}),
    });

    try {
      if (get().sumFilter) {
        await get()._loadSumPage({ generation });
        return;
      }
      const snapshot = await getResultsSnapshot(resultFilters(get(), {
        date: null,
        days: selectedDays,
      }));
      if (!isCurrent()) return;
      set({
        records: snapshot.records ?? [],
        drawDates: snapshot.drawDates ?? [],
        drawMonths: snapshot.drawMonths ?? get().drawMonths,
        matchingIds: snapshot.matchingIds ?? [],
        searchCursor: snapshot.searchCursor ?? null,
        searchHasMore: snapshot.searchHasMore ?? false,
        totalCount: snapshot.totalCount ?? get().totalCount,
      });
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('Failed to filter saved draw results by day:', error);
      set({ error: 'Could not filter saved results.' });
    }
  },

  /**
   * Searches cached draw results without changing the stored page.
   * @param {string} nextQuery
   * @returns {Promise<void>}
   */
  setSearchQuery: async (nextQuery) => {
    const searchQuery = typeof nextQuery === 'string' ? nextQuery.trim() : '';
    const generation = nextFilterGeneration();
    const isCurrent = () => generation === filterGeneration;
    set({
      searchQuery, searchCursor: null, searchHasMore: false,
      error: null, olderError: null, emptyOlderPage: false,
      ...(get().sumFilter ? { sumCursor: null, sumHasMore: false } : {}),
    });

    try {
      if (get().sumFilter) {
        await get()._loadSumPage({ generation });
        return;
      }
      const snapshot = await getResultsSnapshot(resultFilters(get(), {
        searchQuery: searchQuery || null,
      }));
      if (!isCurrent()) return;
      set({
        records: snapshot.records ?? [],
        drawDates: snapshot.drawDates ?? [],
        drawMonths: snapshot.drawMonths ?? get().drawMonths,
        matchingIds: snapshot.matchingIds ?? [],
        searchCursor: snapshot.searchCursor ?? null,
        searchHasMore: snapshot.searchHasMore ?? false,
        totalCount: snapshot.totalCount ?? get().totalCount,
      });
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('Failed to search saved draw results:', error);
      set({ error: 'Could not search saved results.' });
    }
  },

  setSumFilter: async (sumFilter) => {
    const generation = nextFilterGeneration();
    set({
      sumFilter, sumCursor: null, sumHasMore: false, searchCursor: null, searchHasMore: false,
      error: null, olderError: null, emptyOlderPage: false,
    });
    try {
      if (sumFilter) {
        await get()._loadSumPage({ generation });
      } else {
        const snapshot = await getResultsSnapshot(resultFilters(get()));
        if (generation !== filterGeneration) return;
        set({ ...snapshot, matchingIds: snapshot.matchingIds ?? [] });
      }
    } catch (error) {
      if (generation !== filterGeneration) return;
      console.warn('Failed to filter saved draw results by sum:', error);
      set({ error: 'Could not filter saved results by sum.' });
    }
  },

  /** Applies the Results sheet filters together without changing search or API cursors. */
  applyFilters: async ({ dateFilter, monthFilter, selectedDays, sumFilter, combinationTypes = [] }) => {
    const generation = nextFilterGeneration();
    const stateBeforeApply = get();
    set({
      dateFilter,
      monthFilter,
      selectedDays: normalizeSelectedDays(selectedDays),
      sumFilter,
      combinationTypes: normalizeCombinationTypes(combinationTypes),
      sumCursor: null,
      sumHasMore: false,
      searchCursor: null,
      searchHasMore: false,
      error: null,
      olderError: null,
      emptyOlderPage: false,
    });
    const hadDatabaseFilters = stateBeforeApply.dateFilter !== FILTER_ALL
      || stateBeforeApply.monthFilter !== FILTER_ALL
      || stateBeforeApply.selectedDays.length > 0
      || Boolean(stateBeforeApply.sumFilter);
    const hasDatabaseFilters = dateFilter !== FILTER_ALL
      || monthFilter !== FILTER_ALL
      || normalizeSelectedDays(selectedDays).length > 0
      || Boolean(sumFilter)
      || hadDatabaseFilters
      || Boolean(stateBeforeApply.searchQuery);
    if (!hasDatabaseFilters) return;
    try {
      if (sumFilter) {
        await get()._loadSumPage({ generation });
      } else {
        const snapshot = await getResultsSnapshot(resultFilters(get()));
        if (generation !== filterGeneration) return;
        set({ ...snapshot, matchingIds: snapshot.matchingIds ?? [] });
      }
    } catch (error) {
      if (generation !== filterGeneration) return;
      console.warn('Failed to apply saved draw result filters:', error);
      set({ error: 'Could not filter saved results.' });
    }
  },

  _loadSumPage: async ({ generation = filterGeneration, append = false, limit } = {}) => {
    const state = get();
    const page = await getSumFilteredPage({
      ...resultFilters(state),
      before: append ? state.sumCursor : null,
      limit,
    });
    if (generation !== filterGeneration) return;
    set({
      records: append ? [...state.records, ...page.records] : page.records,
      drawDates: append ? [...state.drawDates, ...page.dates] : page.dates,
      matchingIds: append ? [...state.matchingIds, ...page.matchingIds] : page.matchingIds,
      sumCursor: page.cursor,
      sumHasMore: page.hasMore,
    });
  },

  /** Clears date, month and search filters in one SQLite read. */
  clearFilters: async () => {
    const generation = nextFilterGeneration();
    const isCurrent = () => generation === filterGeneration;
    set({
      dateFilter: FILTER_ALL,
      monthFilter: FILTER_ALL,
      selectedDays: [],
      searchQuery: '',
      searchCursor: null,
      searchHasMore: false,
      sumFilter: null,
      sumCursor: null,
      sumHasMore: false,
      combinationTypes: [],
      matchingIds: [],
      error: null,
      olderError: null,
      emptyOlderPage: false,
    });

    try {
      const snapshot = await getResultsSnapshot();
      if (!isCurrent()) return;
      set({
        ...snapshot,
        matchingIds: snapshot.matchingIds ?? [],
        displayLimit: snapshot.displayLimit ?? get().displayLimit,
      });
    } catch (error) {
      if (!isCurrent()) return;
      console.warn('Failed to clear saved draw result filters:', error);
      set({ error: 'Could not clear saved result filters.' });
    }
  },

  /**
   * Reloads the active page from SQLite after a successful write.
   * @param {Object} updates
   * @returns {Promise<void>}
   */
  _reload: async (updates = {}, { skipLegacyImport = false } = {}) => {
    if (get().sumFilter) {
      const generation = nextFilterGeneration();
      const [, syncState] = await Promise.all([
        get()._loadSumPage({ generation, limit: get().drawDates.length }),
        getResultsSyncState(),
      ]);
      set({ ...syncState, ...updates });
      flushMatchNotification();
      return;
    }
    const state = get();
    const generation = filterGeneration;
    const matchingIds = new Set(state.matchingIds);
    const loadedSearchDates = new Set(
      state.records.filter((record) => matchingIds.has(record.id)).map((record) => record.drawDate)
    ).size;
    const snapshot = await getResultsSnapshot({
      ...resultFilters(state),
      ...(state.searchQuery ? { searchLimit: Math.max(SEARCH_RESULTS_PAGE_SIZE, loadedSearchDates) } : {}),
      skipLegacyImport,
    });
    if (generation !== filterGeneration) {
      set({
        ...(updates.isRefreshing === false ? { isRefreshing: false } : {}),
        ...(updates.isLoadingMore === false ? { isLoadingMore: false } : {}),
      });
      flushMatchNotification();
      return;
    }
    set({
      ...snapshot,
      matchingIds: snapshot.matchingIds ?? [],
      drawMonths: snapshot.drawMonths ?? get().drawMonths,
      displayLimit: snapshot.displayLimit ?? get().displayLimit,
      ...updates,
    });
    // Release any queued Collection match toast only after the reload succeeded.
    flushMatchNotification();
  },

  /**
   * Refreshes latest results, persists them, then reloads from SQLite.
   * Manual refreshes may bypass the schedule before its next window.
   * @returns {Promise<{ success: boolean }>}
   */
  refresh: async ({ force = false } = {}) => {
    const { isRefreshing, isLoadingMore, error: previousError } = get();
    if (isRefreshing || isLoadingMore) return { success: false };

    const generation = refreshGeneration + 1;
    refreshGeneration = generation;
    const controller = new AbortController();
    refreshController = controller;
    const isCurrent = () => generation === refreshGeneration;

    set({ isRefreshing: true, error: null });

    let result;
    try {
      result = await syncRefresh({
        gameCodes: get().gameCodes,
        historyCursors: get().historyCursors,
        hasMore: get().hasMore,
        displayLimit: get().displayLimit,
        ...(force ? { force: true } : {}),
        signal: controller.signal,
      });
    } catch (error) {
      if (!isCurrent()) return { success: false };
      console.warn('Unexpected draw results refresh failure:', error);
      result = { success: false, reason: 'network' };
    } finally {
      if (refreshController === controller) refreshController = null;
    }

    if (!isCurrent() || result?.reason === 'aborted') {
      if (isCurrent()) set({ isRefreshing: false });
      return { success: false };
    }

    if (result?.success && result.cached) {
      set({ isRefreshing: false, error: previousError });
      return { success: true, cached: true };
    }

    if (!result.success) {
      const hasCachedResults = get().records.length > 0 || get().drawDates.length > 0;
      set({
        isRefreshing: false,
        error: messageForRefresh(result, hasCachedResults),
      });
      return { success: false };
    }

    rememberCursors(result.historyCursors);

    try {
      await get()._reload({
        isRefreshing: false,
        error: result.historyRecovery?.success === false
          ? 'Latest results updated, but older history could not be recovered.'
          : null,
      });
    } catch (error) {
      if (!isCurrent()) return { success: false };
      console.warn('Failed to reload draw results from SQLite:', error);
      set({
        isRefreshing: false,
        error: 'Saved results are ready, but the local database could not be read.',
      });
    }

    return { success: true };
  },

  /**
   * Loads the next older history page, persists it, then reloads from SQLite.
   * Existing records and cursors stay untouched on failure.
   * @returns {Promise<{ success: boolean }>}
   */
  loadOlder: async () => {
    const {
      isLoadingMore,
      isRefreshing,
      dateFilter,
      monthFilter,
      selectedDays,
      searchQuery,
      sumFilter,
      hasMore,
      historyCursors,
      gameCodes,
      displayLimit,
    } = get();
    if (
      isLoadingMore
      || isRefreshing
      || dateFilter !== FILTER_ALL
      || monthFilter !== FILTER_ALL
      || selectedDays.length > 0
      || searchQuery
      || sumFilter
      || !hasMore
    ) {
      return { success: false };
    }

    const generation = olderGeneration + 1;
    olderGeneration = generation;
    const controller = new AbortController();
    olderController = controller;
    const isCurrent = () => generation === olderGeneration;

    set({ isLoadingMore: true, olderError: null, emptyOlderPage: false });

    let result;
    try {
      result = await syncLoadOlder({
        gameCodes,
        historyCursors,
        displayLimit,
        seenCursors,
        signal: controller.signal,
      });
    } catch (error) {
      if (!isCurrent()) return { success: false };
      console.warn('Unexpected older results failure:', error);
      result = { success: false, reason: 'network' };
    } finally {
      if (olderController === controller) olderController = null;
    }

    if (!isCurrent() || result?.reason === 'aborted') {
      if (isCurrent()) set({ isLoadingMore: false });
      return { success: false };
    }

    if (!result.success) {
      set({
        isLoadingMore: false,
        olderError: messageForOlder(result),
      });
      return { success: false };
    }

    rememberCursors(result.historyCursors);

    try {
      await get()._reload({
        isLoadingMore: false,
        olderError: result.reason === 'partial'
          ? 'Some older results could not load. Saved results are unchanged.'
          : null,
        emptyOlderPage: result.persistedCount === 0 && result.hasMore === true,
      });
    } catch (error) {
      if (!isCurrent()) return { success: false };
      console.warn('Failed to reload older draw results from SQLite:', error);
      set({
        isLoadingMore: false,
        olderError: 'Saved results are ready, but the local database could not be read.',
      });
    }

    return { success: true };
  },

  _showCorrectedRecord: async (updated) => {
    if (!get().sumFilter) {
      set({ ...patchRecordLocally(get(), updated), error: null });
      return;
    }
    try {
      const generation = nextFilterGeneration();
      await get()._loadSumPage({ generation, limit: get().drawDates.length });
      set({ error: null });
    } catch (error) {
      console.warn('Failed to reload filtered results after correction:', error);
      set({
        ...patchRecordLocally(get(), updated),
        error: 'Combination saved, but filtered results could not be reloaded.',
      });
    }
  },

  _reloadAfterManualChange: async () => {
    try {
      await get()._reload({ error: null, olderError: null });
    } catch (error) {
      console.warn('Manual result saved, but the Results list could not be refreshed:', error);
      set({ error: 'Result saved, but the Results list could not be refreshed.' });
    }
  },

  addManualResult: async (input) => {
    let record;
    try {
      record = await addManualResult(input);
    } catch (error) {
      if (error?.code === 'DRAW_EXISTS') {
        return {
          success: false,
          reason: 'duplicate',
          record: error.record,
          error: error.message,
        };
      }
      if (error?.code !== 'INVALID_MANUAL_RESULT') {
        console.warn('Failed to add a manual draw result:', error);
      }
      return { success: false, error: error?.message ?? 'Could not add the result.' };
    }
    await get()._reloadAfterManualChange();
    return { success: true, record };
  },

  updateManualResult: async (input) => {
    let record;
    try {
      record = await updateManualResult(input);
    } catch (error) {
      if (error?.code === 'DRAW_EXISTS') {
        return {
          success: false,
          reason: 'duplicate',
          record: error.record,
          error: error.message,
        };
      }
      if (error?.code !== 'INVALID_MANUAL_RESULT') {
        console.warn('Failed to update a manual draw result:', error);
      }
      return { success: false, error: error?.message ?? 'Could not update the result.' };
    }
    await get()._reloadAfterManualChange();
    return { success: true, record };
  },

  deleteManualResult: async (id) => {
    let record;
    try {
      record = await deleteManualResult(id);
    } catch (error) {
      console.warn('Failed to delete a manual draw result:', error);
      return { success: false, error: 'Could not delete the manual result.' };
    }
    await get()._reloadAfterManualChange();
    return { success: true, record };
  },

  /**
   * Saves a manual correction and updates the filtered page.
   * @param {{ id: string, correctedDigits: string }} correction
   * @returns {Promise<{ success: boolean, record?: Object }>}
   */
  applyCorrection: async ({ id, correctedDigits }) => {
    try {
      const updated = await applyResultCorrection({ id, correctedDigits });
      await get()._showCorrectedRecord(updated);
      return { success: true, record: updated };
    } catch (error) {
      console.warn('Failed to save the corrected draw result:', error);
      set({ error: 'Could not save the corrected combination.' });
      return { success: false, error: 'Could not save the corrected combination.' };
    }
  },

  /**
   * Clears a manual correction and shows the latest API combination.
   * @param {string} id
   * @returns {Promise<{ success: boolean, record?: Object }>}
   */
  restoreOriginal: async (id) => {
    try {
      const updated = await restoreOriginalResult(id);
      await get()._showCorrectedRecord(updated);
      return { success: true, record: updated };
    } catch (error) {
      console.warn('Failed to restore the original draw result:', error);
      set({ error: 'Could not restore the original combination.' });
      return { success: false, error: 'Could not restore the original combination.' };
    }
  },

  /**
   * Reveals more cached rows without requesting additional API history.
   * Only the bounded SQLite snapshot is reloaded.
   * @returns {Promise<{ success: boolean }>}
   */
  showMoreLocal: async () => {
    const {
      isLoaded,
      isLoadingMore,
      isRefreshing,
      dateFilter,
      monthFilter,
      selectedDays,
      searchQuery,
      searchCursor,
      searchHasMore,
      sumFilter,
      records,
      totalCount,
      displayLimit,
    } = get();
    if (sumFilter) {
      if (isLoadingMore || isRefreshing || !get().sumHasMore) return { success: false };
      const generation = filterGeneration;
      set({ isLoadingMore: true, olderError: null });
      try {
        await get()._loadSumPage({ generation, append: true });
        if (generation === filterGeneration) set({ isLoadingMore: false });
        return { success: true };
      } catch (error) {
        if (generation === filterGeneration) {
          console.warn('Failed to load more filtered results:', error);
          set({ isLoadingMore: false, olderError: 'Could not load more saved results.' });
        }
        return { success: false };
      }
    }
    if (searchQuery) {
      if (!isLoaded || isLoadingMore || isRefreshing || !searchHasMore || !searchCursor) {
        return { success: false };
      }
      const generation = filterGeneration;
      set({ isLoadingMore: true, olderError: null });
      try {
        const page = await getSearchFilteredPage({
          ...resultFilters(get()),
          before: searchCursor,
        });
        if (generation !== filterGeneration) return { success: false };
        const state = get();
        const byId = new Map(state.records.map((record) => [record.id, record]));
        for (const record of page.records) byId.set(record.id, record);
        const nextRecords = [...byId.values()].sort(
          (a, b) => String(b.drawDate ?? '').localeCompare(String(a.drawDate ?? ''))
            || String(b.id).localeCompare(String(a.id))
        );
        set({
          records: nextRecords,
          matchingIds: [...new Set([...state.matchingIds, ...page.matchingIds])],
          searchCursor: page.cursor,
          searchHasMore: page.hasMore,
          isLoadingMore: false,
        });
        return { success: true };
      } catch (error) {
        if (generation === filterGeneration) {
          console.warn('Failed to load more search results:', error);
          set({ isLoadingMore: false, olderError: 'Could not load more saved results.' });
        }
        return { success: false };
      }
    }
    if (monthFilter !== FILTER_ALL) {
      if (!isLoaded || isLoadingMore || isRefreshing || records.length >= totalCount) {
        return { success: false };
      }
      const generation = filterGeneration;
      set({ isLoadingMore: true, olderError: null, emptyOlderPage: false });
      try {
        const snapshot = await getResultsSnapshot({
          ...resultFilters(get()),
          limit: Math.max(displayLimit, records.length) + RESULTS_DISPLAY_LIMIT_STEP,
        });
        if (generation !== filterGeneration) return { success: false };
        set({ ...snapshot, isLoadingMore: false });
        return { success: true };
      } catch (error) {
        if (generation === filterGeneration) {
          console.warn('Failed to reveal more filtered draw results:', error);
          set({ isLoadingMore: false, olderError: 'Could not load more saved results.' });
        }
        return { success: false };
      }
    }
    if (
      !isLoaded
      || isLoadingMore
      || isRefreshing
      || dateFilter !== FILTER_ALL
      || monthFilter !== FILTER_ALL
      || selectedDays.length > 0
      || searchQuery
      || records.length >= totalCount
    ) {
      return { success: false };
    }

    const generation = olderGeneration + 1;
    olderGeneration = generation;
    const isCurrent = () => generation === olderGeneration;

    set({ isLoadingMore: true, olderError: null, emptyOlderPage: false });

    try {
      const ceiling = Math.ceil(totalCount / RESULTS_DISPLAY_LIMIT_STEP)
        * RESULTS_DISPLAY_LIMIT_STEP;
      const nextLimit = Math.min(
        displayLimit + RESULTS_DISPLAY_LIMIT_STEP,
        ceiling
      );
      const savedLimit = await setDisplayLimit(nextLimit);
      if (!isCurrent()) return { success: false };

      const snapshot = await getResultsSnapshot();
      if (!isCurrent()) return { success: false };

      set({
        ...snapshot,
        displayLimit: snapshot.displayLimit ?? savedLimit,
        isLoadingMore: false,
        olderError: null,
        emptyOlderPage: false,
      });
      return { success: true };
    } catch (error) {
      if (!isCurrent()) return { success: false };
      console.warn('Failed to reveal more saved draw results:', error);
      set({
        isLoadingMore: false,
        olderError: 'Could not load more saved results.',
      });
      return { success: false };
    }
  },
}));
