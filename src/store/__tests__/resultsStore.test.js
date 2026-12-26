import {
  addManualResult as addManualResultRepository,
  applyResultCorrection,
  deleteManualResult as deleteManualResultRepository,
  getMatchingResultIds,
  getResultsPage,
  getResultsSnapshot,
  getResultsSyncState,
  getSearchFilteredPage,
  getSumFilteredPage,
  restoreOriginalResult,
  setDisplayLimit,
  updateManualResult as updateManualResultRepository,
} from '@/features/results/database/results-repository';
import {
  syncLoadOlder,
  syncRefresh,
} from '@/features/results/database/results-sync';
import {
  cancelResultsRequests,
  resetResultsRequestStateForTests,
  useResultsStore,
} from '@/store/resultsStore';

jest.mock('@/features/results/database/results-repository', () => ({
  addManualResult: jest.fn(),
  applyResultCorrection: jest.fn(),
  deleteManualResult: jest.fn(),
  getMatchingResultIds: jest.fn(),
  getResultsPage: jest.fn(),
  getResultsSnapshot: jest.fn(),
  getResultsSyncState: jest.fn(),
  getSearchFilteredPage: jest.fn(),
  SEARCH_RESULTS_PAGE_SIZE: 50,
  getSumFilteredPage: jest.fn(),
  restoreOriginalResult: jest.fn(),
  setDisplayLimit: jest.fn(),
  updateManualResult: jest.fn(),
}));

jest.mock('@/features/results/database/results-sync', () => ({
  syncRefresh: jest.fn(),
  syncLoadOlder: jest.fn(),
}));

const record = (sourceId, drawDate) => ({
  id: `v2-${sourceId}`,
  sourceId,
  drawDate,
  gameCode: '3d_lotto_2pm',
  result: ['0', '3', '7'],
  sources: ['history'],
  conflictSnapshots: [],
});

const snapshot = {
  records: [record('1', '2026-11-27')],
  drawDates: ['2026-11-27'],
  drawMonths: ['2026-11'],
  matchingIds: ['v2-1'],
  totalCount: 1,
  gameCodes: ['3d_lotto_2pm'],
  historyCursors: { '3d_lotto_2pm': 'cursor-1' },
  nextCursor: 'cursor-1',
  displayLimit: 400,
  hasMore: true,
  lastSyncAt: '2026-11-27T07:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  resetResultsRequestStateForTests();
  useResultsStore.setState({
    records: [],
    drawDates: [],
    drawMonths: [],
    dateFilter: 'all',
    monthFilter: 'all',
    selectedDays: [],
    searchQuery: '',
    searchCursor: null,
    searchHasMore: false,
    sumFilter: null,
    sumCursor: null,
    sumHasMore: false,
    combinationTypes: [],
    matchingIds: [],
    isLoaded: false,
    isRefreshing: false,
    isLoadingMore: false,
    hasMore: false,
    nextCursor: null,
    gameCodes: [],
    historyCursors: {},
    displayLimit: 200,
    lastSyncAt: null,
    totalCount: 0,
    error: null,
    olderError: null,
    emptyOlderPage: false,
  });

  getResultsSnapshot.mockResolvedValue(snapshot);
  getResultsSyncState.mockResolvedValue({
    drawMonths: snapshot.drawMonths,
    gameCodes: snapshot.gameCodes,
    historyCursors: snapshot.historyCursors,
    nextCursor: snapshot.nextCursor,
    displayLimit: snapshot.displayLimit,
    hasMore: snapshot.hasMore,
    lastSyncAt: snapshot.lastSyncAt,
  });
  getSumFilteredPage.mockResolvedValue({
    records: snapshot.records,
    dates: snapshot.drawDates,
    matchingIds: snapshot.matchingIds,
    cursor: '2026-11-27',
    hasMore: true,
  });
  getResultsPage.mockResolvedValue(snapshot.records);
  getMatchingResultIds.mockResolvedValue(snapshot.matchingIds);
  setDisplayLimit.mockResolvedValue(400);
  syncRefresh.mockResolvedValue({ success: true, reason: null });
  syncLoadOlder.mockResolvedValue({ success: true, reason: null });
});

describe('useResultsStore combination type filters', () => {
  it('applies combination types to the loaded state without another local snapshot query', async () => {
    useResultsStore.setState({ records: snapshot.records, isLoaded: true });

    await useResultsStore.getState().applyFilters({
      dateFilter: 'all',
      monthFilter: 'all',
      selectedDays: [],
      sumFilter: null,
      combinationTypes: ['zeros', 'doubles'],
    });

    expect(useResultsStore.getState().combinationTypes).toEqual(['zeros', 'doubles']);
    expect(useResultsStore.getState().records).toEqual(snapshot.records);
    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(getSumFilteredPage).not.toHaveBeenCalled();
  });
});

