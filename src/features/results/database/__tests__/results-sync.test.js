import { __database, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';

import {
  fetchDrawDatePage,
  fetchGameCodes,
  fetchHistoryBundle,
  fetchLatestResults,
  isAbortError,
} from '@/services/lottery-api';

import {
  getResultsPage,
  getSyncMetadata,
  persistSyncResult,
  upsertRecords,
} from '../results-repository';
import {
  syncLoadOlder,
  syncRefresh,
  syncYesterdayCorrections,
} from '../results-sync';
import {
  RESULTS_METADATA_KEYS,
} from '../results-schema';
import { resetResultsDatabaseForTests } from '../results-database';

jest.mock('@/services/lottery-api', () => ({
  fetchDrawDatePage: jest.fn(),
  fetchGameCodes: jest.fn(),
  fetchLatestResults: jest.fn(),
  fetchHistoryBundle: jest.fn(),
  isAbortError: jest.fn((error) => error?.name === 'AbortError'),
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
    sources: ['latest'],
    conflictSnapshots: [],
    fetchedAt: '2026-11-27T06:30:00.000Z',
    winnersStatus: 'final',
    ...overrides,
  };
}

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  fetchDrawDatePage.mockReset();
  fetchGameCodes.mockReset();
  fetchLatestResults.mockReset();
  fetchHistoryBundle.mockReset();
  isAbortError.mockClear();

  fetchGameCodes.mockResolvedValue(['3d_lotto_2pm', '3d_lotto_5pm', '3d_lotto_9pm']);
  fetchLatestResults.mockResolvedValue({ records: [makeRecord()] });
  fetchHistoryBundle.mockResolvedValue({
    records: [makeRecord({ sourceId: 'history-1', id: 'v2-source-history-1' })],
    cursors: {
      '3d_lotto_2pm': 'cursor-2pm-2',
      '3d_lotto_5pm': 'cursor-5pm-2',
      '3d_lotto_9pm': 'cursor-9pm-2',
    },
    hasMore: true,
    failedCodes: [],
  });
  fetchDrawDatePage.mockResolvedValue({ records: [], pageInfo: {} });
});

describe('syncRefresh', () => {
  it('persists latest and newest history, then saves advanced cursors', async () => {
    const result = await syncRefresh({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      hasMore: true,
    });

    expect(result.success).toBe(true);
    expect(result.reason).toBeNull();
    expect(fetchHistoryBundle).toHaveBeenCalledWith({
      gameCodes: ['3d_lotto_2pm', '3d_lotto_5pm', '3d_lotto_9pm'],
      cursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      signal: undefined,
    });
    expect(await getRecordCountIfAvailable()).toBe(2);

    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.GAME_CODES])).toHaveLength(3);
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual(expect.objectContaining({ '3d_lotto_2pm': 'cursor-2pm-2' }));
    expect(metadata[RESULTS_METADATA_KEYS.HAS_MORE]).toBe('1');
    expect(metadata[RESULTS_METADATA_KEYS.LAST_SYNC_AT]).toBeTruthy();
  });

  it('keeps cached results and cursors when every request fails', async () => {
    await persistSyncResult({
      records: [makeRecord()],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'cursor-keep' },
      },
    });

    fetchLatestResults.mockRejectedValueOnce(new Error('HTTP 503'));
    fetchGameCodes.mockRejectedValueOnce(new Error('HTTP 503'));
    fetchHistoryBundle.mockRejectedValueOnce(new Error('HTTP 503'));

    const result = await syncRefresh({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-keep' },
      hasMore: true,
    });

    expect(result.success).toBe(false);
    expect(result.reason).toBe('network');
    expect(await getResultsPage()).toHaveLength(1);
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual({ '3d_lotto_2pm': 'cursor-keep' });
  });

  it('uses cached codes when discovery fails and reports partial success', async () => {
    fetchGameCodes.mockRejectedValueOnce(new Error('discovery unavailable'));

    const result = await syncRefresh({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: {},
      hasMore: false,
    });

    expect(result.success).toBe(true);
    expect(result.reason).toBe('partial');
    expect(fetchHistoryBundle).toHaveBeenCalledWith({
      gameCodes: ['3d_lotto_2pm'],
      cursors: {},
      signal: undefined,
    });
  });

  it('does not advance cursors when the database write fails', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'cursor-keep' },
      },
    });
    const originalRun = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/INSERT INTO lotto_results/i.test(sql)) throw new Error('sqlite locked');
      return originalRun(sql, params);
    });

    const result = await syncRefresh({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-keep' },
      hasMore: true,
    });

    expect(result.success).toBe(false);
    expect(result.reason).toBe('database');
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual({ '3d_lotto_2pm': 'cursor-keep' });
  });

  it('passes the advanced cursor into the next refresh', async () => {
    await syncRefresh({ gameCodes: [], historyCursors: {}, hasMore: true });
    expect(fetchHistoryBundle).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursors: {} })
    );

    const metadata = await getSyncMetadata();
    fetchHistoryBundle.mockClear();

    await syncRefresh({
      gameCodes: JSON.parse(metadata[RESULTS_METADATA_KEYS.GAME_CODES]),
      historyCursors: JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]),
      hasMore: true,
    });
    expect(fetchHistoryBundle).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cursors: expect.objectContaining({ '3d_lotto_2pm': 'cursor-2pm-2' }),
      })
    );
  });
});

