import { loadBasket } from '@/services/basket-storage';

import {
  CREATE_COLLECTION_TABLE_SQL,
  COLLECTION_MIGRATION_STATEMENTS,
} from '@/features/collection/database/collection-schema';
import { resetResultsDatabaseForTests } from '@/features/results/database/results-database';
import {
  clearCollection,
  createCollectionId,
  deleteCollectionEntriesPermanently,
  deleteCollectionEntryPermanently,
  emptyCollectionTrash,
  getAllCollectionEntries,
  getCollectionEntriesByDigits,
  getCollectionSnapshot,
  importCollectionCombinations,
  moveCollectionEntriesToToday,
  removeCollectionEntries,
  removeCollectionEntry,
  replaceCollectionDigits,
  restoreCollectionEntries,
  restoreCollectionEntry,
  resetCollectionMigrationForTests,
  saveCollectionEntries,
  saveCollectionEntry,
  setCollectionFavorite,
  updateCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { __database, __dbState, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';
import { groupBasketEntries } from '@/utils/basket-grouping';

const path = [{ row: 4, column: 3 }];
let mockLegacyEntries = [];

jest.mock('@/services/basket-storage', () => ({
  loadBasket: jest.fn(async () => mockLegacyEntries),
  saveBasket: jest.fn(async () => {}),
}));

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  resetCollectionMigrationForTests();
  mockLegacyEntries = [];
  loadBasket.mockClear();
  loadBasket.mockImplementation(async () => mockLegacyEntries);
});