describe('useResultsStore sum filters', () => {
  const sumFilter = { target: 'draw', values: [7], label: '7' };

  it('applies and clears sheet filters in one local query while preserving search and API cursors', async () => {
    useResultsStore.setState({ searchQuery: '007', historyCursors: { game: 'cursor' } });
    await useResultsStore.getState().applyFilters({
      dateFilter: 'all', monthFilter: '2026-11', selectedDays: [27], sumFilter,
    });
    expect(getSumFilteredPage).toHaveBeenCalledTimes(1);
    expect(getSumFilteredPage).toHaveBeenCalledWith(expect.objectContaining({
      month: '2026-11', days: [27], searchQuery: '007', sumFilter, before: null,
    }));
    await useResultsStore.getState().applyFilters({
      dateFilter: 'all', monthFilter: 'all', selectedDays: [], sumFilter: null,
    });
    expect(getResultsSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      month: null, days: [], searchQuery: '007', sumFilter: null,
    }));
    expect(useResultsStore.getState().searchQuery).toBe('007');
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  describe('useResultsStore manual results', () => {
    const manualRecord = {
      ...record('manual-1', '2026-11-27'),
      isManuallyEntered: true,
      result: ['0', '0', '7'],
    };
    const input = { drawDate: '2026-11-27', slot: '2PM', result: '007' };

    it('adds a manual result and reloads the active filtered page', async () => {
      useResultsStore.setState({ monthFilter: '2026-11', searchQuery: '007' });
      addManualResultRepository.mockResolvedValue(manualRecord);

      await expect(useResultsStore.getState().addManualResult(input)).resolves.toEqual({
        success: true,
        record: manualRecord,
      });

      expect(addManualResultRepository).toHaveBeenCalledWith(input);
      expect(getResultsSnapshot).toHaveBeenCalledWith(expect.objectContaining({
        month: '2026-11',
        searchQuery: '007',
      }));
      expect(useResultsStore.getState().records).toEqual(snapshot.records);
    });

    it('returns a duplicate without refreshing the Results page', async () => {
      const duplicateError = new Error('Already exists');
      duplicateError.code = 'DRAW_EXISTS';
      duplicateError.record = manualRecord;
      addManualResultRepository.mockRejectedValue(duplicateError);

      await expect(useResultsStore.getState().addManualResult(input)).resolves.toMatchObject({
        success: false,
        reason: 'duplicate',
        record: manualRecord,
      });
      expect(getResultsSnapshot).not.toHaveBeenCalled();
    });

    it('updates and deletes only through their manual repository operations', async () => {
      updateManualResultRepository.mockResolvedValue(manualRecord);
      deleteManualResultRepository.mockResolvedValue(manualRecord);

      await expect(useResultsStore.getState().updateManualResult({
        id: manualRecord.id,
        ...input,
      })).resolves.toMatchObject({ success: true, record: manualRecord });
      await expect(useResultsStore.getState().deleteManualResult(manualRecord.id))
        .resolves.toMatchObject({ success: true, record: manualRecord });

      expect(updateManualResultRepository).toHaveBeenCalledWith({
        id: manualRecord.id,
        ...input,
      });
      expect(deleteManualResultRepository).toHaveBeenCalledWith(manualRecord.id);
      expect(getResultsSnapshot).toHaveBeenCalledTimes(2);
    });
  });

  it('combines filters, resets local pagination and never invokes sync', async () => {
    useResultsStore.setState({
      isLoaded: true, monthFilter: '2026-11', selectedDays: [27], searchQuery: '007',
      emptyOlderPage: true,
    });
    await useResultsStore.getState().setSumFilter(sumFilter);
    expect(useResultsStore.getState().emptyOlderPage).toBe(false);
    expect(getSumFilteredPage).toHaveBeenLastCalledWith(expect.objectContaining({
      month: '2026-11', days: [27], searchQuery: '007', sumFilter, before: null,
    }));
    await useResultsStore.getState().showMoreLocal();
    expect(getSumFilteredPage).toHaveBeenLastCalledWith(expect.objectContaining({
      before: '2026-11-27',
    }));
    await useResultsStore.getState().setDayFilter([15]);
    expect(getSumFilteredPage).toHaveBeenLastCalledWith(expect.objectContaining({
      days: [15], before: null,
    }));
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('clears only the sum filter and keeps other filters', async () => {
    useResultsStore.setState({ sumFilter, monthFilter: '2026-11', searchQuery: '007' });
    await useResultsStore.getState().setSumFilter(null);
    expect(getResultsSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      month: '2026-11', searchQuery: '007', sumFilter: null,
    }));
    expect(useResultsStore.getState()).toMatchObject({
      sumFilter: null, monthFilter: '2026-11', searchQuery: '007',
    });
    expect(syncRefresh).not.toHaveBeenCalled();
  });

  it('re-queries the loaded filtered page after a correction', async () => {
    useResultsStore.setState({ sumFilter, drawDates: ['2026-11-27', '2026-11-26'] });
    applyResultCorrection.mockResolvedValue(record('1', '2026-11-27'));
    await useResultsStore.getState().applyCorrection({ id: 'v2-1', correctedDigits: '007' });
    expect(getSumFilteredPage).toHaveBeenCalledWith(expect.objectContaining({ limit: 2 }));
  });

  it('updates sync metadata and keeps the sum filter after refresh', async () => {
    useResultsStore.setState({ isLoaded: true, sumFilter, drawDates: ['2026-11-27'] });
    await useResultsStore.getState().refresh();
    expect(getSumFilteredPage).toHaveBeenCalledWith(expect.objectContaining({ sumFilter }));
    expect(useResultsStore.getState()).toMatchObject({
      sumFilter, lastSyncAt: snapshot.lastSyncAt, historyCursors: snapshot.historyCursors,
      isRefreshing: false,
    });
  });

  it('discards an older sum query when another filter changes', async () => {
    let resolveOld;
    getSumFilteredPage.mockImplementationOnce(() => new Promise((resolve) => {
      resolveOld = resolve;
    }));
    const oldRequest = useResultsStore.getState().setSumFilter(sumFilter);
    await useResultsStore.getState().setSearchQuery('007');
    resolveOld({ records: [], dates: [], matchingIds: [], cursor: null, hasMore: false });
    await oldRequest;
    expect(useResultsStore.getState().records).toEqual(snapshot.records);
    expect(useResultsStore.getState().searchQuery).toBe('007');
  });

  it('prevents loading a stale page while a new filter query is pending', async () => {
    let resolveQuery;
    useResultsStore.setState({
      isLoaded: true, sumFilter, sumHasMore: true, sumCursor: '2026-11-27',
    });
    getSumFilteredPage.mockImplementationOnce(() => new Promise((resolve) => {
      resolveQuery = resolve;
    }));
    const pending = useResultsStore.getState().setSearchQuery('007');
    expect(useResultsStore.getState().sumHasMore).toBe(false);
    expect(await useResultsStore.getState().showMoreLocal()).toEqual({ success: false });
    resolveQuery({ records: [], dates: [], matchingIds: [], cursor: null, hasMore: false });
    await pending;
  });

  it('reports a reload failure without claiming a saved correction failed', async () => {
    useResultsStore.setState({ sumFilter, records: snapshot.records });
    applyResultCorrection.mockResolvedValue(record('1', '2026-11-27'));
    getSumFilteredPage.mockRejectedValueOnce(new Error('read failed'));
    const result = await useResultsStore.getState().applyCorrection({
      id: 'v2-1', correctedDigits: '007',
    });
    expect(result.success).toBe(true);
    expect(useResultsStore.getState().error).toContain('saved');
  });
});