describe('syncLoadOlder', () => {
  it('does not fetch when no active cursor exists', async () => {
    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: {},
    });

    expect(result).toEqual({ success: false, reason: 'no-cursors' });
    expect(fetchHistoryBundle).not.toHaveBeenCalled();
  });

  it('persists the next page and advances only active cursors', async () => {
    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm', '3d_lotto_5pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
    });

    expect(result.success).toBe(true);
    expect(fetchHistoryBundle).toHaveBeenCalledWith({
      gameCodes: ['3d_lotto_2pm'],
      cursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      signal: undefined,
    });
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual(expect.objectContaining({ '3d_lotto_2pm': 'cursor-2pm-2' }));
  });

  it('keeps cursors when a network request fails', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'cursor-keep' },
      },
    });
    fetchHistoryBundle.mockRejectedValueOnce(new Error('offline'));

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-keep' },
    });

    expect(result).toEqual({ success: false, reason: 'network' });
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual({ '3d_lotto_2pm': 'cursor-keep' });
  });

  it('keeps cursors when a database write fails', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'cursor-keep' },
      },
    });
    const originalRun = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/INSERT INTO lotto_results/i.test(sql)) throw new Error('write failed');
      return originalRun(sql, params);
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-keep' },
    });

    expect(result).toEqual({ success: false, reason: 'database' });
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS]))
      .toEqual({ '3d_lotto_2pm': 'cursor-keep' });
  });

  it('stops when the API returns the same cursor', async () => {
    fetchHistoryBundle.mockResolvedValueOnce({
      records: [],
      cursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      hasMore: true,
      failedCodes: [],
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      displayLimit: 200,
    });

    expect(result.success).toBe(true);
    expect(result.hasMore).toBe(false);
    expect(result.historyCursors).toEqual({});
  });

  it('does not reuse a cursor seen in an earlier page', async () => {
    fetchHistoryBundle.mockResolvedValueOnce({
      records: [],
      cursors: { '3d_lotto_2pm': 'cursor-seen' },
      hasMore: true,
      failedCodes: [],
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      seenCursors: new Set(['cursor-seen']),
    });

    expect(result.success).toBe(true);
    expect(result.hasMore).toBe(false);
    expect(result.historyCursors).toEqual({});
  });

  it('keeps the old cursor for a failed game code', async () => {
    fetchHistoryBundle.mockResolvedValueOnce({
      records: [makeRecord({ sourceId: 'ok', id: 'v2-source-ok' })],
      cursors: { '3d_lotto_9pm': 'cursor-9pm-2' },
      hasMore: true,
      failedCodes: ['3d_lotto_2pm'],
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm', '3d_lotto_9pm'],
      historyCursors: {
        '3d_lotto_2pm': 'cursor-2pm-1',
        '3d_lotto_9pm': 'cursor-9pm-1',
      },
    });

    expect(result.success).toBe(true);
    expect(result.reason).toBe('partial');
    expect(result.historyCursors).toEqual({
      '3d_lotto_2pm': 'cursor-2pm-1',
      '3d_lotto_9pm': 'cursor-9pm-2',
    });
    expect(result.hasMore).toBe(true);
  });

  it('deduplicates repeated draw ids and grows the display limit', async () => {
    const record = makeRecord({ sourceId: 'page', id: 'v2-source-page' });
    fetchHistoryBundle.mockResolvedValueOnce({
      records: [record, record],
      cursors: { '3d_lotto_2pm': 'cursor-2pm-2' },
      hasMore: true,
      failedCodes: [],
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      displayLimit: 200,
    });

    expect(result.persistedCount).toBe(1);
    expect(result.page.records).toHaveLength(1);
    expect(result.displayLimit).toBe(400);
  });

  it('does not request when the signal is already aborted', async () => {
    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'cursor-2pm-1' },
      signal: AbortSignal.abort(),
    });

    expect(result).toEqual({ success: false, reason: 'aborted' });
    expect(fetchHistoryBundle).not.toHaveBeenCalled();
  });
});

