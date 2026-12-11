import { loadDrawResults } from '@/services/lottery-storage';
import { mergeRecords } from '@/services/lottery-merge';
import { formatCombination } from '@/services/lottery-normalize';
import {
  getDrawSession,
  getMonthBounds,
  groupRecordsByDrawDate,
  calculateDailyTotal,
  normalizeSelectedDays,
} from '@/utils/results-history';
import { getDigitSum } from '@/utils/digit-sum';
import { matchesSum, SUM_TARGETS } from '@/utils/results-sum-filter';
import {
  combinationMatchesSearchQuery,
  parseCombinationSearchTerms,
} from '@/utils/results-search';

import { getResultsDatabase } from './results-database';
import {
  RESULTS_METADATA_KEYS,
  RESULTS_PAGE_SIZE,
  parseDisplayLimit,
} from './results-schema';
import {
  evaluateInsertedResults,
  reconcileMatchesForUpdatedResults,
} from '../../collection/database/collection-repository';
import { queueMatchNotification } from '@/store/collectionMatchStore';

/**
 * Results repository.
 *
 * SQLite is the local source of truth. Records keep their full normalized JSON
 * for the detail sheet, while indexed columns support date and session queries
 * without loading the whole table into Zustand.
 */

const RESULT_COLUMNS = Object.freeze([
  'id',
  'source_id',
  'game_code',
  'game_name',
  'draw_date',
  'slot',
  'numbers',
  'original_combination',
  'corrected_combination',
  'is_manually_corrected',
  'extra_numbers',
  'prize_amount',
  'currency',
  'winners_count',
  'winners_status',
  'server_time',
  'fetched_at',
  'updated_at',
  'record_json',
]);

const SEARCH_DATE_BATCH_SIZE = 400;
export const SEARCH_RESULTS_PAGE_SIZE = 50;

const INSERT_RESULT_SQL = `
INSERT INTO lotto_results (${RESULT_COLUMNS.join(', ')})
VALUES (${RESULT_COLUMNS.map(() => '?').join(', ')})
`;

const UPDATE_RESULT_SQL = `
UPDATE lotto_results
SET ${RESULT_COLUMNS.filter((column) => column !== 'id')
  .map((column) => `${column} = ?`)
  .join(', ')}
WHERE id = ?
`;

const UPSERT_METADATA_SQL = `
INSERT INTO results_sync_metadata (key, value, updated_at)
VALUES (?, ?, ?)
ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`;

