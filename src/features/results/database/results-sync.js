import { fetchLottobalitaHistory } from '@/services/results/scrapers/lottobalita/history-scraper';
import {
  isAbortError,
  LottobalitaScraperError,
} from '@/services/results/scrapers/lottobalita/html-parser';
import { fetchLatestLottobalitaResults } from '@/services/results/scrapers/lottobalita/latest-scraper';

import {
  getStorageIdentity,
  getSyncMetadata,
  persistSyncResult,
  saveSyncState,
} from './results-repository';
import { RESULTS_METADATA_KEYS } from './results-schema';

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const REFRESH_WINDOWS = [
  { id: '2pm', minute: 14 * 60 + 20 },
  { id: '5pm', minute: 17 * 60 + 20 },
  { id: '9pm', minute: 21 * 60 + 20 },
];

let activeRefresh = null;

export function getEligibleRefreshWindow(date = new Date()) {
  const manilaDate = new Date(date.getTime() + MANILA_OFFSET_MS);
  const dateKey = [
    manilaDate.getUTCFullYear(),
    String(manilaDate.getUTCMonth() + 1).padStart(2, '0'),
    String(manilaDate.getUTCDate()).padStart(2, '0'),
  ].join('-');
  const currentMinute = manilaDate.getUTCHours() * 60 + manilaDate.getUTCMinutes();
  const window = [...REFRESH_WINDOWS].reverse().find(({ minute }) => currentMinute >= minute);
  return window ? { key: `${dateKey}|${window.id}`, id: window.id } : null;
}

function errorText(error) {
  const message = typeof error?.message === 'string' ? error.message : 'Unknown error';
  return message.length > 120 ? message.slice(0, 120) : message;
}

function dedupeRecords(records) {
  const seen = new Set();
  const unique = [];
  for (const record of Array.isArray(records) ? records : []) {
    const identity = getStorageIdentity(record);
    if (!identity || seen.has(identity)) continue;
    seen.add(identity);
    unique.push(record);
  }
  return unique;
}

async function markAttempt() {
  try {
    await saveSyncState({
      refresh_attempt_at: new Date().toISOString(),
      refresh_last_error: null,
    });
  } catch {
    // Diagnostic metadata must not block a sync attempt.
  }
}

async function markFailure(error) {
  try {
    await saveSyncState({
      refresh_last_error: errorText(error),
      [RESULTS_METADATA_KEYS.LAST_ERROR]: errorText(error),
    });
  } catch {
    // Preserve the original network failure if diagnostic persistence fails.
  }
}

async function recoverMissingHistory({ signal } = {}) {
  const page = await fetchLottobalitaHistory({ signal });
  const completedAt = new Date().toISOString();
  const records = dedupeRecords(page.records);
  await persistSyncResult({
    records,
    onlyInsertMissing: true,
    metadata: {
      [RESULTS_METADATA_KEYS.HISTORY_SYNCED_AT]: completedAt,
      [RESULTS_METADATA_KEYS.HISTORY_SOURCE]: 'lottobalita',
    },
  });
  return { success: true, persistedCount: records.length, droppedCount: page.dropped };
}

async function performSyncRefresh({
  displayLimit = null,
  signal,
  force = false,
} = {}) {
  if (signal?.aborted) return { success: false, reason: 'aborted' };

  let metadata;
  try {
    metadata = await getSyncMetadata();
  } catch (error) {
    await markFailure(error);
    return { success: false, reason: 'database' };
  }

  const eligibleWindow = getEligibleRefreshWindow();
  if (!eligibleWindow && !force) {
    return { success: true, cached: true, reason: 'before-window' };
  }

  if (eligibleWindow) {
    let previousWindowKey = metadata[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW];
    if (!previousWindowKey && metadata[RESULTS_METADATA_KEYS.LATEST_SYNCED_AT]) {
      previousWindowKey = getEligibleRefreshWindow(
        new Date(metadata[RESULTS_METADATA_KEYS.LATEST_SYNCED_AT])
      )?.key;
    }
    if (previousWindowKey === eligibleWindow.key) {
      return { success: true, cached: true, reason: 'window-already-refreshed' };
    }
  }

  await markAttempt();

  let page;
  try {
    page = await fetchLatestLottobalitaResults({ signal });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return { success: false, reason: 'aborted' };
    }
    await markFailure(error);
    return { success: false, reason: 'network' };
  }

  if (signal?.aborted) return { success: false, reason: 'aborted' };

  const records = dedupeRecords(page.records);
  if (records.length === 0) {
    const error = new LottobalitaScraperError('Lottobalita returned no valid latest draws');
    await markFailure(error);
    return { success: false, reason: 'network' };
  }

  const syncedAt = new Date().toISOString();
  const gameCodes = [...new Set(records.map((record) => record.gameCode).filter(Boolean))];
  const displayLimitValue = Number(displayLimit);
  const historyCursors = {};
  const syncMetadata = {
    [RESULTS_METADATA_KEYS.GAME_CODES]: gameCodes,
    [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: historyCursors,
    [RESULTS_METADATA_KEYS.HAS_MORE]: false,
    [RESULTS_METADATA_KEYS.DISPLAY_LIMIT]:
      Number.isFinite(displayLimitValue) && displayLimitValue > 0
        ? Math.floor(displayLimitValue)
        : null,
    [RESULTS_METADATA_KEYS.LAST_SYNC_AT]: syncedAt,
    [RESULTS_METADATA_KEYS.LAST_ERROR]: null,
  };
  if (eligibleWindow) {
    syncMetadata[RESULTS_METADATA_KEYS.LATEST_SYNCED_AT] = syncedAt;
    syncMetadata[RESULTS_METADATA_KEYS.LATEST_REFRESH_WINDOW] = eligibleWindow.key;
  }

  try {
    await persistSyncResult({
      records,
      metadata: syncMetadata,
    });
  } catch (error) {
    await markFailure(error);
    return { success: false, reason: 'database' };
  }

  let historyRecovery = { success: true, skipped: true };
  if (metadata[RESULTS_METADATA_KEYS.HISTORY_SOURCE] !== 'lottobalita') {
    try {
      historyRecovery = await recoverMissingHistory({ signal });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) {
        historyRecovery = { success: false, reason: 'aborted' };
      } else {
        await markFailure(error);
        console.warn('Lottobalita history recovery failed:', errorText(error));
        historyRecovery = { success: false, reason: 'history' };
      }
    }
  }

  return {
    success: true,
    reason: null,
    cached: false,
    historyRecovery,
    gameCodes,
    historyCursors,
    nextCursor: null,
    hasMore: false,
    lastSyncAt: syncedAt,
    persistedCount: records.length,
    droppedCount: page.dropped,
  };
}

/** Refreshes the primary source once per eligible Manila window. */
export function syncRefresh(options = {}) {
  if (activeRefresh) return activeRefresh;
  activeRefresh = performSyncRefresh(options).finally(() => {
    activeRefresh = null;
  });
  return activeRefresh;
}

/** Historical draws are recovered by the dedicated history scraper. */
export async function syncLoadOlder({ signal } = {}) {
  if (signal?.aborted) return { success: false, reason: 'aborted' };

  const historyCursors = {};
  try {
    await saveSyncState({
      [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: historyCursors,
      [RESULTS_METADATA_KEYS.HAS_MORE]: false,
    });
  } catch {
    return { success: false, reason: 'database' };
  }

  return {
    success: true,
    reason: null,
    page: { records: [] },
    gameCodes: [],
    historyCursors,
    nextCursor: null,
    hasMore: false,
    persistedCount: 0,
    displayLimit: null,
    failedCodes: [],
  };
}