describe('useResultsStore.load', () => {
  it('loads cached SQLite data once with the persisted display limit', async () => {
    await useResultsStore.getState().load();
    await useResultsStore.getState().load();

    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState()).toMatchObject({
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      gameCodes: snapshot.gameCodes,
      historyCursors: snapshot.historyCursors,
      displayLimit: 400,
      hasMore: true,
      lastSyncAt: snapshot.lastSyncAt,
      isLoaded: true,
    });
  });

  it('still marks loading complete when SQLite cannot be read', async () => {
    getResultsSnapshot.mockRejectedValueOnce(new Error('sqlite unavailable'));
    await useResultsStore.getState().load();

    expect(useResultsStore.getState().isLoaded).toBe(true);
    expect(useResultsStore.getState().records).toEqual([]);
  });
});

describe('useResultsStore.setDateFilter', () => {
  it('queries SQLite for the selected date and clears the filter', async () => {
    useResultsStore.setState({ olderError: 'stale', emptyOlderPage: true });
    await useResultsStore.getState().setDateFilter('2026-11-27');
    expect(getResultsPage).toHaveBeenCalledWith(
      expect.objectContaining({ date: '2026-11-27' })
    );
    expect(useResultsStore.getState()).toMatchObject({
      dateFilter: '2026-11-27',
      olderError: null,
      emptyOlderPage: false,
    });

    getResultsPage.mockResolvedValueOnce(snapshot.records);
    await useResultsStore.getState().setDateFilter('all');
    expect(getResultsPage).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: null })
    );
    expect(useResultsStore.getState().dateFilter).toBe('all');
  });
});