function textValue(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function nullableValue(value) {
  return textValue(value);
}

function timestampValue(value) {
  const text = textValue(value);
  if (!text) return null;
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function newerTimestamp(previous, incoming) {
  const previousTime = Date.parse(previous ?? '') || 0;
  const incomingTime = Date.parse(incoming ?? '') || 0;
  return incomingTime > previousTime ? incoming : previous;
}

const WINNERS_STATUS_RANK = Object.freeze({ final: 3, pending: 2, unknown: 1 });

function preferredWinnersStatus(previous, incoming) {
  const previousRank = WINNERS_STATUS_RANK[previous] ?? 0;
  const incomingRank = WINNERS_STATUS_RANK[incoming] ?? 0;
  return incomingRank > previousRank ? incoming : previous ?? incoming ?? null;
}

/**
 * Stable database identity.
 *
 * API `sourceId` wins. Only records without one use a deterministic composite
 * that excludes winning digits, so a pending-to-final number change updates
 * the same row instead of creating a duplicate.
 */
export function getStorageIdentity(record) {
  if (!record || typeof record !== 'object') return null;

  const sourceId = textValue(record.sourceId);
  if (sourceId) return `v2-source-${sourceId}`;

  const composite = [
    textValue(record.gameCode),
    textValue(record.drawDate),
    getDrawSession(record),
    textValue(record.drawTime),
  ].filter(Boolean);

  if (composite.length >= 2) return `v2-composite-${composite.join('|')}`;

  const recordId = textValue(record.id);
  if (!recordId) return null;
  return recordId.startsWith('v2-') ? recordId : `v2-${recordId}`;
}

function digitsFromText(value) {
  return typeof value === 'string' && /^\d{3}$/.test(value) ? value.split('') : null;
}

function parseStoredRecord(row) {
  if (!row?.record_json) return null;
  try {
    const parsed = JSON.parse(row.record_json);
    if (!parsed || typeof parsed !== 'object') return null;

    // `numbers` is the effective displayed combination: the manual correction
    // when one is active, otherwise the latest API value.
    const effectiveDigits = digitsFromText(row.numbers) ?? parsed.result;
    const originalDigits =
      digitsFromText(row.original_combination) ??
      (Array.isArray(parsed.result) ? parsed.result.map(String) : null) ??
      (Array.isArray(effectiveDigits) ? effectiveDigits.map(String) : []);
    const correctedDigits = digitsFromText(row.corrected_combination);
    const isManuallyCorrected = Boolean(correctedDigits) && row.is_manually_corrected === 1;

    return {
      ...parsed,
      id: row.id ?? parsed.id,
      result: Array.isArray(effectiveDigits) ? effectiveDigits.map(String) : [],
      originalResult: Array.isArray(originalDigits) ? originalDigits.map(String) : [],
      correctedResult: isManuallyCorrected ? correctedDigits.map(String) : null,
      isManuallyCorrected,
      sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      conflictSnapshots: Array.isArray(parsed.conflictSnapshots)
        ? parsed.conflictSnapshots
        : [],
    };
  } catch {
    throw new Error('Corrupt saved draw result');
  }
}

function rowValues(record, identity) {
  const now = new Date().toISOString();
  const nextRecord = { ...record, id: identity };
  const {
    originalResult,
    correctedResult,
    isManuallyCorrected,
    ...storedRecord
  } = nextRecord;
  const originalCombination = formatCombination(originalResult ?? nextRecord.result);
  const valueByColumn = {
    id: identity,
    source_id: nullableValue(nextRecord.sourceId),
    game_code: nullableValue(nextRecord.gameCode),
    game_name: nullableValue(nextRecord.gameName),
    draw_date: nullableValue(nextRecord.drawDate) ?? '',
    slot: nullableValue(nextRecord.slot ?? nextRecord.drawNumber),
    numbers: formatCombination(nextRecord.result),
    original_combination: originalCombination || null,
    corrected_combination: isManuallyCorrected && Array.isArray(correctedResult)
      ? formatCombination(correctedResult)
      : null,
    is_manually_corrected: isManuallyCorrected ? 1 : 0,
    extra_numbers: nullableValue(nextRecord.extraNumbers),
    prize_amount: nullableValue(nextRecord.jackpot),
    currency: nullableValue(nextRecord.currency),
    winners_count: nullableValue(nextRecord.totalWinners),
    winners_status: nullableValue(nextRecord.winnersStatus),
    server_time: nullableValue(nextRecord.serverTime),
    fetched_at: timestampValue(nextRecord.fetchedAt) ?? now,
    updated_at: now,
    // The JSON copy stays API-owned. Manual corrections live only in their
    // dedicated columns, so the API value and the displayed value never mix.
    record_json: JSON.stringify({
      ...storedRecord,
      result: Array.isArray(originalResult) ? originalResult : nextRecord.result,
    }),
  };

  return RESULT_COLUMNS.map((column) => valueByColumn[column] ?? null);
}

const OVERLAY_FIELDS = Object.freeze([
  'lottery',
  'drawNumber',
  'drawTime',
  'gameCode',
  'gameName',
  'slot',
  'sourceId',
  'drawId',
  'serverTime',
  'timezone',
  'jackpot',
  'currency',
  'totalWinners',
  'collectedAt',
]);

// Capture timestamps change on every request. Correction checks compare only
// API-owned result fields, so an unchanged draw is not rewritten.
const API_FINGERPRINT_FIELDS = Object.freeze([
  'lottery',
  'drawNumber',
  'drawTime',
  'gameCode',
  'gameName',
  'slot',
  'sourceId',
  'drawId',
  'serverTime',
  'timezone',
  'jackpot',
  'currency',
  'totalWinners',
  'winnersStatus',
  'provisional',
  'result',
  'sources',
  'conflict',
  'conflictSnapshots',
]);

function fingerprintValue(value) {
  if (Array.isArray(value)) {
    return value.map(fingerprintValue).sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right))
    );
  }
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().map((key) => [key, fingerprintValue(value[key])]);
  }
  return value ?? null;
}

function apiFingerprint(record) {
  return JSON.stringify(
    API_FINGERPRINT_FIELDS.map((field) => fingerprintValue(record[field]))
  );
}

function hasPublishedDigits(result) {
  return Array.isArray(result)
    && result.length === 3
    && result.every((digit) => /^\d$/.test(String(digit)));
}

function overlayMetadata(base, incoming) {
  const next = { ...base };
  for (const field of OVERLAY_FIELDS) {
    const value = incoming[field];
    if (value !== null && value !== undefined && value !== '') next[field] = value;
  }
  return next;
}

