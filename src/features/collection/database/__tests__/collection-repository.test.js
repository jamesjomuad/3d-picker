import { loadBasket } from '@/services/basket-storage';

import {
  CREATE_COLLECTION_TABLE_SQL,
  COLLECTION_MIGRATION_STATEMENTS,
} from '@/features/collection/database/collection-schema';
import { resetResultsDatabaseForTests } from '@/features/results/database/results-database';
import {
  clearCollection,
  createCollectionId,
  getCollectionSnapshot,
  removeCollectionEntries,
  removeCollectionEntry,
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
  it('creates the shared schema at version 4 with Collection tables and indexes', async () => {
    await getCollectionSnapshot();

    expect(__dbState.userVersion).toBe(4);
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

  it('removes individual, bulk, and all entries', async () => {
    await saveCollectionEntries([
      { id: 'item-a', digits: '047', path },
      { id: 'item-b', digits: '089', path },
      { id: 'item-c', digits: '123', path },
    ]);

    await removeCollectionEntry('item-a');
    await removeCollectionEntries(['item-b']);
    expect((await getCollectionSnapshot()).entries.map((entry) => entry.digits)).toEqual(['123']);

    await clearCollection();
    expect((await getCollectionSnapshot()).entries).toEqual([]);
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
    });
    expect(entries.find((entry) => entry.id === 'entry-2')).toEqual({
      id: 'entry-2',
      digits: '089',
      path: [{ row: 1, column: 1 }],
      addedAt: '2026-01-02T00:00:00.000Z',
      isFavorite: false,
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
