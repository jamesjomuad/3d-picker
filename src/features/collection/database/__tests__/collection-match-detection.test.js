import { loadBasket } from '@/services/basket-storage';

import {
  clearCollection,
  deleteCollectionEntryPermanently,
  getCollectionSnapshot,
  markAllCollectionMatchesAsRead,
  removeCollectionEntry,
  restoreCollectionEntry,
  resetCollectionMigrationForTests,
  saveCollectionEntry,
  updateCollectionEntry,
} from '@/features/collection/database/collection-repository';
import {
  applyResultCorrection,
  persistSyncResult,
  upsertRecords,
} from '@/features/results/database/results-repository';
import { resetResultsDatabaseForTests } from '@/features/results/database/results-database';
import {
  COLLECTION_MATCH_TOAST_MESSAGE,
  flushMatchNotification,
  resetCollectionMatchStoreForTests,
  useCollectionMatchStore,
} from '@/store/collectionMatchStore';
import { __database, __dbState, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';
import { countUnreadCollectionMatches } from '@/utils/collection-results';

const path = [{ row: 4, column: 3 }];
let mockLegacyEntries = [];

jest.mock('@/services/basket-storage', () => ({
  loadBasket: jest.fn(async () => mockLegacyEntries),
  saveBasket: jest.fn(async () => {}),
}));

jest.mock('@/services/lottery-storage', () => ({
  loadDrawResults: jest.fn(async () => ({ records: [] })),
}));

function makeRecord(overrides = {}) {
  return {
    id: 'v2-source-1001',
    sourceId: '1001',
    gameCode: '3d_lotto_2pm',
    gameName: '3D Lotto 2PM',
    drawDate: '2026-11-27',
    drawTime: '14:00:00',
    slot: '2PM',
    result: ['0', '3', '7'],
    lottery: '3DL',
    drawNumber: '2PM',
    jackpot: '150000',
    currency: 'PHP',
    totalWinners: 4,
    winnersStatus: 'final',
    provisional: false,
    lastVerifiedAt: '2026-11-27T06:30:00.000Z',
    lastSuccessfulCaptureAt: '2026-11-27T06:30:00.000Z',
    collectedAt: '2026-11-27T06:30:00.000Z',
    serverTime: '2026-11-27T06:30:00.000Z',
    fetchedAt: '2026-11-27T06:30:00.000Z',
    sources: ['latest'],
    conflict: false,
    conflictSnapshots: [],
    timezone: 'Asia/Manila',
    ...overrides,
  };
}

function pendingCount() {
  return useCollectionMatchStore.getState().pendingCount;
}

async function seedEntry(overrides = {}) {
  return saveCollectionEntry({
    id: 'item-a',
    digits: '037',
    path,
    addedAt: '2026-01-02T00:00:00.000Z',
    ...overrides,
  });
}

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  resetCollectionMigrationForTests();
  resetCollectionMatchStoreForTests();
  mockLegacyEntries = [];
  loadBasket.mockClear();
  loadBasket.mockImplementation(async () => mockLegacyEntries);
});