function mergeForStorage(existing, incoming) {
  const identity = incoming.id;
  const normalizedIncoming = {
    ...incoming,
    id: identity,
    result: Array.isArray(incoming.result) ? incoming.result.map(String) : [],
    sources: Array.isArray(incoming.sources) ? incoming.sources : [],
    conflictSnapshots: Array.isArray(incoming.conflictSnapshots)
      ? incoming.conflictSnapshots
      : [],
  };
  if (!existing) return normalizedIncoming;

  // A pending row can have no digits yet. Filling those digits is an update,
  // not a conflicting result, so it must not be frozen by mergeRecords.
  const shouldAdoptNumbers =
    !hasPublishedDigits(existing.result) && hasPublishedDigits(normalizedIncoming.result);
  const mergedBySource = mergeRecords([existing], [normalizedIncoming]).records[0] ?? existing;
  const merged = shouldAdoptNumbers
    ? {
        ...mergedBySource,
        result: [...normalizedIncoming.result],
        conflict: existing.conflict === true,
        conflictSnapshots: Array.isArray(existing.conflictSnapshots)
          ? existing.conflictSnapshots
          : [],
      }
    : mergedBySource;

  const winnersStatus = preferredWinnersStatus(
    existing.winnersStatus,
    normalizedIncoming.winnersStatus
  );
  const provisional = winnersStatus === 'final'
    ? false
    : winnersStatus
      ? true
      : existing.provisional ?? normalizedIncoming.provisional;

  return {
    ...overlayMetadata(merged, normalizedIncoming),
    id: identity,
    winnersStatus,
    provisional,
    fetchedAt: newerTimestamp(existing.fetchedAt, normalizedIncoming.fetchedAt),
    lastVerifiedAt: newerTimestamp(
      existing.lastVerifiedAt,
      normalizedIncoming.lastVerifiedAt
    ) ?? existing.lastVerifiedAt ?? normalizedIncoming.lastVerifiedAt ?? null,
    lastSuccessfulCaptureAt: newerTimestamp(
      existing.lastSuccessfulCaptureAt,
      normalizedIncoming.lastSuccessfulCaptureAt
    ),
  };
}

async function upsertRecordsInTransaction(db, records, stats, options = {}) {
  const { allowedDrawDate = null, skipUnchanged = false } = options;
  const insertedCollector = options.insertedRecords;
  const updatedCollector = options.updatedRecords;

  for (const record of Array.isArray(records) ? records : []) {
    if (allowedDrawDate && record.drawDate !== allowedDrawDate) {
      stats.skipped += 1;
      continue;
    }

    const identity = getStorageIdentity(record);
    if (!identity) {
      stats.skipped += 1;
      continue;
    }

    const previousRow = await db.getFirstAsync(
      'SELECT * FROM lotto_results WHERE id = ?',
      [identity]
    );
    const existing = previousRow ? parseStoredRecord(previousRow) : null;

    // Merge against the API-side digits, never the manual correction. An API
    // update therefore compares original-to-original and still lands while a
    // correction is active.
    const apiExisting = existing
      ? {
          ...existing,
          result: Array.isArray(existing.originalResult)
            ? existing.originalResult
            : existing.result,
        }
      : null;
    const mergedApi = mergeForStorage(apiExisting, { ...record, id: identity });

    const hasActiveCorrection = Boolean(
      existing?.isManuallyCorrected && existing.correctedResult
    );
    // mergeRecords freezes a conflicting API digit change. With an active
    // correction that freeze must not hide the new API value, so compare the
    // published digits separately before deciding the row is unchanged.
    const originalDigitsChanged =
      hasActiveCorrection &&
      hasPublishedDigits(record.result) &&
      formatCombination(record.result) !== formatCombination(apiExisting?.result ?? []);

    if (
      skipUnchanged &&
      apiExisting &&
      !originalDigitsChanged &&
      apiFingerprint(apiExisting) === apiFingerprint(mergedApi)
    ) {
      stats.unchanged += 1;
      continue;
    }

    // The latest API value always replaces the stored original. If the API
    // supplied no new published digits, the previously stored original stays.
    const originalResult =
      hasActiveCorrection && hasPublishedDigits(record.result)
        ? record.result.map(String)
        : mergedApi.result;
    const effectiveResult = hasActiveCorrection
      ? existing.correctedResult
      : originalResult;
    const nextRecord = {
      ...mergedApi,
      id: identity,
      result: effectiveResult,
      originalResult: Array.isArray(originalResult) ? originalResult : [],
      correctedResult: hasActiveCorrection ? existing.correctedResult : null,
      isManuallyCorrected: hasActiveCorrection,
    };

    const values = rowValues(nextRecord, identity);
    const writeOutcome = {
      id: identity,
      numbers: formatCombination(effectiveResult),
      drawDate: nextRecord.drawDate ?? '',
      gameCode: nextRecord.gameCode ?? null,
    };
    if (existing) {
      await db.runAsync(UPDATE_RESULT_SQL, [...values.slice(1), identity]);
      stats.updated += 1;
      updatedCollector?.push(writeOutcome);
    } else {
      await db.runAsync(INSERT_RESULT_SQL, values);
      stats.inserted += 1;
      insertedCollector?.push(writeOutcome);
    }
  }

  return stats;
}

function metadataTextValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

async function writeMetadataInTransaction(db, metadata) {
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (!key) continue;
    const text = metadataTextValue(value);
    if (text === null) continue;
    await db.runAsync(UPSERT_METADATA_SQL, [key, text, now]);
  }
}

function emptyUpsertStats() {
  return { inserted: 0, updated: 0, skipped: 0, unchanged: 0 };
}

/**
 * Post-transaction Collection match evaluation. Runs only after the results
 * transaction committed, so a failed write never queues a notification.
 * Failures here are logged and never break synchronization.
 */
async function runCollectionMatchEvaluation({ insertedRecords = [], updatedRecords = [] } = {}) {
  if (insertedRecords.length === 0 && updatedRecords.length === 0) return;
  try {
    if (insertedRecords.length > 0) {
      const outcome = await evaluateInsertedResults(insertedRecords);
      if (outcome.matchedCount > 0) {
        queueMatchNotification(outcome.matchedCount);
      }
    }
    if (updatedRecords.length > 0) {
      await reconcileMatchesForUpdatedResults(updatedRecords);
    }
  } catch (error) {
    console.warn('Collection match evaluation failed', error);
  }
}

/** Inserts or updates records atomically. Conflicting digits are never replaced. */
export async function upsertRecords(records, options = {}) {
  const db = await getResultsDatabase();
  const matchInput = { insertedRecords: [], updatedRecords: [] };
  let stats;
  await db.withExclusiveTransactionAsync(async (txn) => {
    stats = await upsertRecordsInTransaction(txn, records, emptyUpsertStats(), {
      ...options,
      ...matchInput,
    });
  });
  await runCollectionMatchEvaluation(matchInput);
  return stats;
}

/** Reads one draw by its stored identity. */
export async function getResultById(id) {
  const db = await getResultsDatabase();
  const row = await db.getFirstAsync(
    'SELECT * FROM lotto_results WHERE id = ?',
    [id]
  );
  return row ? parseStoredRecord(row) : null;
}

function correctionMatchOutcome(record, numbers) {
  return {
    id: record.id,
    numbers,
    drawDate: record.drawDate ?? '',
    gameCode: record.gameCode ?? null,
  };
}

/**
 * Applies a manual correction without touching the API-owned original.
 *
 * Only the displayed combination and the correction columns change. The
 * stored record id and every draw metadata field stay as they were.
 */
export async function applyResultCorrection({ id, correctedDigits } = {}) {
  const digitsText = typeof correctedDigits === 'string'
    ? correctedDigits.trim()
    : '';
  if (!/^\d{3}$/.test(digitsText)) {
    throw new Error('A corrected combination must be exactly three digits');
  }

  const db = await getResultsDatabase();
  let outcome;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync(
      'SELECT * FROM lotto_results WHERE id = ?',
      [id]
    );
    if (!row) throw new Error('Draw result not found');

    const record = parseStoredRecord(row);
    if (!record) throw new Error('Draw result not found');

    const correctedResult = digitsText.split('');
    await txn.runAsync(
      `UPDATE lotto_results
       SET corrected_combination = ?, is_manually_corrected = 1,
           numbers = ?, updated_at = ?
       WHERE id = ?`,
      [digitsText, digitsText, new Date().toISOString(), id]
    );

    outcome = {
      record: {
        ...record,
        result: correctedResult,
        correctedResult,
        isManuallyCorrected: true,
      },
      matchOutcome: correctionMatchOutcome(record, digitsText),
    };
  });

  // Corrections are not new API results, so only existing matches are
  // reconciled. No Collection notification is queued.
  await runCollectionMatchEvaluation({ updatedRecords: [outcome.matchOutcome] });
  return outcome.record;
}

/** Clears a manual correction and displays the latest API combination. */
export async function restoreOriginalResult(id) {
  const db = await getResultsDatabase();
  let outcome;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync(
      'SELECT * FROM lotto_results WHERE id = ?',
      [id]
    );
    if (!row) throw new Error('Draw result not found');

    const record = parseStoredRecord(row);
    if (!record) throw new Error('Draw result not found');

    const originalDigits = Array.isArray(record.originalResult)
      ? record.originalResult
      : [];
    const originalText = formatCombination(originalDigits);

    await txn.runAsync(
      `UPDATE lotto_results
       SET corrected_combination = NULL, is_manually_corrected = 0,
           numbers = ?, updated_at = ?
       WHERE id = ?`,
      [originalText, new Date().toISOString(), id]
    );

    outcome = {
      record: {
        ...record,
        result: originalDigits,
        correctedResult: null,
        isManuallyCorrected: false,
      },
      matchOutcome: correctionMatchOutcome(record, originalText),
    };
  });

  await runCollectionMatchEvaluation({ updatedRecords: [outcome.matchOutcome] });
  return outcome.record;
}

