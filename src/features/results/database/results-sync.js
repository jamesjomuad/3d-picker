import { fetchWebhookResults, isAbortError } from '@/services/lottery-webhook';

import {
  getStorageIdentity,
  persistSyncResult,
  saveSyncState,
} from './results-repository';
import { RESULTS_METADATA_KEYS } from './results-schema';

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

/** Fetches the complete webhook snapshot and writes it atomically to SQLite. */
export async function syncRefresh({
  displayLimit = null,
  signal,
} = {}) {
  if (signal?.aborted) return { success: false, reason: 'aborted' };

  const startedAt = new Date().toISOString();
  await markAttempt();

  let page;
  try {
    page = await fetchWebhookResults({ signal });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      return { success: false, reason: 'aborted' };
    }
    await markFailure(error);
    return { success: false, reason: 'network' };
  }

  if (signal?.aborted) return { success: false, reason: 'aborted' };

  const records = dedupeRecords(page.records);
  const gameCodes = [...new Set(records.map((record) => record.gameCode).filter(Boolean))];
  const displayLimitValue = Number(displayLimit);
  const historyCursors = {};

  try {
    await persistSyncResult({
      records,
      metadata: {
        [RESULTS_METADATA_KEYS.GAME_CODES]: gameCodes,
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: historyCursors,
        [RESULTS_METADATA_KEYS.HAS_MORE]: false,
        [RESULTS_METADATA_KEYS.DISPLAY_LIMIT]:
          Number.isFinite(displayLimitValue) && displayLimitValue > 0
            ? Math.floor(displayLimitValue)
            : null,
        [RESULTS_METADATA_KEYS.LAST_SYNC_AT]: startedAt,
        [RESULTS_METADATA_KEYS.LATEST_SYNCED_AT]: startedAt,
        [RESULTS_METADATA_KEYS.HISTORY_SYNCED_AT]: startedAt,
        [RESULTS_METADATA_KEYS.LAST_ERROR]: null,
      },
    });
  } catch (error) {
    await markFailure(error);
    return { success: false, reason: 'database' };
  }

  return {
    success: true,
    reason: null,
    gameCodes,
    historyCursors,
    nextCursor: null,
    hasMore: false,
    lastSyncAt: startedAt,
    persistedCount: records.length,
    droppedCount: page.dropped,
  };
}

/** The webhook returns a complete snapshot and does not expose history cursors. */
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
