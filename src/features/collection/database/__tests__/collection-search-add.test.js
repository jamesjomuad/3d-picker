import {
  getCollectionEntryByDigits,
  getCollectionSnapshot,
  removeCollectionEntry,
  resetCollectionMigrationForTests,
  saveCollectionEntry,
} from '@/features/collection/database/collection-repository';
import { resetResultsDatabaseForTests } from '@/features/results/database/results-database';
import { loadBasket } from '@/services/basket-storage';
import { useBasketStore } from '@/store/basketStore';
import { __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';

jest.mock('@/services/basket-storage', () => ({
  loadBasket: jest.fn(async () => []),
}));

beforeEach(() => {
  __resetSqliteMock();
  loadBasket.mockResolvedValue([]);
  resetResultsDatabaseForTests();
  resetCollectionMigrationForTests();
  useBasketStore.setState({
    entries: [], activeEntries: [], favoriteEntries: [], trashedEntries: [],
    isLoaded: false, isLoading: false, loadError: null,
    filter: 'all', query: '', totalCount: 0, favoriteCount: 0, trashCount: 0,
  });
});

it('adds exact strings through the store and reads their defaults after database reopen', async () => {
  await useBasketStore.getState().load();
  for (const digits of ['123', '007', '000']) {
    expect(await useBasketStore.getState().importCombinations([digits]))
      .toEqual({ status: 'success', count: 1 });
  }
  expect(useBasketStore.getState().activeEntries.map((entry) => entry.digits).sort())
    .toEqual(['000', '007', '123']);

  resetResultsDatabaseForTests();
  resetCollectionMigrationForTests();
  const { entries } = await getCollectionSnapshot();
  expect(entries.map((entry) => entry.digits).sort()).toEqual(['000', '007', '123']);
  for (const entry of entries) {
    expect(entry).toMatchObject({
      id: expect.stringMatching(/^basket-/), path: [], isFavorite: false,
      addedAt: expect.any(String),
    });
  }
});

it('finds exact active or trashed duplicates outside the visible filter and never inserts twice', async () => {
  const original = await saveCollectionEntry({ digits: '007', path: [], isFavorite: false });
  await useBasketStore.getState().load();
  useBasketStore.getState().setFilter('favorites');
  useBasketStore.getState().setQuery('007');
  expect(useBasketStore.getState().entries).toEqual([]);
  expect(await getCollectionEntryByDigits('007')).toMatchObject({ id: original.id });
  expect(await getCollectionEntryByDigits('070')).toBeNull();
  expect(await useBasketStore.getState().importCombinations(['007']))
    .toEqual({ status: 'success', count: 0 });

  await removeCollectionEntry(original.id);
  expect(await getCollectionEntryByDigits('007')).toMatchObject({ id: original.id, deletedAt: expect.any(String) });
  expect(await useBasketStore.getState().importCombinations(['007']))
    .toEqual({ status: 'success', count: 0 });
  expect((await getCollectionSnapshot({ includeTrashed: true })).entries).toHaveLength(1);
});