describe('collection match detection', () => {
  it('does not match a new Collection entry against Results already in the database', async () => {
    await upsertRecords([makeRecord()]);

    const entry = await seedEntry({
      match: {
        resultId: 'v2-source-1001',
        drawDate: '2026-11-27',
        numbers: '037',
      },
    });

    expect(entry.match).toBeUndefined();
    expect(__dbState.collectionRows.get('item-a').matched_result_id).toBeNull();
    expect((await getCollectionSnapshot()).entries[0].match).toBeUndefined();
  });

  it('persists a match and queues one toast when a new result is inserted', async () => {
    await seedEntry();

    const stats = await upsertRecords([makeRecord()]);
    expect(stats).toEqual({ inserted: 1, updated: 0, skipped: 0, unchanged: 0 });
    expect(pendingCount()).toBe(1);

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
      gameCode: '3d_lotto_2pm',
      numbers: '037',
    });
    expect(entries[0]).toMatchObject({
      matchIsRead: false,
      isMatchUnread: true,
    });
    expect(__dbState.collectionRows.get('item-a').match_is_read).toBe(0);
    expect(__dbState.collectionRows.get('item-a').matched_result_numbers).toBe('037');
    expect(entries[0].match.at).toEqual(expect.any(String));

    const toast = flushMatchNotification();
    expect(toast).toMatchObject({ id: 1, message: COLLECTION_MATCH_TOAST_MESSAGE });
    expect(pendingCount()).toBe(0);
  });

  it('does not queue for unchanged re-syncs of the same record', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);
    flushMatchNotification();

    const stats = await upsertRecords([makeRecord()], { skipUnchanged: true });
    expect(stats).toEqual({ inserted: 0, updated: 0, skipped: 0, unchanged: 1 });
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();
  });

  it('clears a match that a corrected result invalidates', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);
    flushMatchNotification();

    await applyResultCorrection({
      id: 'v2-source-1001',
      correctedDigits: '888',
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toBeUndefined();
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();
  });

  it('updates a trashed entry when its matched result is corrected', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);
    await removeCollectionEntry('item-a');

    await applyResultCorrection({
      id: 'v2-source-1001',
      correctedDigits: '730',
    });

    const trash = await getCollectionSnapshot({ trashedOnly: true });
    expect(trash.entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      numbers: '730',
    });
  });

  it('keeps a match when a manual correction preserves the stored digits', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);
    flushMatchNotification();

    await applyResultCorrection({
      id: 'v2-source-1001',
      correctedDigits: '730',
    });

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
      numbers: '730',
    });
    expect(pendingCount()).toBe(0);
  });

  it('reclassifies an edited combination and clears a match when digits no longer match', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);

    const edited = await updateCollectionEntry('item-a', {
      digits: '730',
      path,
    });
    expect(edited.entry.match).toMatchObject({
      resultId: 'v2-source-1001',
      numbers: '037',
    });

    const unmatched = await updateCollectionEntry('item-a', {
      digits: '038',
      path,
    });
    expect(unmatched.entry.match).toBeUndefined();
    expect(__dbState.collectionRows.get('item-a').matched_result_id).toBeNull();
  });

  it('queues once across repeated synchronization of the same batch', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);
    expect(pendingCount()).toBe(1);
    flushMatchNotification();

    await upsertRecords([makeRecord()]);
    await upsertRecords([makeRecord()], { skipUnchanged: true });
    expect(pendingCount()).toBe(0);
  });

  it('does not duplicate notifications when a pagination batch is re-persisted', async () => {
    await seedEntry();
    const batch = [makeRecord()];

    const first = await persistSyncResult({ records: batch, metadata: {} });
    expect(first).toEqual({ inserted: 1, updated: 0, skipped: 0, unchanged: 0 });
    expect(pendingCount()).toBe(1);
    flushMatchNotification();

    const second = await persistSyncResult({ records: batch, metadata: {} });
    expect(second).toEqual({ inserted: 0, updated: 0, skipped: 0, unchanged: 1 });
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();
  });

  it('queues every matched entry but releases a single toast per batch', async () => {
    await seedEntry({ id: 'item-a', digits: '037' });
    await seedEntry({ id: 'item-b', digits: '730', addedAt: '2026-01-01T00:00:00.000Z' });

    await upsertRecords([makeRecord()]);
    expect(pendingCount()).toBe(2);

    const toast = flushMatchNotification();
    expect(toast.id).toBe(1);
    expect(useCollectionMatchStore.getState().toast).toBe(toast);
    expect(flushMatchNotification()).toBeNull();
  });

  it('keeps match information after the database connection restarts', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);

    resetResultsDatabaseForTests();

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
    });
  });

  it('stores the latest matching draw when several results match', async () => {
    await seedEntry();
    const newer = makeRecord();
    const older = makeRecord({
      id: 'v2-source-1002',
      sourceId: '1002',
      drawDate: '2026-11-20',
      result: ['7', '3', '0'],
    });

    await upsertRecords([newer]);
    await upsertRecords([older]);

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
    });
    expect(pendingCount()).toBe(1);
  });

  it('upgrades an older stored match when a newer draw arrives later', async () => {
    await seedEntry();
    const older = makeRecord({
      id: 'v2-source-1002',
      sourceId: '1002',
      drawDate: '2026-11-20',
      result: ['7', '3', '0'],
    });

    await upsertRecords([older]);
    expect(pendingCount()).toBe(1);
    flushMatchNotification();
    let { entries } = await getCollectionSnapshot();
    expect(entries[0].match.resultId).toBe('v2-source-1002');

    await upsertRecords([makeRecord()]);
    expect(pendingCount()).toBe(1);
    flushMatchNotification();
    ({ entries } = await getCollectionSnapshot());
    expect(entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
    });

    await upsertRecords([older]);
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();
  });

  it('marks a newly inserted matching draw unread even when the displayed match is newer', async () => {
    await seedEntry();
    const newest = makeRecord();
    const older = makeRecord({
      id: 'v2-source-1002',
      sourceId: '1002',
      drawDate: '2026-11-20',
      result: ['7', '3', '0'],
    });

    await upsertRecords([newest]);
    flushMatchNotification();
    const marked = await markAllCollectionMatchesAsRead();
    expect(marked.markedCount).toBe(1);
    expect(marked.entries[0]).toMatchObject({
      match: { resultId: 'v2-source-1001' },
      matchIsRead: true,
      isMatchUnread: false,
    });

    resetResultsDatabaseForTests();
    const hydrated = await getCollectionSnapshot();
    expect(hydrated.entries[0].isMatchUnread).toBe(false);

    const stats = await upsertRecords([older]);
    expect(stats.inserted).toBe(1);
    expect(pendingCount()).toBe(0);
    const { entries } = await getCollectionSnapshot();
    expect(entries[0]).toMatchObject({
      match: { resultId: 'v2-source-1001' },
      matchIsRead: false,
      isMatchUnread: true,
    });
  });

  it('marks only active unread matches as read in one transaction without changing match history', async () => {
    await seedEntry({ id: 'active-item', digits: '037' });
    await seedEntry({ id: 'trash-item', digits: '730', addedAt: '2026-01-01T00:00:00.000Z' });
    await upsertRecords([makeRecord()]);
    flushMatchNotification();
    await removeCollectionEntry('trash-item');
    __database.withExclusiveTransactionAsync.mockClear();

    const result = await markAllCollectionMatchesAsRead();

    expect(result.markedCount).toBe(1);
    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(result.entries[0]).toMatchObject({
      id: 'active-item',
      match: { resultId: 'v2-source-1001', drawDate: '2026-11-27', numbers: '037' },
      matchIsRead: true,
      isMatchUnread: false,
    });
    expect(__dbState.collectionRows.get('active-item')).toMatchObject({
      matched_result_id: 'v2-source-1001',
      matched_draw_date: '2026-11-27',
      matched_result_numbers: '037',
      match_is_read: 1,
    });
    expect(__dbState.collectionRows.get('trash-item')).toMatchObject({
      matched_result_id: 'v2-source-1001',
      match_is_read: 0,
    });

    await restoreCollectionEntry('trash-item');
    let active = await getCollectionSnapshot();
    expect(active.entries.find((entry) => entry.id === 'trash-item').isMatchUnread).toBe(true);
    expect(countUnreadCollectionMatches(active.entries)).toBe(1);

    await removeCollectionEntry('trash-item');
    await deleteCollectionEntryPermanently('trash-item');
    active = await getCollectionSnapshot();
    expect(active.entries).toHaveLength(1);
    expect(countUnreadCollectionMatches(active.entries)).toBe(0);
  });

  it('preserves match data when a collection item moves to Trash', async () => {
    await seedEntry();
    await upsertRecords([makeRecord()]);

    await removeCollectionEntry('item-a');
    expect(__dbState.collectionRows.size).toBe(1);
    expect(__dbState.collectionRows.get('item-a')).toMatchObject({
      matched_result_id: 'v2-source-1001',
      matched_draw_date: '2026-11-27',
    });

    const { entries, totalCount } = await getCollectionSnapshot();
    expect(entries).toHaveLength(0);
    expect(totalCount).toBe(0);
    const trash = await getCollectionSnapshot({ trashedOnly: true });
    expect(trash.entries[0].match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
    });
  });

  it('moves the whole active collection to Trash without losing match data', async () => {
    await seedEntry();
    await seedEntry({ id: 'item-b', digits: '999', addedAt: '2026-01-01T00:00:00.000Z' });
    await upsertRecords([makeRecord()]);

    await clearCollection();
    expect(__dbState.collectionRows.size).toBe(2);
    expect((await getCollectionSnapshot()).entries).toHaveLength(0);
    const trash = await getCollectionSnapshot({ trashedOnly: true });
    expect(trash.entries).toHaveLength(2);
    expect(trash.entries.find((entry) => entry.id === 'item-a').match).toMatchObject({
      resultId: 'v2-source-1001',
      drawDate: '2026-11-27',
    });
  });

  it('stays quiet when no saved combination matches', async () => {
    await seedEntry({ digits: '999' });

    await upsertRecords([makeRecord()]);
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();

    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toBeUndefined();
  });

  it('stays quiet with an empty collection and an empty batch', async () => {
    expect(await upsertRecords([])).toEqual({
      inserted: 0,
      updated: 0,
      skipped: 0,
      unchanged: 0,
    });
    expect(pendingCount()).toBe(0);
    expect(flushMatchNotification()).toBeNull();
  });
});