describe('syncYesterdayCorrections', () => {
  const yesterday = '2026-11-28';
  const now = '2026-11-28T16:30:00.000Z';

  it('requests only yesterday by date and corrects only yesterday rows', async () => {
    await upsertRecords([
      makeRecord({
        sourceId: 'older',
        id: 'v2-source-older',
        drawDate: '2026-11-27',
        result: ['1', '1', '1'],
      }),
      makeRecord({
        sourceId: 'unchanged',
        id: 'v2-source-unchanged',
        drawDate: yesterday,
        result: ['0', '0', '5'],
        winnersStatus: 'pending',
        provisional: true,
        fetchedAt: '2026-11-28T12:00:00.000Z',
      }),
      makeRecord({
        sourceId: 'changed',
        id: 'v2-source-changed',
        drawDate: yesterday,
        result: ['1', '2', '3'],
        winnersStatus: 'pending',
        jackpot: '100',
      }),
    ]);

    __database.runAsync.mockClear();
    fetchDrawDatePage.mockResolvedValueOnce({
      records: [
        makeRecord({
          sourceId: 'new',
          id: 'v2-source-new',
          drawDate: yesterday,
          result: ['7', '8', '9'],
        }),
        makeRecord({
          sourceId: 'unchanged',
          id: 'v2-source-unchanged',
          drawDate: yesterday,
          result: ['0', '0', '5'],
          winnersStatus: 'pending',
          provisional: true,
          fetchedAt: '2026-11-28T15:00:00.000Z',
        }),
        makeRecord({
          sourceId: 'changed',
          id: 'v2-source-changed',
          drawDate: yesterday,
          result: ['4', '5', '6'],
          winnersStatus: 'final',
          jackpot: '200',
        }),
        makeRecord({
          sourceId: 'outside',
          id: 'v2-source-outside',
          drawDate: '2026-11-01',
          result: ['9', '9', '9'],
        }),
      ],
      pageInfo: {},
    });

    const result = await syncYesterdayCorrections({ now });

    expect(fetchDrawDatePage).toHaveBeenCalledTimes(1);
    expect(fetchDrawDatePage).toHaveBeenCalledWith({ date: yesterday, signal: undefined });
    expect(result).toMatchObject({
      success: true,
      drawDate: yesterday,
      fetchedCount: 4,
      persistedCount: 3,
      inserted: 1,
      updated: 1,
      unchanged: 1,
      skipped: 0,
    });
    expect(resultWrites()).toEqual([
      { operation: 'insert', drawDate: yesterday },
      { operation: 'update', drawDate: yesterday },
    ]);

    const records = await getResultsPage();
    expect(records.find((record) => record.sourceId === 'new').result)
      .toEqual(['7', '8', '9']);
    expect(records.find((record) => record.sourceId === 'unchanged').result)
      .toEqual(['0', '0', '5']);
    expect(records.find((record) => record.sourceId === 'changed').result)
      .toEqual(['1', '2', '3']);
    expect(records.find((record) => record.sourceId === 'changed').jackpot)
      .toBe('200');
    expect(records.find((record) => record.sourceId === 'older').result)
      .toEqual(['1', '1', '1']);
    expect(records.some((record) => record.sourceId === 'outside')).toBe(false);

    const metadata = await getSyncMetadata();
    expect(metadata[RESULTS_METADATA_KEYS.CORRECTION_DRAW_DATE]).toBe(yesterday);
    expect(metadata[RESULTS_METADATA_KEYS.CORRECTION_SYNC_AT]).toBeTruthy();
  });

  it('calculates yesterday at the Asia/Manila midnight boundary', async () => {
    const result = await syncYesterdayCorrections({
      now: '2026-11-28T16:00:00.000Z',
    });

    expect(fetchDrawDatePage).toHaveBeenCalledWith({
      date: '2026-11-28',
      signal: undefined,
    });
    expect(result).toMatchObject({ success: true, drawDate: '2026-11-28' });
  });

  it('leaves SQLite intact when the API request fails', async () => {
    await upsertRecords([
      makeRecord({ sourceId: 'cached', id: 'v2-source-cached', drawDate: yesterday }),
    ]);
    __database.runAsync.mockClear();
    fetchDrawDatePage.mockRejectedValueOnce(new Error('HTTP 503'));

    const result = await syncYesterdayCorrections({ now });

    expect(result).toMatchObject({ success: false, reason: 'network', drawDate: yesterday });
    expect(resultWrites()).toEqual([]);
    expect(await getResultsPage()).toHaveLength(1);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.CORRECTION_SYNC_AT])
      .toBeUndefined();
  });

  it('refuses a duplicate concurrent correction request', async () => {
    let resolveFetch;
    fetchDrawDatePage.mockImplementationOnce(() => new Promise((resolve) => {
      resolveFetch = resolve;
    }));

    const firstRequest = syncYesterdayCorrections({ now });
    const duplicate = await syncYesterdayCorrections({ now });

    expect(duplicate).toEqual({ success: false, reason: 'in-progress' });
    expect(fetchDrawDatePage).toHaveBeenCalledTimes(1);

    resolveFetch({ records: [], pageInfo: {} });
    await expect(firstRequest).resolves.toMatchObject({ success: true });
  });

  it('does not fetch or write when the signal is already aborted', async () => {
    const result = await syncYesterdayCorrections({
      now,
      signal: AbortSignal.abort(),
    });

    expect(result).toEqual({ success: false, reason: 'aborted' });
    expect(fetchDrawDatePage).not.toHaveBeenCalled();
    expect(resultWrites()).toEqual([]);
  });
});

function resultWrites() {
  return __database.runAsync.mock.calls
    .filter(([sql]) =>
      sql.includes('INSERT INTO lotto_results') || sql.includes('UPDATE lotto_results'))
    .map(([sql, params]) => ({
      operation: sql.includes('INSERT INTO lotto_results') ? 'insert' : 'update',
      drawDate: params[sql.includes('INSERT INTO lotto_results') ? 4 : 3],
    }));
}

async function getRecordCountIfAvailable() {
  const records = await getResultsPage();
  return records.length;
}