describe('useResultsStore.refresh', () => {
  it('refreshes then reloads the active page from SQLite', async () => {
    useResultsStore.setState({ isLoaded: true });
    await useResultsStore.getState().refresh();

    expect(syncRefresh).toHaveBeenCalledWith({
      gameCodes: [],
      historyCursors: {},
      hasMore: false,
      displayLimit: 200,
      signal: expect.any(AbortSignal),
    });
    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      error: null,
      records: snapshot.records,
    });
  });

  it('marks pull-to-refresh as a manual schedule override', async () => {
    useResultsStore.setState({ isLoaded: true });

    await useResultsStore.getState().refresh({ force: true });

    expect(syncRefresh).toHaveBeenCalledWith(expect.objectContaining({
      force: true,
      signal: expect.any(AbortSignal),
    }));
  });

  it('starts a new hard refresh after a successful manual refresh', async () => {
    useResultsStore.setState({ isLoaded: true });

    await useResultsStore.getState().refresh({ force: true });
    await useResultsStore.getState().refresh({ force: true });

    expect(syncRefresh).toHaveBeenCalledTimes(2);
    expect(syncRefresh).toHaveBeenNthCalledWith(2, expect.objectContaining({ force: true }));
    expect(useResultsStore.getState().isRefreshing).toBe(false);
  });

  it('allows an immediate hard retry after a failed or timed-out request', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    useResultsStore.setState({
      isLoaded: true,
      records: snapshot.records,
      drawDates: snapshot.drawDates,
    });
    syncRefresh
      .mockRejectedValueOnce(new Error('request timed out'))
      .mockResolvedValueOnce({ success: true, reason: null });

    await useResultsStore.getState().refresh({ force: true });
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      records: snapshot.records,
      error: 'Could not refresh. Showing saved results.',
    });

    await useResultsStore.getState().refresh({ force: true });

    expect(syncRefresh).toHaveBeenCalledTimes(2);
    expect(syncRefresh).toHaveBeenNthCalledWith(2, expect.objectContaining({ force: true }));
    expect(useResultsStore.getState().isRefreshing).toBe(false);
    warn.mockRestore();
  });

  it('does not let stale refreshing state block a new request', async () => {
    useResultsStore.setState({ isRefreshing: true });

    await useResultsStore.getState().refresh({ force: true });

    expect(syncRefresh).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState().isRefreshing).toBe(false);
  });

  it('keeps cached records and cursors after a network failure', async () => {
    useResultsStore.setState({
      isLoaded: true,
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      historyCursors: snapshot.historyCursors,
    });
    syncRefresh.mockResolvedValueOnce({ success: false, reason: 'network' });

    await useResultsStore.getState().refresh();

    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      records: snapshot.records,
      historyCursors: snapshot.historyCursors,
      error: 'Could not refresh. Showing saved results.',
    });
  });

  it('shows a distinct message when SQLite persistence fails', async () => {
    useResultsStore.setState({ isLoaded: true, records: snapshot.records });
    syncRefresh.mockResolvedValueOnce({ success: false, reason: 'database' });

    await useResultsStore.getState().refresh();

    expect(useResultsStore.getState().error)
      .toBe('Could not save new results locally. Showing saved results.');
  });

  it('keeps the loaded SQLite snapshot without reloading when the refresh window is cached', async () => {
    useResultsStore.setState({
      isLoaded: true,
      records: snapshot.records,
      error: 'Earlier refresh failed.',
    });
    syncRefresh.mockResolvedValueOnce({
      success: true,
      cached: true,
      reason: 'window-already-refreshed',
    });

    const result = await useResultsStore.getState().refresh();

    expect(result).toEqual({ success: true, cached: true });
    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      records: snapshot.records,
      error: 'Earlier refresh failed.',
    });
  });

  it('shows a non-blocking history recovery warning after latest results were saved', async () => {
    useResultsStore.setState({ isLoaded: true });
    syncRefresh.mockResolvedValueOnce({
      success: true,
      reason: null,
      historyRecovery: { success: false, reason: 'history' },
    });

    await useResultsStore.getState().refresh();

    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      records: snapshot.records,
      error: 'Latest results updated, but older history could not be recovered.',
    });
  });

  it('ignores overlapping refreshes', async () => {
    let resolveRefresh;
    syncRefresh.mockImplementationOnce(() => new Promise((resolve) => {
      resolveRefresh = resolve;
    }));

    const refreshPromise = useResultsStore.getState().refresh();
    await useResultsStore.getState().refresh();

    expect(syncRefresh).toHaveBeenCalledTimes(1);

    resolveRefresh({ success: true, reason: null });
    await refreshPromise;
    expect(useResultsStore.getState().isRefreshing).toBe(false);
  });

  it('ignores a cancelled refresh response', async () => {
    let resolveRefresh;
    syncRefresh.mockImplementationOnce(() => new Promise((resolve) => {
      resolveRefresh = resolve;
    }));

    const refreshPromise = useResultsStore.getState().refresh();
    cancelResultsRequests();
    resolveRefresh({ success: true, reason: null });
    await refreshPromise;

    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      error: null,
    });
  });

  it('reloads SQLite once after a successful webhook sync', async () => {
    useResultsStore.setState({ isLoaded: true });
    await useResultsStore.getState().refresh();

    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(syncRefresh.mock.invocationCallOrder[0])
      .toBeLessThan(getResultsSnapshot.mock.invocationCallOrder[0]);
  });

  it('keeps cached results when a successful webhook sync reloads them', async () => {
    useResultsStore.setState({
      isLoaded: true,
      records: snapshot.records,
      drawDates: snapshot.drawDates,
    });
    syncRefresh.mockResolvedValueOnce({ success: true, reason: null });

    await useResultsStore.getState().refresh();

    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState()).toMatchObject({
      isRefreshing: false,
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      error: null,
    });
  });
});