/** Persists normalized records and their sync metadata in one transaction. */
export async function persistSyncResult({ records, metadata } = {}) {
  const db = await getResultsDatabase();
  const matchInput = { insertedRecords: [], updatedRecords: [] };
  let stats;
  try {
    await db.withExclusiveTransactionAsync(async (txn) => {
      stats = await upsertRecordsInTransaction(
        txn,
        records,
        emptyUpsertStats(),
        matchInput
      );
      await writeMetadataInTransaction(txn, metadata);
    });
  } catch (error) {
    await saveSyncState({
      [RESULTS_METADATA_KEYS.LAST_ERROR]: 'Local results could not be saved',
    }).catch(() => {});
    throw error;
  }
  await runCollectionMatchEvaluation(matchInput);
  return stats;
}

export async function saveSyncState(metadata) {
  const db = await getResultsDatabase();
  return db.withExclusiveTransactionAsync(async (txn) => {
    await writeMetadataInTransaction(txn, metadata);
  });
}

/** Persists how many newest cached rows the Results screen may display. */
export async function setDisplayLimit(limit) {
  const displayLimit = parseDisplayLimit(limit);
  await saveSyncState({ [RESULTS_METADATA_KEYS.DISPLAY_LIMIT]: displayLimit });
  return displayLimit;
}

export async function getSyncMetadata() {
  const db = await getResultsDatabase();
  const rows = await db.getAllAsync(
    'SELECT key, value FROM results_sync_metadata'
  );
  const metadata = {};
  for (const row of rows ?? []) {
    if (!row?.key) continue;
    metadata[row.key] = row.value;
  }
  return metadata;
}

