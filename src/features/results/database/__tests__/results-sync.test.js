import { __database, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';
import { fetchWebhookResults } from '@/services/lottery-webhook';

import {
  getResultsPage,
  getSyncMetadata,
  persistSyncResult,
} from '../results-repository';
import { syncLoadOlder, syncRefresh } from '../results-sync';
import { RESULTS_METADATA_KEYS } from '../results-schema';
import { resetResultsDatabaseForTests } from '../results-database';

jest.mock('@/services/lottery-webhook', () => ({
  fetchWebhookResults: jest.fn(),
  isAbortError: jest.fn((error) => error?.name === 'AbortError'),
}));

function makeRecord(overrides = {}) {
  return {
    id: 'v2-composite-3d_lotto_2pm|2026-11-27|2pm|14:00:00',
    gameCode: '3d_lotto_2pm',
    gameName: '3D Lotto',
    drawDate: '2026-11-27',
    drawTime: '14:00:00',
    slot: '2PM',
    result: ['0', '3', '7'],
    jackpot: 4500,
    currency: 'PHP',
    fetchedAt: '2026-11-27T06:30:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  fetchWebhookResults.mockReset();
  fetchWebhookResults.mockResolvedValue({
    records: [makeRecord()],
    dropped: 0,
    total: 1,
  });
});

describe('syncRefresh', () => {
  it('persists the webhook snapshot and clears obsolete API cursors', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { old: 'cursor-1' },
        [RESULTS_METADATA_KEYS.HAS_MORE]: true,
      },
    });

    const result = await syncRefresh({ displayLimit: 400 });

    expect(fetchWebhookResults).toHaveBeenCalledWith({ signal: undefined });
    expect(result).toMatchObject({
      success: true,
      reason: null,
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: {},
      hasMore: false,
      persistedCount: 1,
      droppedCount: 0,
    });
    expect(await getResultsPage()).toMatchObject([
      { result: ['0', '3', '7'], jackpot: '4500', slot: '2PM' },
    ]);

    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS])).toEqual({});
    expect(metadata[RESULTS_METADATA_KEYS.HAS_MORE]).toBe('0');
    expect(metadata[RESULTS_METADATA_KEYS.DISPLAY_LIMIT]).toBe('400');
    expect(metadata[RESULTS_METADATA_KEYS.LAST_SYNC_AT]).toBeTruthy();
  });

  it('keeps cached results when the webhook request fails', async () => {
    await persistSyncResult({ records: [makeRecord()], metadata: {} });
    fetchWebhookResults.mockRejectedValueOnce(new Error('offline'));

    const result = await syncRefresh();

    expect(result).toEqual({ success: false, reason: 'network' });
    expect(await getResultsPage()).toHaveLength(1);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LAST_ERROR]).toBe('offline');
  });

  it('does not request or write when the signal is already aborted', async () => {
    const result = await syncRefresh({ signal: AbortSignal.abort() });

    expect(result).toEqual({ success: false, reason: 'aborted' });
    expect(fetchWebhookResults).not.toHaveBeenCalled();
  });

  it('does not report a successful sync when a database write fails', async () => {
    const originalRun = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementation(async (sql, params) => {
      if (/INSERT INTO results_v2/i.test(sql)) throw new Error('sqlite locked');
      return originalRun(sql, params);
    });

    const result = await syncRefresh();

    expect(result).toEqual({ success: false, reason: 'database' });
    expect(await getResultsPage()).toHaveLength(0);
  });
});

describe('syncLoadOlder', () => {
  it('clears obsolete pagination metadata without requesting the webhook', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'old-api-cursor' },
        [RESULTS_METADATA_KEYS.HAS_MORE]: true,
      },
    });

    const result = await syncLoadOlder({
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'old-api-cursor' },
    });

    expect(result).toMatchObject({
      success: true,
      reason: null,
      historyCursors: {},
      hasMore: false,
    });
    const metadata = await getSyncMetadata();
    expect(JSON.parse(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS])).toEqual({});
    expect(metadata[RESULTS_METADATA_KEYS.HAS_MORE]).toBe('0');
    expect(fetchWebhookResults).not.toHaveBeenCalled();
  });

  it('respects an already-aborted request', async () => {
    const result = await syncLoadOlder({ signal: AbortSignal.abort() });

    expect(result).toEqual({ success: false, reason: 'aborted' });
  });
});