describe('useResultsStore.loadOlder', () => {
  it('does not fetch without a cursor', async () => {
    await useResultsStore.getState().loadOlder();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('persists then reloads the next page', async () => {
    useResultsStore.setState({ hasMore: true });
    await useResultsStore.getState().loadOlder();

    expect(syncLoadOlder).toHaveBeenCalledWith({
      gameCodes: [],
      historyCursors: {},
      displayLimit: 200,
      seenCursors: expect.any(Set),
      signal: expect.any(AbortSignal),
    });
    expect(getResultsSnapshot).toHaveBeenCalledTimes(1);
    expect(useResultsStore.getState()).toMatchObject({
      isLoadingMore: false,
      olderError: null,
      emptyOlderPage: false,
      records: snapshot.records,
    });
  });

  it('keeps results and cursors when loading older results fails', async () => {
    useResultsStore.setState({
      hasMore: true,
      records: snapshot.records,
      historyCursors: snapshot.historyCursors,
    });
    syncLoadOlder.mockResolvedValueOnce({ success: false, reason: 'network' });

    await useResultsStore.getState().loadOlder();

    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState()).toMatchObject({
      isLoadingMore: false,
      records: snapshot.records,
      historyCursors: snapshot.historyCursors,
      olderError: 'Could not load older results. Saved results are unchanged.',
      error: null,
    });
  });

  it('allows a retry after a failed older page', async () => {
    useResultsStore.setState({ hasMore: true });
    syncLoadOlder
      .mockResolvedValueOnce({ success: false, reason: 'network' })
      .mockResolvedValueOnce({ success: true, reason: null });

    await useResultsStore.getState().loadOlder();
    expect(useResultsStore.getState().olderError).toBeTruthy();

    await useResultsStore.getState().loadOlder();
    expect(syncLoadOlder).toHaveBeenCalledTimes(2);
    expect(useResultsStore.getState().olderError).toBeNull();
  });

  it('flags an empty page when more pages remain', async () => {
    useResultsStore.setState({ hasMore: true });
    syncLoadOlder.mockResolvedValueOnce({
      success: true,
      reason: null,
      persistedCount: 0,
      hasMore: true,
    });

    await useResultsStore.getState().loadOlder();
    expect(useResultsStore.getState().emptyOlderPage).toBe(true);
  });

  it('does not let a cancelled page overwrite newer state', async () => {
    useResultsStore.setState({ hasMore: true });
    let resolveOlder;
    syncLoadOlder.mockImplementationOnce(() => new Promise((resolve) => {
      resolveOlder = resolve;
    }));

    const first = useResultsStore.getState().loadOlder();
    cancelResultsRequests();

    syncLoadOlder.mockResolvedValueOnce({
      success: true,
      reason: null,
      persistedCount: 2,
      hasMore: false,
    });
    getResultsSnapshot.mockResolvedValueOnce({ ...snapshot, hasMore: false });
    await useResultsStore.getState().loadOlder();

    resolveOlder({
      success: true,
      reason: null,
      persistedCount: 99,
      hasMore: true,
    });
    await first;

    expect(useResultsStore.getState()).toMatchObject({
      hasMore: false,
      emptyOlderPage: false,
      isLoadingMore: false,
    });
  });
});

describe('useResultsStore.showMoreLocal', () => {
  it('reveals cached rows after API cursors end', async () => {
    const localRecords = [
      record('1', '2026-11-27'),
      record('2', '2026-11-26'),
      record('3', '2026-11-25'),
    ];
    useResultsStore.setState({
      isLoaded: true,
      hasMore: false,
      displayLimit: 200,
      totalCount: 600,
    });
    getResultsSnapshot.mockResolvedValueOnce({
      ...snapshot,
      records: localRecords,
      displayLimit: 400,
      hasMore: false,
      totalCount: 600,
    });

    const result = await useResultsStore.getState().showMoreLocal();

    expect(result).toEqual({ success: true });
    expect(setDisplayLimit).toHaveBeenCalledWith(400);
    expect(syncLoadOlder).not.toHaveBeenCalled();
    expect(useResultsStore.getState()).toMatchObject({
      records: localRecords,
      displayLimit: 400,
      totalCount: 600,
      isLoadingMore: false,
      olderError: null,
      emptyOlderPage: false,
    });
  });

  it('does nothing when every cached row is already visible', async () => {
    useResultsStore.setState({
      isLoaded: true,
      hasMore: false,
      records: snapshot.records,
      totalCount: 1,
    });

    await expect(useResultsStore.getState().showMoreLocal())
      .resolves.toEqual({ success: false });
    expect(setDisplayLimit).not.toHaveBeenCalled();
    expect(getResultsSnapshot).not.toHaveBeenCalled();
  });

  it('ignores a cancelled local reveal', async () => {
    useResultsStore.setState({
      isLoaded: true,
      hasMore: false,
      records: snapshot.records,
      totalCount: 600,
    });
    let resolveLimit;
    setDisplayLimit.mockImplementationOnce(() => new Promise((resolve) => {
      resolveLimit = resolve;
    }));

    const pending = useResultsStore.getState().showMoreLocal();
    cancelResultsRequests();
    resolveLimit(400);
    await pending;

    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState().isLoadingMore).toBe(false);
  });
});

