import { __database, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';
import { fetchLottobalitaHistory } from '@/services/results/scrapers/lottobalita/history-scraper';
import { fetchLatestLottobalitaResults } from '@/services/results/scrapers/lottobalita/latest-scraper';

import {
  getResultsPage,
  getSyncMetadata,
  persistSyncResult,
} from '../results-repository';
import { getEligibleRefreshWindow, syncLoadOlder, syncRefresh } from '../results-sync';
import { RESULTS_METADATA_KEYS } from '../results-schema';
import { resetResultsDatabaseForTests } from '../results-database';

jest.mock('@/services/results/scrapers/lottobalita/latest-scraper', () => ({
  fetchLatestLottobalitaResults: jest.fn(),
}));

jest.mock('@/services/results/scrapers/lottobalita/history-scraper', () => ({
  fetchLottobalitaHistory: jest.fn(),
}));

function makeRecord(overrides = {}) {
  return {
    id: 'v2-composite-3d_lotto_2pm|2026-12-23|2pm|14:00:00',
    gameCode: '3d_lotto_2pm',
    gameName: '3D Lotto',
    drawDate: '2026-12-23',
    drawTime: '14:00:00',
    slot: '2PM',
    result: ['0', '3', '7'],
    jackpot: 4500,
    currency: 'PHP',
    fetchedAt: '2026-12-23T06:30:00.000Z',
    ...overrides,
  };
}

function makeSessionRecord(session, drawDate = '2026-12-23') {
  const sessionDetails = {
    '2pm': { gameCode: '3d_lotto_2pm', slot: '2PM', drawTime: '14:00:00' },
    '5pm': { gameCode: '3d_lotto_5pm', slot: '5PM', drawTime: '17:00:00' },
    '9pm': { gameCode: '3d_lotto_9pm', slot: '9PM', drawTime: '21:00:00' },
  }[session];
  if (!sessionDetails) throw new Error(`Unknown test session: ${session}`);
  return makeRecord({
    ...sessionDetails,
    id: `v2-composite-${sessionDetails.gameCode}|${drawDate}|${session}|${sessionDetails.drawTime}`,
    drawDate,
    result: session === '9pm' ? ['9', '0', '1'] : ['0', '3', '7'],
  });
}

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date('2026-12-23T06:30:00.000Z'));
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  fetchLatestLottobalitaResults.mockReset();
  fetchLottobalitaHistory.mockReset();
  fetchLatestLottobalitaResults.mockResolvedValue({
    records: [makeRecord()],
    dropped: 0,
    total: 1,
  });
  fetchLottobalitaHistory.mockResolvedValue({
    records: [makeRecord()],
    dropped: 0,
    total: 1,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('getEligibleRefreshWindow', () => {
  it('uses the 2:20 PM, 5:20 PM and 9:20 PM Manila boundaries', () => {
    expect(getEligibleRefreshWindow(new Date('2026-12-23T06:19:00.000Z'))).toBeNull();
    expect(getEligibleRefreshWindow(new Date('2026-12-23T06:20:00.000Z'))).toEqual({
      key: '2026-12-23|2pm',
      id: '2pm',
    });
    expect(getEligibleRefreshWindow(new Date('2026-12-23T09:20:00.000Z')).id).toBe('5pm');
    expect(getEligibleRefreshWindow(new Date('2026-12-23T13:20:00.000Z')).id).toBe('9pm');
    expect(getEligibleRefreshWindow(new Date('2026-12-23T16:00:00.000Z'))).toBeNull();
    expect(getEligibleRefreshWindow(new Date('2026-12-24T06:20:00.000Z'))).toEqual({
      key: '2026-12-24|2pm',
      id: '2pm',
    });
  });
});

describe('syncRefresh', () => {
  it('persists scraped latest results and clears obsolete API cursors', async () => {
    await persistSyncResult({
      records: [],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { old: 'cursor-1' },
        [RESULTS_METADATA_KEYS.HAS_MORE]: true,
      },
    });

    const result = await syncRefresh({ displayLimit: 400 });

    expect(fetchLatestLottobalitaResults).toHaveBeenCalledWith({ signal: undefined });
    expect(fetchLottobalitaHistory).toHaveBeenCalledWith({ signal: undefined });
    expect(result).toMatchObject({
      success: true,
      reason: null,
      historyRecovery: { success: true },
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
    fetchLatestLottobalitaResults.mockRejectedValueOnce(new Error('offline'));

    const result = await syncRefresh();

    expect(result).toEqual({ success: false, reason: 'network' });
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_SYNCED_AT]).toBeUndefined();
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_CONFIRMED_REFRESH_WINDOW]).toBeUndefined();
    expect(await getResultsPage()).toHaveLength(1);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LAST_ERROR]).toBe('offline');

    const manualRetry = await syncRefresh({ force: true });

    expect(manualRetry.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
    expect(await getResultsPage()).toHaveLength(1);
  });

  it('does not request or write when the signal is already aborted', async () => {
    const result = await syncRefresh({ signal: AbortSignal.abort() });

    expect(result).toEqual({ success: false, reason: 'aborted' });
    expect(fetchLatestLottobalitaResults).not.toHaveBeenCalled();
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

  it('recovers history after latest sync but does not fail latest sync if recovery fails', async () => {
    fetchLottobalitaHistory.mockRejectedValueOnce(new Error('history unavailable'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const result = await syncRefresh();

    expect(result).toMatchObject({
      success: true,
      historyRecovery: { success: false, reason: 'history' },
    });
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_SYNCED_AT]).toBeTruthy();
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.HISTORY_SOURCE]).toBeUndefined();
    warn.mockRestore();
  });

  it('uses cached results before the first daily window and after a window succeeds', async () => {
    jest.setSystemTime(new Date('2026-12-23T06:19:00.000Z'));
    const beforeWindow = await syncRefresh();
    expect(beforeWindow).toMatchObject({ success: true, cached: true, reason: 'before-window' });
    expect(fetchLatestLottobalitaResults).not.toHaveBeenCalled();

    jest.setSystemTime(new Date('2026-12-23T06:20:00.000Z'));
    expect((await syncRefresh()).success).toBe(true);
    const cached = await syncRefresh();
    expect(cached).toMatchObject({
      success: true,
      cached: true,
      reason: 'window-already-refreshed',
    });
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);
  });

  it('retries the 9 PM window until its draw is actually available', async () => {
    jest.setSystemTime(new Date('2026-12-23T13:20:00.000Z'));
    const earlierDraws = [makeSessionRecord('2pm'), makeSessionRecord('5pm')];
    await persistSyncResult({
      records: earlierDraws,
      metadata: {
        [RESULTS_METADATA_KEYS.LATEST_SYNCED_AT]: '2026-12-23T13:20:00.000Z',
        [RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW]: '2026-12-23|9pm',
      },
    });
    fetchLatestLottobalitaResults.mockResolvedValueOnce({
      records: earlierDraws, dropped: 0, total: earlierDraws.length,
    });

    const firstAttempt = await syncRefresh();
    expect(firstAttempt.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_CONFIRMED_REFRESH_WINDOW])
      .toBeUndefined();
    expect(await getResultsPage()).toHaveLength(2);

    jest.setSystemTime(new Date('2026-12-23T13:29:00.000Z'));
    expect(await syncRefresh()).toMatchObject({
      success: true, cached: true, reason: 'retry-throttled',
    });
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);

    jest.setSystemTime(new Date('2026-12-23T13:30:00.000Z'));
    fetchLatestLottobalitaResults.mockResolvedValueOnce({
      records: earlierDraws, dropped: 0, total: earlierDraws.length,
    });
    await syncRefresh();
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_CONFIRMED_REFRESH_WINDOW])
      .toBeUndefined();

    jest.setSystemTime(new Date('2026-12-23T14:00:00.000Z'));
    const publishedDraws = [...earlierDraws, makeSessionRecord('9pm')];
    fetchLatestLottobalitaResults.mockResolvedValueOnce({
      records: publishedDraws, dropped: 0, total: publishedDraws.length,
    });
    await syncRefresh();

    const metadata = await getSyncMetadata();
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(3);
    expect(metadata[RESULTS_METADATA_KEYS.LATEST_CONFIRMED_REFRESH_WINDOW])
      .toBe('2026-12-23|9pm');
    expect(metadata[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW]).toBe('2026-12-23|9pm');
    expect(await getResultsPage()).toHaveLength(3);
    expect((await syncRefresh()).cached).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(3);
  });

  it('lets manual refresh bypass a completed window without duplicating draws', async () => {
    await syncRefresh();
    const firstManualRefresh = await syncRefresh({ force: true });
    const secondManualRefresh = await syncRefresh({ force: true });

    expect(firstManualRefresh.success).toBe(true);
    expect(secondManualRefresh.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(3);
    expect(await getResultsPage()).toHaveLength(1);
  });

  it('clears the in-flight request after an unexpected parsing failure', async () => {
    fetchLatestLottobalitaResults.mockResolvedValueOnce(null);

    await expect(syncRefresh({ force: true })).rejects.toThrow();

    const retry = await syncRefresh({ force: true });

    expect(retry.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
  });

  it('refreshes before 9 PM without consuming the 9 PM window', async () => {
    jest.setSystemTime(new Date('2026-12-23T12:59:00.000Z'));
    const availableDraws = [makeSessionRecord('2pm'), makeSessionRecord('5pm')];
    fetchLatestLottobalitaResults.mockResolvedValueOnce({
      records: availableDraws, dropped: 0, total: availableDraws.length,
    });

    const result = await syncRefresh({ force: true });

    expect(result.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_CONFIRMED_REFRESH_WINDOW])
      .toBe('2026-12-23|5pm');
  });

  it('lets manual refresh fetch late previous-day results after Manila midnight', async () => {
    jest.setSystemTime(new Date('2026-12-23T16:30:00.000Z'));
    const lateDraw = makeSessionRecord('9pm');
    fetchLatestLottobalitaResults.mockResolvedValueOnce({
      records: [lateDraw], dropped: 0, total: 1,
    });

    const result = await syncRefresh({ force: true });

    expect(result.success).toBe(true);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);
    expect(await getResultsPage()).toEqual(expect.arrayContaining([
      expect.objectContaining({ drawDate: '2026-12-23', slot: '9PM' }),
    ]));
  });

  it('allows a manual refresh before the next window without consuming that window', async () => {
    jest.setSystemTime(new Date('2026-12-23T06:19:00.000Z'));

    const manualResult = await syncRefresh({ force: true });

    expect(manualResult).toMatchObject({ success: true, cached: false });
    const metadata = await getSyncMetadata();
    expect(metadata[RESULTS_METADATA_KEYS.LAST_SYNC_AT]).toBeTruthy();
    expect(metadata[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW]).toBeUndefined();

    jest.setSystemTime(new Date('2026-12-23T06:20:00.000Z'));
    await syncRefresh();
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW])
      .toBe('2026-12-23|2pm');
  });

  it('records the eligible window at request time if a fetch crosses the next boundary', async () => {
    jest.setSystemTime(new Date('2026-12-23T09:19:00.000Z'));
    fetchLatestLottobalitaResults.mockImplementationOnce(async () => {
      jest.setSystemTime(new Date('2026-12-23T09:21:00.000Z'));
      return { records: [makeRecord()], dropped: 0, total: 1 };
    });

    await syncRefresh();

    expect((await getSyncMetadata())[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW])
      .toBe('2026-12-23|2pm');
    await syncRefresh();
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
  });

  it('does not refetch history once its full source has been recovered', async () => {
    await syncRefresh();
    jest.setSystemTime(new Date('2026-12-23T09:20:00.000Z'));

    await syncRefresh();

    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(2);
    expect(fetchLottobalitaHistory).toHaveBeenCalledTimes(1);
  });

  it('shares an in-flight refresh instead of starting overlapping requests', async () => {
    let releaseLatest;
    fetchLatestLottobalitaResults.mockReturnValueOnce(new Promise((resolve) => {
      releaseLatest = resolve;
    }));

    const firstRefresh = syncRefresh();
    const overlappingRefresh = syncRefresh();

    expect(overlappingRefresh).toBe(firstRefresh);
    releaseLatest({ records: [makeRecord()], dropped: 0, total: 1 });
    await Promise.all([firstRefresh, overlappingRefresh]);
    expect(fetchLatestLottobalitaResults).toHaveBeenCalledTimes(1);
  });
});

describe('syncLoadOlder', () => {
  it('clears obsolete pagination metadata without requesting the source', async () => {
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
    expect(fetchLatestLottobalitaResults).not.toHaveBeenCalled();
    expect(fetchLottobalitaHistory).not.toHaveBeenCalled();
  });

  it('respects an already-aborted request', async () => {
    const result = await syncLoadOlder({ signal: AbortSignal.abort() });

    expect(result).toEqual({ success: false, reason: 'aborted' });
  });
});