function parseJsonMetadata(value, fallback) {
  if (typeof value !== 'string' || value.length === 0) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function cleanGameCodes(value) {
  if (!Array.isArray(value)) return [];
  const codes = [];
  for (const code of value) {
    if (typeof code === 'string' && code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

function cleanCursors(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const cursors = {};
  for (const [code, cursor] of Object.entries(value)) {
    if (code && typeof cursor === 'string' && cursor) cursors[code] = cursor;
  }
  return cursors;
}

function firstCursor(cursors) {
  return Object.values(cursors).find((cursor) => typeof cursor === 'string' && cursor) ?? null;
}

function syncStateFromMetadata(metadata) {
  const gameCodes = cleanGameCodes(
    parseJsonMetadata(metadata[RESULTS_METADATA_KEYS.GAME_CODES], [])
  );
  const historyCursors = cleanCursors(
    parseJsonMetadata(metadata[RESULTS_METADATA_KEYS.HISTORY_CURSORS], {})
  );
  return {
    displayLimit: parseDisplayLimit(metadata[RESULTS_METADATA_KEYS.DISPLAY_LIMIT]),
    gameCodes,
    historyCursors,
    nextCursor: firstCursor(historyCursors),
    hasMore: metadata[RESULTS_METADATA_KEYS.HAS_MORE] === '1',
    lastSyncAt: metadata[RESULTS_METADATA_KEYS.LAST_SYNC_AT] ?? null,
  };
}

export async function getResultsSyncState() {
  const [metadata, drawMonths] = await Promise.all([getSyncMetadata(), getDrawMonths()]);
  return { ...syncStateFromMetadata(metadata), drawMonths };
}

function buildDayExpression(days, params) {
  const selectedDays = normalizeSelectedDays(days);
  if (selectedDays.length === 0) return null;

  const placeholders = selectedDays.map(() => '?').join(', ');
  for (const day of selectedDays) params.push(String(day).padStart(2, '0'));
  return `/* day-filter */ (substr(draw_date, 9, 2) IN (${placeholders}))`;
}

function buildDigitMatchExpression(query, params) {
  const terms = parseCombinationSearchTerms(query);
  if (terms.length === 0) return null;

  const termExpressions = terms.map((term) => {
    const digitClauses = [];
    for (const [digit, count] of term.counts) {
      digitClauses.push(
        `(length(numbers) - length(replace(numbers, ?, '')) >= ?)`
      );
      params.push(digit, count);
    }
    return `/* digit-term */ (${digitClauses.join(' AND ')})`;
  });

  return `/* digit-match */ (${termExpressions.join(' OR ')})`;
}

function buildResultFilters({
  date = null,
  month = null,
  days = [],
  query = null,
  searchQuery = null,
} = {}) {
  const conditions = [];
  const params = [];

  if (typeof date === 'string' && date) {
    conditions.push('draw_date = ?');
    params.push(date);
  } else {
    const months = Array.isArray(month) ? [...new Set(month)] : month ? [month] : [];
    const ranges = months.map(getMonthBounds);
    if (Array.isArray(month) && ranges.some((bounds) => !bounds)) {
      throw new RangeError('Invalid month in Results filter.');
    }
    const validRanges = ranges.filter(Boolean);
    if (validRanges.length) {
      const expressions = validRanges.map(({ start, end }) => {
        params.push(start, end);
        return '(draw_date >= ? AND draw_date < ?)';
      });
      conditions.push(expressions.length === 1 ? expressions[0] : `(${expressions.join(' OR ')})`);
    }
  }

  const dayMatch = buildDayExpression(days, params);
  if (dayMatch) conditions.push(dayMatch);

  const activeQuery = typeof searchQuery === 'string'
    ? searchQuery
    : typeof query === 'string' ? query : '';
  const digitMatch = buildDigitMatchExpression(activeQuery, params);
  if (digitMatch) conditions.push(digitMatch);

  return { conditions, params, where: conditions.join(' AND ') };
}

export async function getResultsPage({
  date = null,
  month = null,
  days = [],
  query = null,
  limit = RESULTS_PAGE_SIZE,
} = {}) {
  const db = await getResultsDatabase();
  const pageSize = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : RESULTS_PAGE_SIZE;
  const { where, params: filterParams } = buildResultFilters({ date, month, days, query });
  const whereSql = where ? `WHERE ${where} ` : '';
  const rows = await db.getAllAsync(
    `SELECT * FROM lotto_results ${whereSql}ORDER BY draw_date DESC, id DESC LIMIT ?`,
    [...filterParams, pageSize]
  );
  return (rows ?? []).map(parseStoredRecord).filter(Boolean);
}

export async function getDrawDates({
  date = null,
  month = null,
  days = [],
  query = null,
  before = null,
  limit = RESULTS_PAGE_SIZE,
} = {}) {
  const db = await getResultsDatabase();
  const pageSize = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : RESULTS_PAGE_SIZE;
  const {
    conditions: filterConditions,
    params: filterParams,
  } = buildResultFilters({ date, month, days, query });
  const conditions = ['draw_date IS NOT NULL', "draw_date <> ''", ...filterConditions];
  if (before) {
    conditions.push('/* before-date */ draw_date < ?');
    filterParams.push(before);
  }
  const rows = await db.getAllAsync(
    `SELECT DISTINCT draw_date FROM lotto_results
     WHERE ${conditions.join(' AND ')}
     ORDER BY draw_date DESC LIMIT ?`,
    [...filterParams, pageSize]
  );
  return (rows ?? [])
    .map((row) => row?.draw_date)
    .filter((item) => typeof item === 'string' && item.length > 0);
}

export async function getDrawMonths() {
  const db = await getResultsDatabase();
  const rows = await db.getAllAsync(
    `SELECT DISTINCT substr(draw_date, 1, 7) AS month FROM lotto_results
     WHERE draw_date IS NOT NULL AND draw_date <> ''
     ORDER BY month DESC`
  );

  return (rows ?? [])
    .map((row) => row?.month)
    .filter((month) => typeof month === 'string' && /^\d{4}-\d{2}$/.test(month));
}

export async function searchResults(query, { days = [], limit = RESULTS_PAGE_SIZE } = {}) {
  return getResultsPage({ days, query, limit });
}

/**
 * Finds IDs of SQLite rows that match a digit search. SQL narrows the candidate
 * set; the shared matcher gives the final answer without loading record JSON.
 */
async function getMatchingResultInfo(query, { date = null, month = null, days = [] } = {}) {
  const terms = parseCombinationSearchTerms(query);
  if (terms.length === 0) return { ids: [], dates: [] };

  const db = await getResultsDatabase();
  const { where, params } = buildResultFilters({ date, month, days, searchQuery: query });
  const whereSql = where ? `WHERE ${where} ` : '';
  const rows = await db.getAllAsync(
    `SELECT id, numbers, draw_date FROM lotto_results ${whereSql}ORDER BY draw_date DESC, id DESC`,
    params
  );

  const ids = new Set();
  const dates = new Set();
  for (const row of rows ?? []) {
    if (!row?.id || !combinationMatchesSearchQuery(row.numbers, query)) continue;
    ids.add(row.id);
    if (typeof row.draw_date === 'string' && row.draw_date.length > 0) {
      dates.add(row.draw_date);
    }
  }
  return { ids: [...ids], dates: [...dates] };
}

export async function getMatchingResultIds(query, options = {}) {
  const { ids } = await getMatchingResultInfo(query, options);
  return ids;
}

/** Fetch complete date groups for a bounded page of matching saved draws. */
export async function getSearchFilteredPage({
  date = null, month = null, days = [], searchQuery, before = null,
  limit = SEARCH_RESULTS_PAGE_SIZE,
} = {}) {
  if (parseCombinationSearchTerms(searchQuery).length === 0) {
    return { records: [], matchingIds: [], cursor: null, hasMore: false };
  }
  const pageSize = Number.isInteger(limit) && limit > 0 ? limit : SEARCH_RESULTS_PAGE_SIZE;
  const dates = await getDrawDates({
    date, month, days, query: searchQuery, before, limit: pageSize + 1,
  });
  const hasMore = dates.length > pageSize;
  const pageDates = dates.slice(0, pageSize);
  const records = [];
  const matchingIds = [];
  const db = await getResultsDatabase();
  for (let index = 0; index < pageDates.length; index += SEARCH_DATE_BATCH_SIZE) {
    const batch = pageDates.slice(index, index + SEARCH_DATE_BATCH_SIZE);
    const rows = await db.getAllAsync(
      `SELECT * FROM lotto_results WHERE draw_date IN (${batch.map(() => '?').join(', ')})
       ORDER BY draw_date DESC, id DESC`,
      batch
    );
    for (const row of rows) {
      const record = parseStoredRecord(row);
      if (!record) continue;
      records.push(record);
      if (row.id && combinationMatchesSearchQuery(row.numbers, searchQuery)) {
        matchingIds.push(row.id);
      }
    }
  }
  return {
    records,
    matchingIds,
    cursor: hasMore ? pageDates[pageDates.length - 1] : null,
    hasMore,
  };
}

// This SQL expression is the database-side equivalent of getDigitSum. It is
// used only to narrow candidate dates; the shared JS utilities decide matches.
const SQL_DIGIT_SUM = `CASE WHEN length(numbers) = 3 AND numbers NOT GLOB '*[^0-9]*'
  THEN CAST(substr(numbers, 1, 1) AS INTEGER) + CAST(substr(numbers, 2, 1) AS INTEGER)
    + CAST(substr(numbers, 3, 1) AS INTEGER) END`;
const SUM_CANDIDATE_BATCH = 40;
export const SUM_RESULTS_PAGE_SIZE = 50;

export async function getSumFilteredPage({
  date = null, month = null, days = [], searchQuery = null, sumFilter, before = null,
  limit = SUM_RESULTS_PAGE_SIZE,
} = {}) {
  const db = await getResultsDatabase();
  const records = [];
  const matchingIds = [];
  const dates = [];
  let cursor = before;
  const pageSize = Number.isInteger(limit) && limit > 0 ? limit : SUM_RESULTS_PAGE_SIZE;

  while (true) {
    const { conditions, params } = buildResultFilters({ date, month, days });
    conditions.push("draw_date <> ''");
    if (cursor) {
      conditions.push('draw_date < ?');
      params.push(cursor);
    }
    const digitParams = [];
    const digitMatch = buildDigitMatchExpression(searchQuery, digitParams);
    if (digitMatch) {
      conditions.push(`EXISTS (SELECT 1 FROM lotto_results AS matched
        WHERE matched.draw_date = candidates.draw_date AND ${digitMatch})`);
      params.push(...digitParams);
    }
    let having = '';
    if (sumFilter.target === SUM_TARGETS.DAILY) {
      // Duplicates and unknown sessions can only widen these bounds. Verify
      // actual displayed sessions after fetching this bounded candidate batch.
      having = `HAVING (MIN(${SQL_DIGIT_SUM}) <= ? AND SUM(${SQL_DIGIT_SUM}) >= ?)
        OR SUM(CASE WHEN ${SQL_DIGIT_SUM} IS NULL THEN 1 ELSE 0 END) > 0`;
      params.push(Math.max(...sumFilter.values), Math.min(...sumFilter.values));
    }
    params.push(SUM_CANDIDATE_BATCH);
    const candidateRows = await db.getAllAsync(
      `SELECT draw_date FROM lotto_results AS candidates
       WHERE ${conditions.join(' AND ')}
       GROUP BY draw_date ${having}
       ORDER BY draw_date DESC LIMIT ?`,
      params
    );
    if (!candidateRows.length) return { records, matchingIds, dates, hasMore: false, cursor: null };

    const candidateDates = candidateRows.map((row) => row.draw_date);
    const rows = await db.getAllAsync(
      `SELECT * FROM lotto_results WHERE draw_date IN (${candidateDates.map(() => '?').join(', ')})
       ORDER BY draw_date DESC, id DESC`,
      candidateDates
    );
    const parsedRecords = rows.map(parseStoredRecord).filter(Boolean);
    const groups = groupRecordsByDrawDate(parsedRecords);
    for (const group of groups) {
      const displayed = Object.values(group.sessions).filter(Boolean);
      const searchMatches = searchQuery
        ? displayed.filter((record) => combinationMatchesSearchQuery(formatCombination(record.result), searchQuery))
        : displayed;
      if (searchQuery && searchMatches.length === 0) continue;
      if (sumFilter.target === SUM_TARGETS.DAILY
        && !matchesSum(calculateDailyTotal(group, getDigitSum), sumFilter)) continue;
      if (dates.length === pageSize) {
        return { records, matchingIds, dates, hasMore: true, cursor: dates[dates.length - 1] };
      }
      dates.push(group.date);
      // Keep every stored row for this date so the existing grouping order wins.
      records.push(...parsedRecords.filter((record) => record.drawDate === group.date));
      for (const record of searchMatches) {
        if (sumFilter.target !== SUM_TARGETS.DRAW
          || matchesSum(getDigitSum(record.result), sumFilter)) matchingIds.push(record.id);
      }
    }
    cursor = candidateDates[candidateDates.length - 1];
    if (candidateDates.length < SUM_CANDIDATE_BATCH) {
      return { records, matchingIds, dates, hasMore: false, cursor: null };
    }
  }
}

export async function getRecordCount({ date = null, month = null, days = [], query = null } = {}) {
  const db = await getResultsDatabase();
  const { where, params } = buildResultFilters({ date, month, days, query });
  const whereSql = where ? ` WHERE ${where}` : '';
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS count FROM lotto_results${whereSql}`,
    params
  );
  return Number(row?.count ?? 0);
}

/**
 * Imports the previous AsyncStorage cache once. Existing SQLite data always
 * wins, and a failed import never blocks the screen.
 */
export async function importLegacyCacheIfEmpty() {
  let metadata;
  try {
    metadata = await getSyncMetadata();
  } catch {
    return false;
  }

  if (metadata[RESULTS_METADATA_KEYS.LEGACY_IMPORTED] === '1') return false;

  try {
    const count = await getRecordCount();
    if (count > 0) {
      await saveSyncState({ [RESULTS_METADATA_KEYS.LEGACY_IMPORTED]: '1' });
      return false;
    }

    const cache = await loadDrawResults();
    const records = Array.isArray(cache?.records) ? cache.records : [];
    if (records.length > 0) await upsertRecords(records);

    await saveSyncState({
      [RESULTS_METADATA_KEYS.LEGACY_IMPORTED]: '1',
      [RESULTS_METADATA_KEYS.GAME_CODES]: cache?.gameCodes ?? [],
      [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: cache?.historyCursors ?? {},
      [RESULTS_METADATA_KEYS.HAS_MORE]: cache?.hasMore === true,
      [RESULTS_METADATA_KEYS.LAST_SYNC_AT]: cache?.lastSyncAt ?? null,
    });
    return records.length > 0;
  } catch (error) {
    console.warn('Failed to import cached draw results into SQLite:', error);
    return false;
  }
}

/** One snapshot for the screen: page rows, matching dates, and sync state. */
export async function getResultsSnapshot({
  date = null,
  month = null,
  days = [],
  query = null,
  searchQuery = null,
  limit = null,
  searchLimit = SEARCH_RESULTS_PAGE_SIZE,
} = {}) {
  await importLegacyCacheIfEmpty();

  const metadata = await getSyncMetadata();
  const displayLimit = parseDisplayLimit(
    metadata[RESULTS_METADATA_KEYS.DISPLAY_LIMIT]
  );
  const effectiveLimit = limit === null ? displayLimit : limit;
  const activeSearchQuery = typeof searchQuery === 'string'
    ? searchQuery
    : typeof query === 'string' ? query : '';

  const [pageRecords, drawDates, totalCount, drawMonths, searchPage] = await Promise.all([
    getResultsPage({
      date, month, days,
      limit: activeSearchQuery ? Math.min(effectiveLimit, RESULTS_PAGE_SIZE) : effectiveLimit,
    }),
    getDrawDates({ date, month, days, limit: effectiveLimit }),
    getRecordCount({ date, month, days }),
    getDrawMonths(),
    activeSearchQuery
      ? getSearchFilteredPage({ date, month, days, searchQuery: activeSearchQuery, limit: searchLimit })
      : Promise.resolve({ records: [], matchingIds: [], cursor: null, hasMore: false }),
  ]);

  let records = pageRecords;
  if (searchPage.records.length > 0) {
    const byId = new Map(pageRecords.map((record) => [record.id, record]));
    for (const record of searchPage.records) {
      if (!byId.has(record.id)) byId.set(record.id, record);
    }
    records = [...byId.values()].sort(
      (a, b) =>
        String(b.drawDate ?? '').localeCompare(String(a.drawDate ?? '')) ||
        String(b.id).localeCompare(String(a.id))
    );
  }

  return {
    records,
    drawDates,
    drawMonths,
    totalCount,
    matchingIds: searchPage.matchingIds,
    searchCursor: searchPage.cursor,
    searchHasMore: searchPage.hasMore,
    ...syncStateFromMetadata(metadata),
  };
}