describe('useResultsStore month and search filters', () => {
  it('filters the cached snapshot by month and drops the exact date', async () => {
    useResultsStore.setState({ dateFilter: '2026-11-27' });

    await useResultsStore.getState().setMonthFilter('2026-11');

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        date: null,
        month: '2026-11',
        searchQuery: null,
      })
    );
    expect(useResultsStore.getState()).toMatchObject({
      monthFilter: '2026-11',
      dateFilter: 'all',
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      drawMonths: snapshot.drawMonths,
      matchingIds: snapshot.matchingIds,
      totalCount: snapshot.totalCount,
    });
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('clears the month filter when All months is chosen', async () => {
    useResultsStore.setState({ monthFilter: '2026-11' });

    await useResultsStore.getState().setMonthFilter('all');

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ month: null })
    );
    expect(useResultsStore.getState().monthFilter).toBe('all');
  });

  it('rejects an invalid month without querying SQLite', async () => {
    await useResultsStore.getState().setMonthFilter('not-a-month');

    expect(getResultsSnapshot).not.toHaveBeenCalled();
    expect(useResultsStore.getState().monthFilter).toBe('all');
  });

  it('searches cached draws and trims the query', async () => {
    await useResultsStore.getState().setSearchQuery('  037  ');

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ searchQuery: '037' })
    );
    expect(useResultsStore.getState()).toMatchObject({
      searchQuery: '037',
      matchingIds: snapshot.matchingIds,
    });
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('treats an empty search as no query', async () => {
    useResultsStore.setState({ searchQuery: '037', matchingIds: ['v2-1'] });
    getResultsSnapshot.mockResolvedValueOnce({ ...snapshot, matchingIds: [] });

    await useResultsStore.getState().setSearchQuery('   ');

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ searchQuery: null })
    );
    expect(useResultsStore.getState()).toMatchObject({
      searchQuery: '',
      matchingIds: [],
    });
    expect(syncRefresh).not.toHaveBeenCalled();
  });

  it('keeps month and search filters independent', async () => {
    useResultsStore.setState({
      monthFilter: '2026-11',
      searchQuery: '037',
      matchingIds: ['v2-1'],
    });

    await useResultsStore.getState().setSearchQuery('456');

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ month: '2026-11', searchQuery: '456' })
    );
    expect(useResultsStore.getState().monthFilter).toBe('2026-11');

    await useResultsStore.getState().setMonthFilter('2026-10');

    expect(getResultsSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ month: '2026-10', searchQuery: '456' })
    );
    expect(useResultsStore.getState()).toMatchObject({
      monthFilter: '2026-10',
      searchQuery: '456',
      matchingIds: snapshot.matchingIds,
    });
    expect(syncRefresh).not.toHaveBeenCalled();
  });

  it('keeps days independent from month and search', async () => {
    useResultsStore.setState({
      dateFilter: '2026-11-15',
      monthFilter: '2026-11',
      searchQuery: '037',
      selectedDays: [1, 15],
    });

    await useResultsStore.getState().setDayFilter([15, 30, 30]);

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        date: null,
        month: '2026-11',
        days: [15, 30],
        searchQuery: '037',
      })
    );
    expect(useResultsStore.getState()).toMatchObject({
      dateFilter: 'all',
      monthFilter: '2026-11',
      searchQuery: '037',
      selectedDays: [15, 30],
    });

    await useResultsStore.getState().setMonthFilter('2026-10');

    expect(getResultsSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({
        month: '2026-10',
        days: [15, 30],
        searchQuery: '037',
      })
    );
    expect(useResultsStore.getState()).toMatchObject({
      monthFilter: '2026-10',
      searchQuery: '037',
      selectedDays: [15, 30],
    });
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('clears days with an empty selection', async () => {
    useResultsStore.setState({ selectedDays: [1, 15] });

    await useResultsStore.getState().setDayFilter([]);

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ days: [] })
    );
    expect(useResultsStore.getState().selectedDays).toEqual([]);
    expect(syncRefresh).not.toHaveBeenCalled();
  });

  it('normalizes invalid day values', async () => {
    await useResultsStore.getState().setDayFilter(['1', 1, 0, 32, null, 15]);

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ days: [1, 15] })
    );
    expect(useResultsStore.getState().selectedDays).toEqual([1, 15]);
  });

  it('passes days to exact-date queries', async () => {
    useResultsStore.setState({ selectedDays: [1, 15] });

    await useResultsStore.getState().setDateFilter('2026-11-15');

    expect(getResultsPage).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-11-15',
        days: [1, 15],
      })
    );
    expect(getMatchingResultIds).toHaveBeenCalledWith(null, {
      date: '2026-11-15',
      month: null,
      days: [1, 15],
    });
  });

  it('clears every filter together', async () => {
    useResultsStore.setState({
      dateFilter: '2026-11-27',
      monthFilter: '2026-11',
      selectedDays: [1, 15],
      searchQuery: '037',
      matchingIds: ['v2-1'],
    });
    getResultsSnapshot.mockResolvedValueOnce({ ...snapshot, matchingIds: [] });

    await useResultsStore.getState().clearFilters();

    expect(getResultsSnapshot).toHaveBeenCalledWith();
    expect(useResultsStore.getState()).toMatchObject({
      dateFilter: 'all',
      monthFilter: 'all',
      selectedDays: [],
      searchQuery: '',
      matchingIds: [],
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      drawMonths: snapshot.drawMonths,
      totalCount: snapshot.totalCount,
    });
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('clears filters when the search query is already empty', async () => {
    useResultsStore.setState({
      dateFilter: 'all',
      monthFilter: '2026-11',
      selectedDays: [1, 15],
      searchQuery: '',
      matchingIds: [],
    });
    getResultsSnapshot.mockResolvedValueOnce({ ...snapshot, matchingIds: [] });

    await useResultsStore.getState().clearFilters();

    expect(getResultsSnapshot).toHaveBeenCalledWith();
    expect(useResultsStore.getState()).toMatchObject({
      dateFilter: 'all',
      monthFilter: 'all',
      selectedDays: [],
      searchQuery: '',
      matchingIds: [],
      records: snapshot.records,
      drawDates: snapshot.drawDates,
      drawMonths: snapshot.drawMonths,
      totalCount: snapshot.totalCount,
    });
    expect(syncRefresh).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('preserves active filters when refresh reloads SQLite', async () => {
    useResultsStore.setState({
      isLoaded: true,
      dateFilter: '2026-11-27',
      monthFilter: '2026-11',
      selectedDays: [1, 15],
      searchQuery: '037',
    });

    await useResultsStore.getState().refresh();

    expect(getResultsSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({
        date: '2026-11-27',
        month: '2026-11',
        days: [1, 15],
        searchQuery: '037',
      })
    );
  });

  it('blocks server paging while a month or search filter is active', async () => {
    useResultsStore.setState({ hasMore: true, monthFilter: '2026-11' });
    await expect(useResultsStore.getState().loadOlder())
      .resolves.toEqual({ success: false });
    expect(syncLoadOlder).not.toHaveBeenCalled();

    useResultsStore.setState({ monthFilter: 'all', searchQuery: '037' });
    await expect(useResultsStore.getState().loadOlder())
      .resolves.toEqual({ success: false });
    expect(syncLoadOlder).not.toHaveBeenCalled();

    useResultsStore.setState({ searchQuery: '', selectedDays: [1] });
    await expect(useResultsStore.getState().loadOlder())
      .resolves.toEqual({ success: false });
    expect(syncLoadOlder).not.toHaveBeenCalled();
  });

  it('pages selected months from SQLite without changing API state or saved display limit', async () => {
    useResultsStore.setState({
      isLoaded: true,
      hasMore: true,
      totalCount: 600,
      monthFilter: ['2026-11', '2025-02'],
      selectedDays: [9],
      searchQuery: '',
      records: Array.from({ length: 200 }, (_, index) => record(String(index), '2026-11-09')),
    });
    getResultsSnapshot.mockResolvedValueOnce({
      ...snapshot,
      records: Array.from({ length: 400 }, (_, index) => record(String(index), '2026-11-09')),
      totalCount: 600,
      displayLimit: 200,
    });
    await expect(useResultsStore.getState().showMoreLocal()).resolves.toEqual({ success: true });
    expect(getResultsSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      month: ['2026-11', '2025-02'], days: [9], searchQuery: null, limit: 400,
    }));
    expect(setDisplayLimit).not.toHaveBeenCalled();
    expect(syncLoadOlder).not.toHaveBeenCalled();
    expect(useResultsStore.getState().records).toHaveLength(400);
    await expect(useResultsStore.getState().showMoreLocal()).resolves.toEqual({ success: true });
    expect(getResultsSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 600 }));
  });

  it('discards a month page when the active filters change', async () => {
    let resolveOld;
    useResultsStore.setState({
      isLoaded: true, totalCount: 400, monthFilter: ['2026-11', '2025-02'],
      records: [record('old', '2026-11-09')],
    });
    getResultsSnapshot.mockImplementationOnce(() => new Promise((resolve) => {
      resolveOld = resolve;
    }));
    const pending = useResultsStore.getState().showMoreLocal();
    await useResultsStore.getState().applyFilters({
      dateFilter: 'all', monthFilter: 'all', selectedDays: [], sumFilter: null,
    });
    resolveOld({ ...snapshot, records: [record('stale', '2025-02-09')] });
    await expect(pending).resolves.toEqual({ success: false });
    expect(useResultsStore.getState().records).toEqual(snapshot.records);
    expect(useResultsStore.getState().isLoadingMore).toBe(false);
  });

  it('blocks local reveal while only a search or day filter is active', async () => {
    useResultsStore.setState({ isLoaded: true, hasMore: false, totalCount: 600 });
    useResultsStore.setState({ monthFilter: 'all', searchQuery: '037' });
    await expect(useResultsStore.getState().showMoreLocal())
      .resolves.toEqual({ success: false });
    expect(setDisplayLimit).not.toHaveBeenCalled();
    expect(getResultsSnapshot).not.toHaveBeenCalled();

    useResultsStore.setState({ searchQuery: '', selectedDays: [1] });
    await expect(useResultsStore.getState().showMoreLocal())
      .resolves.toEqual({ success: false });
    expect(setDisplayLimit).not.toHaveBeenCalled();
    expect(getResultsSnapshot).not.toHaveBeenCalled();
  });

  it('appends matching date groups locally without fetching API history', async () => {
    const existing = record('1', '2026-11-27');
    const older = record('2', '2026-10-09');
    useResultsStore.setState({
      isLoaded: true, searchQuery: '037', searchCursor: '2026-11-27',
      searchHasMore: true, monthFilter: ['2026-11', '2026-10'], selectedDays: [9],
      records: [existing], matchingIds: [existing.id],
    });
    getSearchFilteredPage.mockResolvedValueOnce({
      records: [older], matchingIds: [older.id], cursor: null, hasMore: false,
    });
    await expect(useResultsStore.getState().showMoreLocal()).resolves.toEqual({ success: true });
    expect(getSearchFilteredPage).toHaveBeenCalledWith(expect.objectContaining({
      month: ['2026-11', '2026-10'], days: [9], searchQuery: '037', before: '2026-11-27',
    }));
    expect(useResultsStore.getState().records).toEqual([existing, older]);
    expect(useResultsStore.getState().matchingIds).toEqual([existing.id, older.id]);
    expect(useResultsStore.getState().searchHasMore).toBe(false);
    expect(syncLoadOlder).not.toHaveBeenCalled();
    expect(setDisplayLimit).not.toHaveBeenCalled();
  });

  it('discards an in-flight search page when the query changes', async () => {
    let resolveOld;
    useResultsStore.setState({
      isLoaded: true, searchQuery: '037', searchCursor: '2026-11-27', searchHasMore: true,
    });
    getSearchFilteredPage.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    const pending = useResultsStore.getState().showMoreLocal();
    await useResultsStore.getState().setSearchQuery('007');
    resolveOld({ records: [record('stale', '2026-10-09')], matchingIds: [], cursor: null, hasMore: false });
    await expect(pending).resolves.toEqual({ success: false });
    expect(useResultsStore.getState().records).toEqual(snapshot.records);
    expect(useResultsStore.getState().isLoadingMore).toBe(false);
  });

  it('disables the previous search cursor while new filters are loading', async () => {
    let resolveFilters;
    useResultsStore.setState({
      isLoaded: true, searchQuery: '037', searchCursor: '2026-11-27', searchHasMore: true,
    });
    getResultsSnapshot.mockImplementationOnce(() => new Promise((resolve) => { resolveFilters = resolve; }));
    const pending = useResultsStore.getState().applyFilters({
      dateFilter: 'all', monthFilter: ['2026-10'], selectedDays: [], sumFilter: null,
    });
    expect(useResultsStore.getState().searchHasMore).toBe(false);
    await expect(useResultsStore.getState().showMoreLocal()).resolves.toEqual({ success: false });
    expect(getSearchFilteredPage).not.toHaveBeenCalled();
    resolveFilters({ ...snapshot, searchCursor: null, searchHasMore: false });
    await pending;
  });

  it('does not replace a newer search with an older refresh snapshot', async () => {
    let resolveReload;
    useResultsStore.setState({ isLoaded: true, searchQuery: '037', isRefreshing: true });
    getResultsSnapshot.mockImplementationOnce(() => new Promise((resolve) => { resolveReload = resolve; }));
    const reload = useResultsStore.getState()._reload({ isRefreshing: false, error: 'old error' });
    await useResultsStore.getState().setSearchQuery('007');
    resolveReload({ ...snapshot, records: [record('stale', '2026-10-09')] });
    await reload;
    expect(useResultsStore.getState().records).toEqual(snapshot.records);
    expect(useResultsStore.getState().searchQuery).toBe('007');
    expect(useResultsStore.getState().isRefreshing).toBe(false);
    expect(useResultsStore.getState().error).toBeNull();
  });

  it('skips legacy Result import while refreshing after a backup restore', async () => {
    useResultsStore.setState({ isLoaded: true });
    getResultsSnapshot.mockResolvedValueOnce(snapshot);

    await useResultsStore.getState()._reload({}, { skipLegacyImport: true });

    expect(getResultsSnapshot).toHaveBeenCalledWith(expect.objectContaining({
      skipLegacyImport: true,
    }));
  });
});