describe('collection repository', () => {
  it('creates the shared schema at version 15 with Results, Collection and tag tables', async () => {
    await getCollectionSnapshot();

    expect(__dbState.userVersion).toBe(15);
    expect(CREATE_COLLECTION_TABLE_SQL).toContain('CREATE TABLE IF NOT EXISTS collection_items');
    expect(COLLECTION_MIGRATION_STATEMENTS.join('\n')).toContain(
      'idx_collection_favorite_added_at'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'ALTER TABLE collection_items ADD COLUMN source_json TEXT'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'ALTER TABLE collection_items ADD COLUMN matched_result_id TEXT'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'ALTER TABLE collection_items ADD COLUMN matched_result_numbers TEXT'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'ALTER TABLE collection_items ADD COLUMN match_is_read INTEGER NOT NULL DEFAULT 1'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'ALTER TABLE collection_items ADD COLUMN deleted_at TEXT'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'idx_collection_deleted_added_at'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'CREATE TABLE IF NOT EXISTS tags'
    );
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n')).toContain(
      'CREATE TABLE IF NOT EXISTS taggables'
    );
  });

  it('upgrades existing rows as active without changing their saved data', async () => {
    __dbState.userVersion = 5;
    __dbState.collectionRows.set('legacy-item', {
      id: 'legacy-item',
      combination: '047',
      coordinates: JSON.stringify(path),
      search_text: '047d5',
      added_at: '2026-01-02T00:00:00.000Z',
      is_favorite: 1,
      source_json: null,
    });

    const snapshot = await getCollectionSnapshot();

    expect(__dbState.userVersion).toBe(15);
    expect(snapshot).toMatchObject({
      entries: [
        {
          id: 'legacy-item',
          digits: '047',
          path,
          addedAt: '2026-01-02T00:00:00.000Z',
          isFavorite: true,
        },
      ],
      totalCount: 1,
      favoriteCount: 1,
      trashCount: 0,
    });

  });

  it('treats persisted matches as read when upgrading from schema version 14', async () => {
    __dbState.userVersion = 14;
    __dbState.collectionRows.set('legacy-match', {
      id: 'legacy-match',
      combination: '037',
      coordinates: JSON.stringify(path),
      search_text: '037d10',
      added_at: '2026-01-02T00:00:00.000Z',
      is_favorite: 0,
      created_at: '2026-01-02T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
      source_json: null,
      matched_result_id: 'old-result',
      matched_draw_date: '2026-01-01',
      matched_game_code: '3d_lotto_2pm',
      matched_at: '2026-01-01T14:00:00.000Z',
      matched_result_numbers: '037',
      deleted_at: null,
    });

    const snapshot = await getCollectionSnapshot();

    expect(snapshot.entries[0]).toMatchObject({
      match: { resultId: 'old-result', drawDate: '2026-01-01', numbers: '037' },
      matchIsRead: true,
      isMatchUnread: false,
    });
    expect(__dbState.collectionRows.get('legacy-match').match_is_read).toBe(1);
  });

  it('keeps Trash entries across database reopen with no age-based cleanup', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-03T00:00:00.000Z'));
    try {
      await saveCollectionEntry({
        id: 'old-trashed-item',
        digits: '047',
        path,
        addedAt: '2026-01-01T00:00:00.000Z',
      });
      await removeCollectionEntry('old-trashed-item');

      jest.setSystemTime(new Date('2056-01-03T00:00:00.000Z'));
      resetResultsDatabaseForTests();
      resetCollectionMigrationForTests();

      const snapshot = await getCollectionSnapshot({ trashedOnly: true });
      expect(snapshot.trashCount).toBe(1);
      expect(snapshot.entries[0]).toMatchObject({
        id: 'old-trashed-item',
        digits: '047',
        addedAt: '2026-01-01T00:00:00.000Z',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('preserves leading zeros, coordinates, timestamps, and stable IDs', async () => {
    await saveCollectionEntry({
      digits: '005',
      path,
      addedAt: '2026-01-02T00:00:00.000Z',
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: expect.stringMatching(/^basket-/),
      digits: '005',
      path,
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: false,
    });
    expect(entries[0].id).not.toBe('005');
  });

  it('moves selected active rows with one timestamp, preserving metadata across reopen', async () => {
    await saveCollectionEntry({ id: 'one', digits: '007', path, addedAt: '2026-01-01T00:00:00.000Z', isFavorite: true });
    await saveCollectionEntry({ id: 'two', digits: '123', path, addedAt: '2026-01-02T00:00:00.000Z' });
    await saveCollectionEntry({ id: 'untouched', digits: '456', path, addedAt: '2026-01-03T00:00:00.000Z' });
    await saveCollectionEntry({ id: 'trash', digits: '789', path, addedAt: '2026-01-04T00:00:00.000Z' });
    await removeCollectionEntry('trash');
    __dbState.collectionRows.get('one').matched_result_id = 'result';
    const before = new Map([...__dbState.collectionRows].map(([id, row]) => [id, { ...row }]));
    const timestamp = '2026-12-07T04:05:06.000Z';
    __database.withExclusiveTransactionAsync.mockClear();

    expect(await moveCollectionEntriesToToday(['one', 'two', 'one', 'trash', 'missing'], timestamp))
      .toEqual(['one', 'two']);
    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    for (const id of ['one', 'two']) {
      expect(__dbState.collectionRows.get(id)).toEqual({
        ...before.get(id), added_at: timestamp, updated_at: timestamp,
      });
    }
    expect(__dbState.collectionRows.get('untouched')).toEqual(before.get('untouched'));
    expect(__dbState.collectionRows.get('trash')).toEqual(before.get('trash'));

    resetResultsDatabaseForTests();
    resetCollectionMigrationForTests();
    const snapshot = await getCollectionSnapshot({ includeTrashed: true });
    expect(snapshot.entries.find((entry) => entry.id === 'one')).toMatchObject({
      digits: '007', path, addedAt: timestamp, isFavorite: true, match: { resultId: 'result' },
    });
    expect(snapshot.entries.find((entry) => entry.id === 'two').addedAt).toBe(timestamp);
  });

  it('rolls back a move when any selected update fails', async () => {
    await saveCollectionEntry({ id: 'one', digits: '007', path });
    await saveCollectionEntry({ id: 'two', digits: '123', path });
    const before = new Map([...__dbState.collectionRows].map(([id, row]) => [id, { ...row }]));
    const run = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/SET added_at = \?/i.test(sql) && params[2] === 'two') throw new Error('disk full');
      return run(sql, params);
    });
    await expect(moveCollectionEntriesToToday(['one', 'two'])).rejects.toThrow('disk full');
    expect(__dbState.collectionRows).toEqual(before);
  });

  it('retries a move after a transient SQLite busy error', async () => {
    await saveCollectionEntry({ id: 'one', digits: '007', path });
    __database.withExclusiveTransactionAsync.mockClear();
    __database.withExclusiveTransactionAsync
      .mockRejectedValueOnce(new Error('Error code 5: database is locked'));
    const timestamp = '2026-12-07T04:05:06.000Z';

    await expect(moveCollectionEntriesToToday(['one'], timestamp)).resolves.toEqual(['one']);

    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(2);
    expect(__dbState.collectionRows.get('one')).toMatchObject({
      added_at: timestamp,
      updated_at: timestamp,
    });
  });

  it('retries a Collection snapshot after a transient SQLite busy error', async () => {
    await getCollectionSnapshot();
    __database.getAllAsync.mockClear();
    __database.getAllAsync.mockRejectedValueOnce(
      new Error('Error code 5: database is locked')
    );

    await expect(getCollectionSnapshot()).resolves.toMatchObject({
      entries: [],
      totalCount: 0,
    });

    expect(__database.getAllAsync).toHaveBeenCalledTimes(2);
  });

  it('replaces selected digits atomically, skips conflicts and preserves metadata across reopen', async () => {
    const saved = [
      ['one', '012'], ['existing-conflict', '123'], ['existing', '423'],
      ['batch-one', '101'], ['batch-two', '104'], ['trash-conflict', '151'],
      ['trash', '454'], ['untouched', '999'],
    ];
    for (const [id, digits] of saved) {
      await saveCollectionEntry({ id, digits, path, addedAt: '2026-01-01T00:00:00.000Z', isFavorite: id === 'one' });
    }
    await removeCollectionEntry('trash');
    __dbState.collectionRows.get('one').matched_result_id = 'result';
    const before = new Map([...__dbState.collectionRows].map(([id, row]) => [id, { ...row }]));
    const selected = saved.filter(([id]) => !['existing', 'untouched'].includes(id))
      .map(([id, digits]) => ({ id, digits }));
    __database.withExclusiveTransactionAsync.mockClear();

    const result = await replaceCollectionDigits(selected, '1', '4');
    expect(result.entries.map(({ id, digits }) => [id, digits])).toEqual([['one', '042']]);
    expect(result).toMatchObject({ conflictCount: 4, unavailableCount: 1 });
    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    const updated = __dbState.collectionRows.get('one');
    expect(updated).toEqual({ ...before.get('one'), combination: '042', search_text: '042d5', updated_at: expect.any(String) });
    for (const id of saved.map(([id]) => id).filter((id) => id !== 'one')) {
      expect(__dbState.collectionRows.get(id)).toEqual(before.get(id));
    }

    resetResultsDatabaseForTests();
    resetCollectionMigrationForTests();
    const snapshot = await getCollectionSnapshot({ includeTrashed: true });
    expect(snapshot.entries.find((entry) => entry.id === 'one')).toMatchObject({
      digits: '042', path, addedAt: '2026-01-01T00:00:00.000Z', isFavorite: true, match: { resultId: 'result' },
    });
  });

  it('skips stale selections and rolls back if any replacement fails', async () => {
    await saveCollectionEntry({ id: 'one', digits: '123', path });
    await saveCollectionEntry({ id: 'two', digits: '112', path });
    const before = new Map([...__dbState.collectionRows].map(([id, row]) => [id, { ...row }]));
    const run = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/SET combination = \?, search_text/i.test(sql) && params[3] === 'two') throw new Error('disk full');
      return run(sql, params);
    });
    await expect(replaceCollectionDigits([{ id: 'one', digits: '123' }, { id: 'two', digits: '112' }], '1', '4'))
      .rejects.toThrow('disk full');
    expect(__dbState.collectionRows).toEqual(before);
    expect(await replaceCollectionDigits([{ id: 'one', digits: '111' }], '1', '4'))
      .toMatchObject({ entries: [], unavailableCount: 1 });
  });

  it('rejects duplicate digits without changing the original timestamp', async () => {
    await saveCollectionEntry({ digits: '047', path, addedAt: '2026-01-01T00:00:00.000Z' });
    await saveCollectionEntry({ digits: '047', path, addedAt: '2026-02-01T00:00:00.000Z' });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0].addedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('batch save dedupes and stays in one transaction', async () => {
    const result = await saveCollectionEntries([
      { digits: '047', path },
      { digits: '047', path },
      { digits: '089', path },
    ]);

    expect(result).toHaveLength(2);
    expect((await getCollectionSnapshot()).entries).toHaveLength(2);
  });

  it('imports only new digits, preserving active and trashed rows and their metadata', async () => {
    await saveCollectionEntry({ id: 'existing', digits: '618', path, addedAt: '2026-01-01T00:00:00.000Z', isFavorite: true });
    await saveCollectionEntry({ id: 'trash', digits: '012', path, addedAt: '2026-01-02T00:00:00.000Z' });
    await removeCollectionEntry('trash');
    __dbState.collectionRows.get('existing').matched_result_id = 'match';
    const before = [...__dbState.collectionRows.values()].map((row) => ({ ...row }));

    const imported = await importCollectionCombinations(['618', '012', '007', '000', '007']);

    expect(imported.map((entry) => entry.digits)).toEqual(['007', '000']);
    expect(imported.every((entry) => entry.match === undefined)).toBe(true);
    expect(imported).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: expect.stringMatching(/^basket-/), digits: '007', path: [], isFavorite: false }),
    ]));
    for (const row of before) expect(__dbState.collectionRows.get(row.id)).toEqual(row);
    const snapshot = await getCollectionSnapshot({ includeTrashed: true });
    expect(snapshot).toMatchObject({ totalCount: 3, favoriteCount: 1, trashCount: 1 });
    expect(groupBasketEntries(imported)[0]).toMatchObject({ title: 'Today', count: 2 });
    expect(await importCollectionCombinations(['007', '000'])).toEqual([]);
  });

  it('checks exact active and trashed combinations in one SQLite query', async () => {
    await saveCollectionEntry({ id: 'active', digits: '007', path });
    await saveCollectionEntry({ id: 'trashed', digits: '070', path });
    await removeCollectionEntry('trashed');
    __database.getAllAsync.mockClear();

    const matches = await getCollectionEntriesByDigits(['007', '070', '700', '007']);

    expect(matches.map((entry) => [entry.digits, Boolean(entry.deletedAt)]).sort()).toEqual([
      ['007', false],
      ['070', true],
    ].sort());
    expect(__database.getAllAsync).toHaveBeenCalledTimes(1);
    expect(__database.getAllAsync.mock.calls[0][0]).toMatch(/combination IN \(\?, \?, \?\)/);
    expect(__database.getAllAsync.mock.calls[0][1]).toEqual(['007', '070', '700']);
    await expect(getCollectionEntriesByDigits(['12A'])).rejects.toThrow(
      'Lookup contains an invalid combination.'
    );
  });

  it('rolls back the entire import when an insert fails', async () => {
    await getCollectionSnapshot();
    const run = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/INSERT INTO collection_items/i.test(sql) && params[1] === '012') {
        throw new Error('disk full');
      }
      return run(sql, params);
    });

    await expect(importCollectionCombinations(['007', '012'])).rejects.toThrow('disk full');
    expect((await getCollectionSnapshot()).entries).toEqual([]);
  });

  it('preserves Results source metadata for new permutations and skips existing entries', async () => {
    await saveCollectionEntry({ id: 'existing', digits: '007', path, isFavorite: true });
    const before = { ...__dbState.collectionRows.get('existing') };
    const source = { type: 'results', drawDate: '2026-11-28', slot: '9PM' };
    const saved = await importCollectionCombinations(['007', '070', '700'], { source });

    expect(saved.map((entry) => entry.digits)).toEqual(['070', '700']);
    expect(saved[0]).toMatchObject({ digits: '070', path: [], source, isFavorite: false });
    expect(__dbState.collectionRows.get('existing')).toEqual(before);
    expect((await getCollectionSnapshot()).entries.find((entry) => entry.digits === '070')).toMatchObject({ source });
  });

  it('returns bulk-operation results when SQLite transaction callbacks return void', async () => {
    await getCollectionSnapshot();
    __database.withExclusiveTransactionAsync.mockImplementation(async (callback) => {
      await callback(__database);
    });

    const saved = await saveCollectionEntries([
      { id: 'bulk-a', digits: '047', path },
      { id: 'bulk-b', digits: '089', path },
    ]);
    expect(saved.map((entry) => entry.id)).toEqual(['bulk-a', 'bulk-b']);

    expect(await removeCollectionEntries(['bulk-a', 'bulk-b'])).toBe(2);
    expect(await restoreCollectionEntries(['bulk-a', 'bulk-b'])).toBe(2);
    expect(await removeCollectionEntries(['bulk-a', 'bulk-b'])).toBe(2);
    expect(await deleteCollectionEntriesPermanently(['bulk-a', 'bulk-b'])).toBe(2);

    await saveCollectionEntry({ id: 'bulk-active', digits: '123', path });
    expect(await clearCollection()).toBe(1);
  });

  it('toggles one favorite and filters favorites and coordinate search', async () => {
    await saveCollectionEntries([
      { id: 'item-a', digits: '047', path: [{ row: 0, column: 0 }], addedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'item-b', digits: '089', path: [{ row: 1, column: 2 }], addedAt: '2026-01-01T00:00:00.000Z' },
    ]);

    const changed = await setCollectionFavorite('item-b', true);
    expect(changed).toBe(1);

    const favorites = await getCollectionSnapshot({ favoritesOnly: true });
    expect(favorites.entries.map((entry) => entry.digits)).toEqual(['089']);
    expect(favorites.favoriteCount).toBe(1);

    const searched = await getCollectionSnapshot({ favoritesOnly: true, query: 'c2' });
    expect(searched.entries.map((entry) => entry.digits)).toEqual(['089']);

    const afterUnfavorite = await getCollectionSnapshot({ favoritesOnly: true });
    await setCollectionFavorite('item-b', false);
    expect(afterUnfavorite.entries).toHaveLength(1);
    expect((await getCollectionSnapshot({ favoritesOnly: true })).entries).toHaveLength(0);
  });

  it('does not change addedAt when favorite changes', async () => {
    await saveCollectionEntry({ id: 'item-a', digits: '047', path, addedAt: '2026-01-02T00:00:00.000Z' });
    await setCollectionFavorite('item-a', true);

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].addedAt).toBe('2026-01-02T00:00:00.000Z');
    expect(entries[0].isFavorite).toBe(true);
  });

  it('soft-deletes individual, bulk, and all active entries', async () => {
    await saveCollectionEntries([
      { id: 'item-a', digits: '047', path },
      { id: 'item-b', digits: '089', path },
      { id: 'item-c', digits: '123', path },
    ]);

    await removeCollectionEntry('item-a');
    await removeCollectionEntries(['item-b']);
    expect((await getCollectionSnapshot()).entries.map((entry) => entry.digits)).toEqual(['123']);
    expect(
      (await getCollectionSnapshot({ trashedOnly: true })).entries.map((entry) => entry.digits)
    ).toEqual(['089', '047']);

    await clearCollection();
    expect((await getCollectionSnapshot()).entries).toEqual([]);
    expect((await getCollectionSnapshot({ trashedOnly: true })).trashCount).toBe(3);
  });

  it('restores favorites with their original data and permanently deletes Trash only', async () => {
    const source = {
      type: 'results',
      drawDate: '2026-11-28',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
    };
    await saveCollectionEntries([
      {
        id: 'favorite-item',
        digits: '047',
        path,
        addedAt: '2026-01-02T00:00:00.000Z',
        isFavorite: true,
        source,
      },
      { id: 'active-item', digits: '089', path: [] },
    ]);
    Object.assign(__dbState.collectionRows.get('favorite-item'), {
      matched_result_id: 'result-1',
      matched_draw_date: '2026-11-28',
      matched_game_code: '3d_lotto_9pm',
      matched_at: '2026-11-29T00:00:00.000Z',
      matched_result_numbers: '740',
    });

    expect(await removeCollectionEntry('favorite-item')).toBe(1);
    const trashSnapshot = await getCollectionSnapshot({ trashedOnly: true });
    expect(trashSnapshot.entries[0]).toMatchObject({
      id: 'favorite-item',
      digits: '047',
      path,
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: true,
      source,
      match: {
        resultId: 'result-1',
        drawDate: '2026-11-28',
        gameCode: '3d_lotto_9pm',
        at: '2026-11-29T00:00:00.000Z',
        numbers: '740',
      },
      deletedAt: expect.any(String),
    });
    expect((await getCollectionSnapshot()).entries.map((entry) => entry.id)).toEqual([
      'active-item',
    ]);
    expect((await getCollectionSnapshot({ favoritesOnly: true })).entries).toEqual([]);

    expect(await restoreCollectionEntry('favorite-item')).toBe(1);
    expect((await getCollectionSnapshot({ favoritesOnly: true })).entries[0]).toMatchObject({
      id: 'favorite-item',
      digits: '047',
      path,
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: true,
      source,
    });
    expect(__dbState.collectionRows.get('favorite-item').matched_result_id).toBe('result-1');
    expect(__dbState.collectionRows.get('favorite-item').matched_result_numbers).toBe('740');
    expect(__dbState.collectionRows.size).toBe(2);

    await removeCollectionEntries(['favorite-item', 'active-item']);
    expect(await restoreCollectionEntries(['favorite-item', 'active-item'])).toBe(2);

    await removeCollectionEntry('favorite-item');
    expect(await deleteCollectionEntryPermanently('active-item')).toBe(0);
    expect(await deleteCollectionEntryPermanently('favorite-item')).toBe(1);

    await saveCollectionEntry({ id: 'bulk-item', digits: '123', path: [] });
    await removeCollectionEntry('bulk-item');
    expect(await deleteCollectionEntriesPermanently(['bulk-item', 'active-item'])).toBe(1);
    expect((await getCollectionSnapshot()).entries.map((entry) => entry.id)).toEqual([
      'active-item',
    ]);
  });

  it('filters searches by active and Trash state and empties only Trash', async () => {
    await saveCollectionEntries([
      {
        id: 'active-coordinate',
        digits: '047',
        path: [{ row: 1, column: 2 }],
        isFavorite: true,
      },
      {
        id: 'trashed-coordinate',
        digits: '089',
        path: [{ row: 1, column: 2 }],
      },
      { id: 'active-other', digits: '123', path: [] },
    ]);
    await removeCollectionEntry('trashed-coordinate');

    expect((await getCollectionSnapshot({ query: 'c2' })).entries.map((entry) => entry.id)).toEqual([
      'active-coordinate',
    ]);
    expect(
      (await getCollectionSnapshot({ favoritesOnly: true, query: 'c2' })).entries.map(
        (entry) => entry.id
      )
    ).toEqual(['active-coordinate']);
    expect(
      (await getCollectionSnapshot({ trashedOnly: true, query: 'c2' })).entries.map(
        (entry) => entry.id
      )
    ).toEqual(['trashed-coordinate']);
    expect((await getAllCollectionEntries()).map((entry) => entry.id).sort()).toEqual([
      'active-coordinate',
      'active-other',
    ]);

    expect(await emptyCollectionTrash()).toBe(1);
    expect((await getCollectionSnapshot({ trashedOnly: true })).entries).toEqual([]);
    expect((await getCollectionSnapshot()).entries.map((entry) => entry.id).sort()).toEqual([
      'active-coordinate',
      'active-other',
    ]);
  });

  it('imports legacy basket entries once with default favorites', async () => {
    mockLegacyEntries = [
      { digits: '037', path, addedAt: '2026-01-01T00:00:00.000Z' },
      { digits: '005', path },
    ];

    const first = await getCollectionSnapshot();
    expect(first.entries).toHaveLength(2);
    expect(first.entries.every((entry) => entry.isFavorite === false)).toBe(true);
    expect(first.entries.every((entry) => entry.id.startsWith('basket-'))).toBe(true);

    mockLegacyEntries = [{ digits: '999', path }];
    const second = await getCollectionSnapshot();
    expect(loadBasket).toHaveBeenCalledTimes(1);
    expect(second.entries.map((entry) => entry.digits).sort()).toEqual(['005', '037']);
  });

  it('creates deterministic IDs independent of digits alone', () => {
    const entry = { digits: '005', path, addedAt: '2026-01-01T00:00:00.000Z' };
    expect(createCollectionId(entry)).toBe(createCollectionId({ ...entry }));
    expect(createCollectionId(entry)).not.toBe('005');
  });

  it('persists a manual pick with no coordinates as a valid empty path', async () => {
    const saved = await saveCollectionEntry({
      digits: '007',
      path: [],
      addedAt: '2026-01-02T00:00:00.000Z',
    });

    const { entries } = await getCollectionSnapshot();
    expect(saved).toMatchObject({ digits: '007', path: [], isFavorite: false });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: expect.stringMatching(/^basket-/),
      digits: '007',
      path: [],
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: false,
    });
    expect((await getCollectionSnapshot({ query: '007' })).entries).toHaveLength(1);
  });

  it('leaves an existing manual entry untouched on a duplicate attempt', async () => {
    await saveCollectionEntry({
      id: 'manual-original',
      digits: '042',
      path: [{ row: 3, column: 1 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
    });
    await saveCollectionEntry({
      digits: '042',
      path: [],
      addedAt: '2026-11-29T00:00:00.000Z',
      isFavorite: false,
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual({
      id: 'manual-original',
      digits: '042',
      path: [{ row: 3, column: 1 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
      matchIsRead: true,
      isMatchUnread: false,
    });
  });

  it('keeps manual entries across a database restart without re-importing legacy data', async () => {
    await saveCollectionEntry({
      digits: '007',
      path: [],
      addedAt: '2026-01-02T00:00:00.000Z',
    });

    const callsBeforeRestart = loadBasket.mock.calls.length;
    resetResultsDatabaseForTests();
    resetCollectionMigrationForTests();

    const { entries } = await getCollectionSnapshot();
    expect(loadBasket).toHaveBeenCalledTimes(callsBeforeRestart);
    expect(entries.map((entry) => entry.digits)).toEqual(['007']);
    expect(entries[0].path).toEqual([]);
  });

  it('groups, favorites, searches, and removes manual picks like generated picks', async () => {
    const now = new Date(2026, 10, 29, 12, 0);
    jest.useFakeTimers().setSystemTime(now);
    try {
      const saved = await saveCollectionEntry({ digits: '123', path: [] });
      const { entries } = await getCollectionSnapshot();

      const sections = groupBasketEntries(entries, now);
      expect(sections[0]).toMatchObject({ title: 'Today', count: 1 });
      expect(sections[0].data[0]).toMatchObject({ digits: '123', path: [] });

      await setCollectionFavorite(saved.id, true);
      expect((await getCollectionSnapshot({ favoritesOnly: true })).entries).toHaveLength(1);
      expect((await getCollectionSnapshot({ query: '123' })).entries).toHaveLength(1);

      await removeCollectionEntry(saved.id);
      expect((await getCollectionSnapshot()).entries).toEqual([]);
      expect((await getCollectionSnapshot({ trashedOnly: true })).entries).toMatchObject([
        { id: saved.id, digits: '123', addedAt: saved.addedAt, path: [] },
      ]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('persists Results source metadata with the winning digits', async () => {
    const source = {
      type: 'results',
      drawDate: '2026-11-28',
      drawTime: '21:00',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
      gameName: '3D Lotto',
    };
    const saved = await saveCollectionEntry({
      digits: '007',
      path: [],
      addedAt: '2026-11-29T01:15:00.000Z',
      source,
    });

    expect(saved).toMatchObject({ digits: '007', path: [], source });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: saved.id,
      digits: '007',
      addedAt: '2026-11-29T01:15:00.000Z',
      source,
    });
    expect((await getCollectionSnapshot({ query: '007' })).entries).toHaveLength(1);
  });

  it('keeps the original Results source and timestamp on a duplicate attempt', async () => {
    const originalSource = {
      type: 'results',
      drawDate: '2026-11-28',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
    };
    await saveCollectionEntry({
      id: 'results-original',
      digits: '042',
      path: [],
      addedAt: '2026-11-28T12:00:00.000Z',
      source: originalSource,
    });
    await saveCollectionEntry({
      digits: '042',
      path: [],
      addedAt: '2026-11-29T01:15:00.000Z',
      source: {
        type: 'results',
        drawDate: '2026-11-29',
        slot: '2PM',
        gameCode: '3d_lotto_2pm',
      },
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: 'results-original',
      digits: '042',
      addedAt: '2026-11-28T12:00:00.000Z',
      source: originalSource,
    });
  });

  it('keeps legacy entries without source metadata unchanged', async () => {
    await saveCollectionEntry({
      id: 'legacy-entry',
      digits: '123',
      path: [],
      addedAt: '2026-01-01T00:00:00.000Z',
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries[0]).toEqual({
      id: 'legacy-entry',
      digits: '123',
      path: [],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: false,
      matchIsRead: true,
      isMatchUnread: false,
    });
    expect(entries[0]).not.toHaveProperty('source');
  });

  it('edits one entry by stable ID and preserves leading zeros and metadata', async () => {
    const source = {
      type: 'results',
      drawDate: '2026-11-28',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
    };
    await saveCollectionEntry({
      id: 'entry-1',
      digits: '047',
      path: [{ row: 0, column: 0 }],
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: true,
      source,
    });

    const result = await updateCollectionEntry('entry-1', {
      digits: '007',
      path: [{ row: 1, column: 2 }],
    });
    expect(result).toMatchObject({
      status: 'updated',
      entry: {
        id: 'entry-1',
        digits: '007',
        path: [{ row: 1, column: 2 }],
        addedAt: '2026-01-02T00:00:00.000Z',
        isFavorite: true,
        source,
      },
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toEqual(result.entry);
    expect((await getCollectionSnapshot({ query: '007' })).entries).toHaveLength(1);
    expect((await getCollectionSnapshot({ favoritesOnly: true })).entries).toHaveLength(1);
  });

  it('clears optional coordinates without changing the digits', async () => {
    await saveCollectionEntry({
      id: 'entry-1',
      digits: '042',
      path,
      addedAt: '2026-01-02T00:00:00.000Z',
    });

    const result = await updateCollectionEntry('entry-1', { digits: '042', path: [] });
    expect(result.status).toBe('updated');
    expect(result.entry.path).toEqual([]);

    const { entries } = await getCollectionSnapshot();
    expect(entries[0]).toMatchObject({ id: 'entry-1', digits: '042', path: [] });
  });

  it('rejects an edit into an existing combination without changing either entry', async () => {
    const originalSource = {
      type: 'results',
      drawDate: '2026-11-28',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
    };
    await saveCollectionEntry({
      id: 'entry-1',
      digits: '047',
      path: [{ row: 0, column: 0 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
      source: originalSource,
    });
    await saveCollectionEntry({
      id: 'entry-2',
      digits: '089',
      path: [{ row: 1, column: 1 }],
      addedAt: '2026-01-02T00:00:00.000Z',
    });

    const result = await updateCollectionEntry('entry-1', {
      digits: '089',
      path: [{ row: 2, column: 2 }],
    });
    expect(result).toMatchObject({ status: 'duplicate', entry: { id: 'entry-2' } });

    const { entries } = await getCollectionSnapshot();
    expect(entries).toHaveLength(2);
    expect(entries.find((entry) => entry.id === 'entry-1')).toEqual({
      id: 'entry-1',
      digits: '047',
      path: [{ row: 0, column: 0 }],
      addedAt: '2026-01-01T00:00:00.000Z',
      isFavorite: true,
      source: originalSource,
      matchIsRead: true,
      isMatchUnread: false,
    });
    expect(entries.find((entry) => entry.id === 'entry-2')).toEqual({
      id: 'entry-2',
      digits: '089',
      path: [{ row: 1, column: 1 }],
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: false,
      matchIsRead: true,
      isMatchUnread: false,
    });
  });

  it('reports missing and invalid edit targets without writing', async () => {
    await expect(updateCollectionEntry('missing', { digits: '123', path: [] })).resolves.toEqual({
      status: 'missing',
    });
    await expect(updateCollectionEntry('entry-1', { digits: '12', path: [] })).resolves.toEqual({
      status: 'invalid',
    });
    expect((await getCollectionSnapshot()).entries).toEqual([]);
  });

  it('keeps edited entries across a database restart', async () => {
    await saveCollectionEntry({
      id: 'entry-1',
      digits: '047',
      path: [],
      addedAt: '2026-01-02T00:00:00.000Z',
    });
    await updateCollectionEntry('entry-1', {
      digits: '007',
      path: [{ row: 4, column: 3 }],
    });

    const callsBeforeRestart = loadBasket.mock.calls.length;
    resetResultsDatabaseForTests();
    resetCollectionMigrationForTests();

    const { entries } = await getCollectionSnapshot();
    expect(loadBasket).toHaveBeenCalledTimes(callsBeforeRestart);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: 'entry-1',
      digits: '007',
      path: [{ row: 4, column: 3 }],
      addedAt: '2026-01-02T00:00:00.000Z',
    });
  });
});
