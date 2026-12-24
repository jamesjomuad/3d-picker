/**
 * Tests for the Selection Basket store
 *
 * SQLite is the source of truth; the store keeps the active filtered view and
 * temporary UI state. Repository functions are mocked here so tests cover
 * store behavior without native SQLite.
 */

import {
  clearCollection,
  deleteCollectionEntriesPermanently,
  emptyCollectionTrash,
  getCollectionSnapshot,
  importCollectionCombinations,
  moveCollectionEntriesToToday,
  removeCollectionEntries,
  removeCollectionEntry,
  replaceCollectionDigits,
  replaceCollectionEntries,
  restoreCollectionEntries,
  saveCollectionEntries,
  saveCollectionEntry,
  setCollectionFavorite,
  updateCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { useBasketStore } from '@/store/basketStore';
import { groupBasketEntries } from '@/utils/basket-grouping';

let mockStored = [];
let mockCollectionUpdateListener;
let mockOrderPreferences = { sortBy: 'default', orderByGroup: {} };

jest.mock('@/features/collection/database/collection-repository', () => ({
  clearCollection: jest.fn(async () => 0),
  deleteCollectionEntriesPermanently: jest.fn(async () => 0),
  deleteCollectionEntryPermanently: jest.fn(async () => 0),
  emptyCollectionTrash: jest.fn(async () => 0),
  getAllCollectionEntries: jest.fn(async () =>
    mockStored.filter((entry) => !entry.deletedAt)
  ),
  getCollectionEntryByDigits: jest.fn(async (digits) =>
    mockStored.find((entry) => entry.digits === digits) ?? null
  ),
  importCollectionCombinations: jest.fn(async () => []),
  moveCollectionEntriesToToday: jest.fn(async () => []),
  getCollectionSnapshot: jest.fn(async ({
    favoritesOnly = false,
    trashedOnly = false,
    includeTrashed = false,
  } = {}) => {
    const activeEntries = mockStored.filter((entry) => !entry.deletedAt);
    const trashEntries = mockStored.filter((entry) => Boolean(entry.deletedAt));
    const sourceEntries = trashedOnly
      ? trashEntries
      : includeTrashed
        ? [...activeEntries, ...trashEntries]
        : activeEntries;
    const visibleEntries = sourceEntries.filter(
      (entry) => !favoritesOnly || entry.isFavorite
    );
    return {
      entries: visibleEntries.map((entry) => ({ ...entry })),
      totalCount: activeEntries.length,
      favoriteCount: activeEntries.filter((entry) => entry.isFavorite).length,
      trashCount: trashEntries.length,
    };
  }),
  removeCollectionEntries: jest.fn(async () => 0),
  removeCollectionEntry: jest.fn(async () => 0),
  replaceCollectionDigits: jest.fn(async () => ({ entries: [], conflictCount: 0, unavailableCount: 0 })),
  replaceCollectionEntries: jest.fn(async (entries) => entries),
  restoreCollectionEntries: jest.fn(async () => 0),
  restoreCollectionEntry: jest.fn(async () => 0),
  saveCollectionEntries: jest.fn(async () => mockStored),
  saveCollectionEntry: jest.fn(async () => mockStored[0]),
  setCollectionFavorite: jest.fn(async () => 1),
  subscribeToCollectionEntryUpdates: jest.fn((listener) => {
    mockCollectionUpdateListener = listener;
    return () => {};
  }),
  updateCollectionEntry: jest.fn(async () => ({ status: 'missing' })),
}));

jest.mock('@/services/collection-order-storage', () => ({
  loadCollectionOrderPreferences: jest.fn(async () => mockOrderPreferences),
  saveCollectionOrderPreferences: jest.fn(async (preferences) => {
    mockOrderPreferences = preferences;
  }),
}));

const combination = (digits) => ({
  digits,
  path: [
    { row: 1, column: 1 },
    { row: 2, column: 3 },
  ],
});

function resetStore() {
  mockOrderPreferences = { sortBy: 'default', orderByGroup: {} };
  useBasketStore.setState({
    entries: [],
    activeEntries: [],
    favoriteEntries: [],
    trashedEntries: [],
    isLoaded: false,
    isLoading: false,
    loadError: null,
    collectionTab: 'all',
    sortBy: 'default',
    orderByGroup: {},
    query: '',
    totalCount: 0,
    favoriteCount: 0,
    trashCount: 0,
  });
}

describe('basketStore', () => {
  beforeEach(() => {
    resetStore();
    mockStored = [];
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('applies successful imports to loaded views and counts without reloading', async () => {
    await useBasketStore.getState().load();
    useBasketStore.getState().setCollectionTab('favorites');
    const entry = { id: 'new', digits: '007', path: [], isFavorite: false, addedAt: new Date().toISOString() };
    importCollectionCombinations.mockResolvedValueOnce([entry]);

    expect(await useBasketStore.getState().importCombinations(['007'])).toEqual({ status: 'success', count: 1 });
    expect(useBasketStore.getState()).toMatchObject({
      activeEntries: [entry], entries: [], totalCount: 1, favoriteCount: 0, trashCount: 0,
    });
    useBasketStore.getState().setCollectionTab('all');
    expect(useBasketStore.getState().entries).toEqual([entry]);
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('persists manual order while keeping filtered-out rows in their original slots', async () => {
    mockStored = [
      {
        id: 'first',
        digits: '123',
        path: [],
        addedAt: '2026-12-24T10:00:00.000Z',
        match: { resultId: 'result-1' },
      },
      {
        id: 'hidden',
        digits: '456',
        path: [],
        addedAt: '2026-12-24T09:00:00.000Z',
        isFavorite: true,
      },
      {
        id: 'last',
        digits: '789',
        path: [],
        addedAt: '2026-12-24T08:00:00.000Z',
      },
      {
        id: 'other-date',
        digits: '001',
        path: [],
        addedAt: '2026-12-23T12:00:00.000Z',
      },
    ];
    await useBasketStore.getState().load();
    const groupKey = groupBasketEntries(mockStored)[0].key;

    expect(await useBasketStore.getState().setSortBy('manual')).toEqual({ status: 'success' });
    expect(await useBasketStore.getState().reorderVisibleEntries(
      ['first', 'last'],
      ['last', 'first']
    )).toEqual({ status: 'success' });

    expect(useBasketStore.getState().sortBy).toBe('manual');
    expect(useBasketStore.getState().orderByGroup[groupKey]).toEqual([
      'last',
      'hidden',
      'first',
    ]);
    expect(useBasketStore.getState().activeEntries).toMatchObject([
      { id: 'first', addedAt: '2026-12-24T10:00:00.000Z', match: { resultId: 'result-1' } },
      { id: 'hidden', isFavorite: true },
      { id: 'last' },
      { id: 'other-date' },
    ]);

    useBasketStore.setState({ isLoaded: false });
    await useBasketStore.getState().load();
    expect(useBasketStore.getState()).toMatchObject({
      sortBy: 'manual',
      orderByGroup: { [groupKey]: ['last', 'hidden', 'first'] },
    });
  });

  it('rejects manual moves across date groups without writing the order', async () => {
    mockStored = [
      { id: 'today', digits: '123', path: [], addedAt: '2026-12-24T12:00:00.000Z' },
      { id: 'yesterday', digits: '456', path: [], addedAt: '2026-12-23T12:00:00.000Z' },
    ];
    await useBasketStore.getState().load();

    expect(await useBasketStore.getState().reorderVisibleEntries(
      ['today', 'yesterday'],
      ['yesterday', 'today']
    )).toEqual({ status: 'invalid' });
    expect(useBasketStore.getState().orderByGroup).toEqual({});
  });

  it('updates loaded filtered views after replacement without reloading or changing counts', async () => {
    mockStored = [
      { id: 'one', digits: '012', path: [], addedAt: '2026-01-01T00:00:00.000Z', isFavorite: true },
      { id: 'trash', digits: '999', path: [], deletedAt: '2026-01-02T00:00:00.000Z' },
    ];
    await useBasketStore.getState().load();
    useBasketStore.getState().setCollectionTab('favorites');
    useBasketStore.getState().setQuery('042');
    const changed = { ...mockStored[0], digits: '042' };
    replaceCollectionDigits.mockResolvedValueOnce({ entries: [changed], conflictCount: 2, unavailableCount: 0 });
    expect(await useBasketStore.getState().replaceDigits([{ id: 'one', digits: '012' }], '1', '4'))
      .toEqual({ status: 'success', count: 1, conflictCount: 2, unavailableCount: 0 });
    expect(useBasketStore.getState()).toMatchObject({
      entries: [changed], activeEntries: [changed], favoriteEntries: [changed],
      trashedEntries: [mockStored[1]], totalCount: 1, favoriteCount: 1, trashCount: 1,
      collectionTab: 'favorites', query: '042',
    });
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('guards repeated replacements and reports transaction errors', async () => {
    await useBasketStore.getState().load();
    let reject;
    replaceCollectionDigits.mockImplementationOnce(() => new Promise((resolve, rejectPromise) => { reject = rejectPromise; }));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const first = useBasketStore.getState().replaceDigits([{ id: 'one', digits: '123' }], '1', '4');
      expect(await useBasketStore.getState().replaceDigits([], '1', '4')).toEqual({ status: 'busy' });
      reject(new Error('disk full'));
      expect(await first).toMatchObject({ status: 'error', error: { message: 'disk full' } });
      expect(replaceCollectionDigits).toHaveBeenCalledTimes(1);
      expect(useBasketStore.getState().entries).toEqual([]);
    } finally {
      spy.mockRestore();
    }
  });

  it('moves selected entries into Today in sorted views without changing counts or filters', async () => {
    const now = new Date(2026, 11, 7, 12);
    jest.useFakeTimers().setSystemTime(now);
    mockStored = [
      { id: 'today', digits: '123', path: [], addedAt: new Date(2026, 11, 7, 8).toISOString(), isFavorite: true },
      { id: 'one', digits: '007', path: [], addedAt: new Date(2026, 11, 5, 8).toISOString(), isFavorite: true, match: { resultId: 'r' } },
      { id: 'two', digits: '456', path: [], addedAt: new Date(2026, 11, 3, 8).toISOString(), isFavorite: false },
      { id: 'trash', digits: '789', path: [], addedAt: new Date(2026, 11, 1, 8).toISOString(), deletedAt: '2026-12-02T00:00:00.000Z' },
    ];
    await useBasketStore.getState().load();
    moveCollectionEntriesToToday.mockResolvedValueOnce(['one', 'two']);
    expect(await useBasketStore.getState().moveToToday(['one', 'two'])).toEqual({ status: 'success', count: 2 });
    const state = useBasketStore.getState();
    expect(state).toMatchObject({ totalCount: 3, favoriteCount: 2, trashCount: 1 });
    expect(state.activeEntries.map((entry) => entry.id)).toEqual(['two', 'one', 'today']);
    expect(state.activeEntries.slice(0, 2).map((entry) => entry.addedAt)).toEqual([now.toISOString(), now.toISOString()]);
    expect(state.activeEntries[1]).toMatchObject({ digits: '007', isFavorite: true, match: { resultId: 'r' } });
    expect(groupBasketEntries(state.entries, now)).toMatchObject([{ title: 'Today', count: 3 }]);
    expect(state.trashedEntries[0]).toEqual(mockStored[3]);
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
    state.setCollectionTab('favorites');
    state.setQuery('007');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['one']);
  });

  it('guards repeated moves and reports persistence failures without changing state', async () => {
    await useBasketStore.getState().load();
    let rejectMove;
    moveCollectionEntriesToToday.mockImplementationOnce(() => new Promise((resolve, reject) => {
      rejectMove = reject;
    }));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const first = useBasketStore.getState().moveToToday(['one']);
      expect(await useBasketStore.getState().moveToToday(['one'])).toEqual({ status: 'busy' });
      rejectMove(new Error('disk full'));
      expect(await first).toMatchObject({ status: 'error', error: { message: 'disk full' } });
      expect(moveCollectionEntriesToToday).toHaveBeenCalledTimes(1);
      expect(useBasketStore.getState().entries).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('reports the persisted count even if refresh after skipped IDs fails', async () => {
    mockStored = [{ id: 'one', digits: '007', path: [], addedAt: '2026-01-01T00:00:00.000Z' }];
    await useBasketStore.getState().load();
    moveCollectionEntriesToToday.mockResolvedValueOnce(['one']);
    getCollectionSnapshot.mockRejectedValueOnce(new Error('refresh failed'));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await useBasketStore.getState().moveToToday(['one', 'missing'])).toEqual({ status: 'success', count: 1 });
      expect(useBasketStore.getState().activeEntries[0].addedAt).not.toBe(mockStored[0].addedAt);
      expect(useBasketStore.getState().loadError.message).toBe('refresh failed');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('reports failures and blocks a second import while the first is pending', async () => {
    await useBasketStore.getState().load();
    let rejectImport;
    importCollectionCombinations.mockImplementationOnce(() => new Promise((resolve, reject) => {
      rejectImport = reject;
    }));
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const first = useBasketStore.getState().importCombinations(['007']);
      expect(await useBasketStore.getState().importCombinations(['007'])).toEqual({ status: 'busy' });
      rejectImport(new Error('disk full'));
      expect(await first).toMatchObject({ status: 'error', error: expect.objectContaining({ message: 'disk full' }) });
      expect(useBasketStore.getState().totalCount).toBe(0);
      expect(importCollectionCombinations).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('passes Results source metadata to the batch importer and updates counts', async () => {
    await useBasketStore.getState().load();
    const source = { type: 'results', drawDate: '2026-11-28' };
    const entry = { id: 'new', digits: '070', path: [], source, isFavorite: false };
    importCollectionCombinations.mockResolvedValueOnce([entry]);

    expect(await useBasketStore.getState().importCombinations(['007', '070'], { source }))
      .toEqual({ status: 'success', count: 1 });
    expect(importCollectionCombinations).toHaveBeenCalledWith(['007', '070'], { source });
    expect(useBasketStore.getState()).toMatchObject({ activeEntries: [entry], totalCount: 1 });
  });

  it('loads the SQLite snapshot once and keeps counts', async () => {
    mockStored = [
      {
        id: 'entry-1',
        digits: '952',
        path: [{ row: 0, column: 0 }],
        addedAt: '2026-11-23T12:00:00.000Z',
        isFavorite: true,
      },
      { id: 'entry-2', digits: '111', path: [{ row: 3, column: 3 }], isFavorite: false },
      {
        id: 'entry-trash',
        digits: '638',
        path: [{ row: 2, column: 2 }],
        isFavorite: true,
        deletedAt: '2026-11-24T12:00:00.000Z',
      },
    ];

    await useBasketStore.getState().load();
    expect(useBasketStore.getState().entries).toHaveLength(2);
    expect(useBasketStore.getState().activeEntries).toHaveLength(2);
    expect(useBasketStore.getState().favoriteEntries).toHaveLength(1);
    expect(useBasketStore.getState().trashedEntries).toHaveLength(1);
    expect(useBasketStore.getState().favoriteCount).toBe(1);

    await useBasketStore.getState().load();
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
    expect(getCollectionSnapshot).toHaveBeenCalledWith({ includeTrashed: true });
  });

  it('exposes loading while the initial SQLite snapshot is pending', async () => {
    let resolveSnapshot;
    getCollectionSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveSnapshot = resolve;
      })
    );

    const loading = useBasketStore.getState().load();
    expect(useBasketStore.getState()).toMatchObject({
      isLoaded: false,
      isLoading: true,
      loadError: null,
    });

    resolveSnapshot({ entries: [], totalCount: 0, favoriteCount: 0, trashCount: 0 });
    await loading;

    expect(useBasketStore.getState()).toMatchObject({
      isLoaded: true,
      isLoading: false,
      loadError: null,
    });
  });

  it('keeps initial loading separate from empty and recovers after a failed load', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    getCollectionSnapshot
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce({
        entries: [{ id: 'entry-1', ...combination('074') }],
        totalCount: 1,
        favoriteCount: 0,
        trashCount: 0,
      });

    expect(await useBasketStore.getState().load()).toBe(false);
    expect(useBasketStore.getState()).toMatchObject({
      isLoaded: false,
      isLoading: false,
      loadError: expect.any(Error),
      entries: [],
    });

    expect(await useBasketStore.getState().load()).toBe(true);
    expect(useBasketStore.getState()).toMatchObject({
      isLoaded: true,
      isLoading: false,
      loadError: null,
      entries: [expect.objectContaining({ id: 'entry-1' })],
    });
    errorSpy.mockRestore();
  });

  it('reloads if a Collection update arrives while the initial snapshot is loading', async () => {
    const entry = {
      id: 'entry-1',
      digits: '074',
      path: [],
      addedAt: '2026-11-23T12:00:00.000Z',
      isFavorite: false,
    };
    const updatedEntry = { ...entry, match: { resultId: 'result-1' } };
    mockStored = [updatedEntry];

    let resolveInitialSnapshot;
    getCollectionSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveInitialSnapshot = resolve;
      })
    );
    const loading = useBasketStore.getState().load();
    mockCollectionUpdateListener([updatedEntry]);
    resolveInitialSnapshot({
      entries: [entry],
      totalCount: 1,
      favoriteCount: 0,
      trashCount: 0,
    });

    await loading;

    expect(getCollectionSnapshot).toHaveBeenCalledTimes(2);
    expect(useBasketStore.getState().entries[0].match).toEqual({ resultId: 'result-1' });
  });

  it('stamps addedAt and defaults favorites when adding', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 10, 23, 20, 35));

    await useBasketStore.getState().add(combination('074'));

    expect(saveCollectionEntry).toHaveBeenCalledWith(
      expect.objectContaining({ digits: '074', addedAt: new Date(2026, 10, 23, 20, 35).toISOString() }),
      undefined
    );
  });

  it('refuses a duplicate without refreshing its timestamp', async () => {
    const existing = {
      id: 'entry-1',
      ...combination('074'),
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: false,
    };
    mockStored = [existing];

    await useBasketStore.getState().add({ digits: '074', path: [{ row: 9, column: 9 }] });

    expect(saveCollectionEntry).not.toHaveBeenCalled();
  });

  it('ignores malformed add input', async () => {
    await useBasketStore.getState().add(null);
    await useBasketStore.getState().add({ path: [] });
    expect(saveCollectionEntry).not.toHaveBeenCalled();
  });

  it('returns structured statuses for manual entries', async () => {
    await expect(useBasketStore.getState().add(null)).resolves.toEqual({ status: 'invalid' });

    const existing = {
      id: 'entry-1',
      digits: '007',
      path: [{ row: 0, column: 0 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
    };
    mockStored = [existing];
    const duplicate = await useBasketStore.getState().add({ digits: '007', path: [] });
    expect(duplicate).toEqual({ status: 'duplicate', entry: existing });
    expect(saveCollectionEntry).not.toHaveBeenCalled();
  });

  it('saves a manual leading-zero pick with no coordinates and a fresh timestamp', async () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 10, 29, 9, 15));
    useBasketStore.setState({ isLoaded: true });
    const saved = {
      id: 'entry-manual',
      digits: '042',
      path: [],
      addedAt: new Date(2026, 10, 29, 9, 15).toISOString(),
      isFavorite: false,
    };
    saveCollectionEntry.mockResolvedValueOnce(saved);

    const result = await useBasketStore.getState().add({ digits: '042', path: [] });

    expect(saveCollectionEntry).toHaveBeenCalledWith({
      digits: '042',
      path: [],
      addedAt: '2026-11-29T01:15:00.000Z',
    }, undefined);
    expect(result).toEqual({ status: 'added', entry: saved });
    expect(useBasketStore.getState().activeEntries).toEqual([saved]);
  });

  it('treats a conflicting insert as a duplicate without overwriting metadata', async () => {
    const stored = {
      id: 'entry-1',
      digits: '123',
      path: [{ row: 2, column: 2 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
    };
    saveCollectionEntry.mockResolvedValueOnce(stored);

    const result = await useBasketStore.getState().add({
      digits: '123',
      path: [],
      addedAt: '2026-11-29T01:15:00.000Z',
    });

    expect(result).toEqual({ status: 'duplicate', entry: stored });
  });

  it('keeps the active Collection tab and query after a manual add', async () => {
    useBasketStore.setState({ isLoaded: true, collectionTab: 'favorites', query: '007' });

    await useBasketStore.getState().add({ digits: '007', path: [] });

    expect(getCollectionSnapshot).not.toHaveBeenCalled();
    expect(useBasketStore.getState()).toMatchObject({ collectionTab: 'favorites', query: '007' });
  });

  it('reports a SQLite failure without clearing the loaded view', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const current = {
      id: 'entry-1',
      digits: '074',
      path: [],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: false,
    };
    mockStored = [current];
    useBasketStore.setState({
      entries: [current],
      activeEntries: [current],
      isLoaded: true,
    });
    saveCollectionEntry.mockRejectedValueOnce(new Error('sqlite locked'));

    const result = await useBasketStore.getState().add({ digits: '123', path: [] });

    expect(result.status).toBe('error');
    expect(useBasketStore.getState().entries).toEqual([current]);
    expect(getCollectionSnapshot).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('saves a batch in one repository call', async () => {
    await useBasketStore.getState().addMany([
      combination('074'),
      combination('638'),
      combination('638'),
      null,
    ]);
    expect(saveCollectionEntries).toHaveBeenCalledTimes(1);
  });

  it('removes entries by stable ID', async () => {
    await useBasketStore.getState().remove('entry-1');
    expect(removeCollectionEntry).toHaveBeenCalledWith('entry-1', expect.any(String));

    await useBasketStore.getState().removeMany(['entry-1', 'entry-2']);
    expect(removeCollectionEntries).toHaveBeenCalledWith(
      ['entry-1', 'entry-2'],
      expect.any(String)
    );
  });

  it('clears SQLite collection rows', async () => {
    await useBasketStore.getState().clear();
    expect(clearCollection).toHaveBeenCalledWith(expect.any(String));
    expect(useBasketStore.getState().entries).toEqual([]);
  });

  it('toggles one favorite without reloading the view', async () => {
    mockStored = [
      { id: 'entry-1', ...combination('074'), isFavorite: false },
      { id: 'entry-2', ...combination('638'), isFavorite: false },
    ];
    await useBasketStore.getState().load();
    jest.clearAllMocks();

    await useBasketStore.getState().toggleFavorite('entry-1', true);

    expect(setCollectionFavorite).toHaveBeenCalledWith('entry-1', true);
    expect(getCollectionSnapshot).not.toHaveBeenCalled();
    expect(useBasketStore.getState().entries[0].isFavorite).toBe(true);
    expect(useBasketStore.getState().favoriteCount).toBe(1);
  });

  it('reverts a favorite toggle when the row no longer exists', async () => {
    mockStored = [{ id: 'entry-1', ...combination('074'), isFavorite: false }];
    await useBasketStore.getState().load();
    setCollectionFavorite.mockResolvedValueOnce(0);

    await useBasketStore.getState().toggleFavorite('entry-1', true);

    expect(getCollectionSnapshot).toHaveBeenCalledTimes(2);
    expect(useBasketStore.getState().entries[0].isFavorite).toBe(false);
  });

  it('switches All, Favorites, and Trash tabs and searches the loaded dataset', async () => {
    mockStored = [
      { id: 'active-fav', ...combination('074'), isFavorite: true },
      { id: 'active-other', ...combination('638'), isFavorite: false },
      {
        id: 'trash',
        ...combination('129'),
        isFavorite: true,
        deletedAt: '2026-01-02T00:00:00.000Z',
      },
    ];
    await useBasketStore.getState().load();

    await useBasketStore.getState().setCollectionTab('favorites');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['active-fav']);
    useBasketStore.getState().setQuery('470');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['active-fav']);

    useBasketStore.getState().setCollectionTab('trash');
    expect(useBasketStore.getState().entries).toEqual([]);
    useBasketStore.getState().setQuery('129');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['trash']);
    useBasketStore.getState().setCollectionTab('all');
    expect(useBasketStore.getState().entries).toEqual([]);
    useBasketStore.getState().setQuery('');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual([
      'active-fav',
      'active-other',
    ]);
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('sanitizes the query and retains exact search across in-memory mutations', async () => {
    mockStored = [
      { id: 'one', ...combination('123'), isFavorite: false },
      { id: 'two', ...combination('213'), isFavorite: false },
      { id: 'mismatch', ...combination('122'), isFavorite: false },
    ];
    await useBasketStore.getState().load();
    useBasketStore.getState().setQuery(' 1-2 3 ');

    expect(useBasketStore.getState().query).toBe('123');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['one', 'two']);

    useBasketStore.getState().applyEntryUpdates([
      { ...mockStored[2], digits: '321', isFavorite: true },
    ]);
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual([
      'one', 'two', 'mismatch',
    ]);

    useBasketStore.getState().setCollectionTab('favorites');
    expect(useBasketStore.getState().entries.map((entry) => entry.id)).toEqual(['mismatch']);
    useBasketStore.getState().setCollectionTab('trash');
    expect(useBasketStore.getState().entries).toEqual([]);
    useBasketStore.getState().setQuery('');
    expect(useBasketStore.getState().entries).toEqual([]);
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('reuses large Collection tab views without querying SQLite when switching repeatedly', async () => {
    mockStored = Array.from({ length: 5000 }, (_, index) => ({
      id: `entry-${index}`,
      digits: String(index % 1000).padStart(3, '0'),
      path: [],
      addedAt: new Date(2026, 0, 1 + (index % 28)).toISOString(),
      isFavorite: index % 5 === 0,
      ...(index % 20 === 0
        ? { deletedAt: new Date(2026, 1, 1).toISOString() }
        : {}),
    }));

    await useBasketStore.getState().load();
    const allView = useBasketStore.getState().entries;
    useBasketStore.getState().setCollectionTab('favorites');
    const favoritesView = useBasketStore.getState().entries;
    useBasketStore.getState().setCollectionTab('trash');
    const trashView = useBasketStore.getState().entries;

    for (let index = 0; index < 10; index += 1) {
      useBasketStore.getState().setCollectionTab('all');
      expect(useBasketStore.getState().entries).toBe(allView);
      useBasketStore.getState().setCollectionTab('favorites');
      expect(useBasketStore.getState().entries).toBe(favoritesView);
      useBasketStore.getState().setCollectionTab('trash');
      expect(useBasketStore.getState().entries).toBe(trashView);
    }

    expect(allView).toHaveLength(4750);
    expect(favoritesView).toHaveLength(750);
    expect(trashView).toHaveLength(250);
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('reads the full collection for sharing', async () => {
    mockStored = [
      { id: 'entry-1', ...combination('074'), isFavorite: false },
      {
        id: 'trash',
        ...combination('638'),
        isFavorite: false,
        deletedAt: '2026-01-02T00:00:00.000Z',
      },
    ];
    const entries = await useBasketStore.getState().getAllEntries();
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
    expect(entries).toEqual([mockStored[0]]);
  });

  it('loads Trash independently and keeps the global counts current', async () => {
    mockStored = [
      { id: 'active', ...combination('074'), isFavorite: true },
      {
        id: 'trashed',
        ...combination('638'),
        isFavorite: true,
        deletedAt: '2026-11-29T01:15:00.000Z',
      },
    ];

    await useBasketStore.getState().load();
    useBasketStore.getState().setCollectionTab('trash');

    expect(getCollectionSnapshot).toHaveBeenCalledWith({ includeTrashed: true });
    expect(useBasketStore.getState()).toMatchObject({
      entries: [mockStored[1]],
      totalCount: 1,
      favoriteCount: 1,
      trashCount: 1,
    });
    expect(getCollectionSnapshot).toHaveBeenCalledTimes(1);
  });

  it('keeps targeted bulk mutations synchronized with all in-memory views', async () => {
    mockStored = [
      { id: 'favorite', ...combination('074'), isFavorite: true },
      { id: 'permanent', ...combination('638'), isFavorite: false },
      { id: 'empty', ...combination('129'), isFavorite: false },
      { id: 'active', ...combination('501'), isFavorite: false },
    ];
    await useBasketStore.getState().load();
    jest.clearAllMocks();

    removeCollectionEntries.mockResolvedValueOnce(3);
    await useBasketStore.getState().removeMany(['favorite', 'permanent', 'empty']);
    expect(useBasketStore.getState()).toMatchObject({
      totalCount: 1,
      favoriteCount: 0,
      trashCount: 3,
      activeEntries: [expect.objectContaining({ id: 'active' })],
    });

    restoreCollectionEntries.mockResolvedValueOnce(1);
    await useBasketStore.getState().restoreMany(['favorite']);
    expect(useBasketStore.getState()).toMatchObject({
      totalCount: 2,
      favoriteCount: 1,
      trashCount: 2,
      favoriteEntries: [expect.objectContaining({ id: 'favorite' })],
    });

    deleteCollectionEntriesPermanently.mockResolvedValueOnce(1);
    await useBasketStore.getState().deleteManyPermanently(['permanent']);
    emptyCollectionTrash.mockResolvedValueOnce(1);
    await useBasketStore.getState().emptyTrash();

    expect(useBasketStore.getState()).toMatchObject({
      totalCount: 2,
      favoriteCount: 1,
      trashCount: 0,
      activeEntries: expect.arrayContaining([
        expect.objectContaining({ id: 'active' }),
        expect.objectContaining({ id: 'favorite', isFavorite: true }),
      ]),
      trashedEntries: [],
    });
    expect(getCollectionSnapshot).not.toHaveBeenCalled();
  });

  it('replaces collection rows on backup restore', async () => {
    await useBasketStore.getState().replaceAll(mockStored);
    expect(replaceCollectionEntries).toHaveBeenCalledWith(mockStored);
  });

  it('edits one visible entry in place without reloading', async () => {
    const original = {
      id: 'entry-1',
      ...combination('047'),
      addedAt: '2026-11-23T12:00:00.000Z',
      isFavorite: true,
    };
    const untouched = {
      id: 'entry-2',
      ...combination('007'),
      addedAt: '2026-11-23T12:01:00.000Z',
      isFavorite: true,
    };
    const updated = {
      ...original,
      digits: '007',
      path: [{ row: 0, column: 0 }],
    };
    const candidate = { digits: '007', path: [{ row: 0, column: 0 }] };
    useBasketStore.setState({
      entries: [original, untouched],
      activeEntries: [original, untouched],
      favoriteEntries: [original, untouched],
      trashedEntries: [],
      isLoaded: true,
      collectionTab: 'favorites',
      query: '007',
      totalCount: 2,
      favoriteCount: 2,
    });
    updateCollectionEntry.mockResolvedValueOnce({ status: 'updated', entry: updated });

    const result = await useBasketStore.getState().edit('entry-1', candidate);

    expect(result).toEqual({ status: 'updated', entry: updated });
    expect(updateCollectionEntry).toHaveBeenCalledWith('entry-1', candidate);
    expect(getCollectionSnapshot).not.toHaveBeenCalled();
    expect(useBasketStore.getState()).toMatchObject({
      entries: [updated, untouched],
      collectionTab: 'favorites',
      query: '007',
      totalCount: 2,
      favoriteCount: 2,
    });
  });

  it('removes an edited entry from the visible view when it no longer matches the query', async () => {
    const original = {
      id: 'entry-1',
      ...combination('007'),
      addedAt: '2026-11-23T12:00:00.000Z',
      isFavorite: false,
    };
    const untouched = {
      id: 'entry-2',
      ...combination('007'),
      addedAt: '2026-11-23T12:01:00.000Z',
      isFavorite: false,
    };
    const updated = { ...original, digits: '123', path: [] };
    useBasketStore.setState({
      entries: [original, untouched],
      activeEntries: [original, untouched],
      favoriteEntries: [],
      trashedEntries: [],
      isLoaded: true,
      collectionTab: 'all',
      query: '007',
      totalCount: 2,
      favoriteCount: 0,
    });
    updateCollectionEntry.mockResolvedValueOnce({ status: 'updated', entry: updated });

    await useBasketStore.getState().edit('entry-1', { digits: '123', path: [] });

    expect(useBasketStore.getState()).toMatchObject({
      entries: [untouched],
      query: '007',
      totalCount: 2,
      favoriteCount: 0,
    });
  });

  it('keeps the current view when an edit is rejected or fails', async () => {
    const entry = {
      id: 'entry-1',
      ...combination('047'),
      addedAt: '2026-11-23T12:00:00.000Z',
      isFavorite: false,
    };
    useBasketStore.setState({
      entries: [entry],
      activeEntries: [entry],
      favoriteEntries: [],
      trashedEntries: [],
      isLoaded: true,
      collectionTab: 'all',
      query: '',
      totalCount: 1,
      favoriteCount: 0,
    });
    const duplicate = { status: 'duplicate', entry: { id: 'entry-2' } };
    updateCollectionEntry.mockResolvedValueOnce(duplicate);

    await expect(
      useBasketStore.getState().edit('entry-1', { digits: '123', path: [] })
    ).resolves.toEqual(duplicate);
    expect(useBasketStore.getState().entries).toEqual([entry]);

    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('SQLite failed');
    updateCollectionEntry.mockRejectedValueOnce(error);

    await expect(
      useBasketStore.getState().edit('entry-1', { digits: '123', path: [] })
    ).resolves.toEqual({ status: 'error', error });
    expect(consoleError).toHaveBeenCalledWith('Failed to edit selection basket entry:', error);
    expect(useBasketStore.getState().entries).toEqual([entry]);
    consoleError.mockRestore();
  });

  it('rejects an edit with no stable ID before touching SQLite', async () => {
    const result = await useBasketStore.getState().edit('', { digits: '123', path: [] });

    expect(result).toEqual({ status: 'invalid' });
    expect(updateCollectionEntry).not.toHaveBeenCalled();
  });
});