describe('useResultsStore manual corrections', () => {
  const correctedRecord = {
    ...record('1', '2026-11-27'),
    result: ['9', '9', '9'],
    originalResult: ['0', '3', '7'],
    correctedResult: ['9', '9', '9'],
    isManuallyCorrected: true,
  };

  it('patches only the corrected row and keeps the active search in step', async () => {
    const untouched = record('2', '2026-11-26');
    useResultsStore.setState({
      records: [record('1', '2026-11-27'), untouched],
      searchQuery: '999',
      matchingIds: [],
    });
    applyResultCorrection.mockResolvedValue(correctedRecord);

    const result = await useResultsStore.getState().applyCorrection({
      id: 'v2-1',
      correctedDigits: '999',
    });

    expect(applyResultCorrection).toHaveBeenCalledWith({
      id: 'v2-1',
      correctedDigits: '999',
    });
    expect(result).toEqual({ success: true, record: correctedRecord });
    expect(useResultsStore.getState().records).toEqual([
      correctedRecord,
      untouched,
    ]);
    expect(useResultsStore.getState().matchingIds).toEqual(['v2-1']);
    expect(getResultsSnapshot).not.toHaveBeenCalled();
  });

  it('keeps the record unchanged when the correction cannot be saved', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const original = record('1', '2026-11-27');
    useResultsStore.setState({ records: [original] });
    applyResultCorrection.mockRejectedValueOnce(new Error('sqlite unavailable'));

    const result = await useResultsStore.getState().applyCorrection({
      id: 'v2-1',
      correctedDigits: '999',
    });

    expect(result).toEqual({
      success: false,
      error: 'Could not save the corrected combination.',
    });
    expect(useResultsStore.getState().records).toEqual([original]);
    expect(useResultsStore.getState().error)
      .toBe('Could not save the corrected combination.');
    warn.mockRestore();
  });

  it('removes a restored row from the active search results', async () => {
    useResultsStore.setState({
      records: [correctedRecord],
      searchQuery: '999',
      matchingIds: ['v2-1'],
    });
    const restored = {
      ...record('1', '2026-11-27'),
      originalResult: ['0', '3', '7'],
      correctedResult: null,
      isManuallyCorrected: false,
    };
    restoreOriginalResult.mockResolvedValue(restored);

    const result = await useResultsStore.getState().restoreOriginal('v2-1');

    expect(result).toEqual({ success: true, record: restored });
    expect(useResultsStore.getState().records).toEqual([restored]);
    expect(useResultsStore.getState().matchingIds).toEqual([]);
    expect(getResultsSnapshot).not.toHaveBeenCalled();
  });

  it('reports a restore failure without touching the corrected row', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    useResultsStore.setState({ records: [correctedRecord] });
    restoreOriginalResult.mockRejectedValueOnce(new Error('sqlite unavailable'));

    const result = await useResultsStore.getState().restoreOriginal('v2-1');

    expect(result).toEqual({
      success: false,
      error: 'Could not restore the original combination.',
    });
    expect(useResultsStore.getState().records).toEqual([correctedRecord]);
    expect(useResultsStore.getState().error)
      .toBe('Could not restore the original combination.');
    warn.mockRestore();
  });
});
