import { loadDrawResults } from '@/services/lottery-storage';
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
import { validateManualResultInput } from '@/utils/manual-result';

import { getResultsDatabase } from './results-database';
import {
  RESULTS_METADATA_KEYS,
  RESULTS_PAGE_SIZE,
  RESULTS_V2_TABLE_COLUMNS,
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
 * SQLite is the local source of truth. All active reads and writes use
 * `results_v2`; `lotto_results` is removed after its data is verified there.
 */

const SEARCH_DATE_BATCH_SIZE = 400;
export const SEARCH_RESULTS_PAGE_SIZE = 50;

const INSERT_RESULT_SQL = `
INSERT INTO results_v2 (${RESULTS_V2_TABLE_COLUMNS.join(', ')})
VALUES (${RESULTS_V2_TABLE_COLUMNS.map(() => '?').join(', ')})
`;

const UPSERT_METADATA_SQL = `
INSERT INTO results_sync_metadata (key, value, updated_at)
VALUES (?, ?, ?)
ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
`;

const JOINED_RESULTS_SQL = `
FROM results_v2 AS r
LEFT JOIN result_corrections AS c ON c.drawId = r.id
LEFT JOIN result_manual_entries AS m ON m.drawId = r.id
`;

const SELECT_RESULTS_SQL = `
SELECT r.*, c.originalResult AS correctionOriginalResult,
  c.correctedResult, c.correctedAt, m.drawId AS manualEntryId
${JOINED_RESULTS_SQL}
`;

const RESULTS_DATE_EXPRESSION = 'r.drawDate';
const EFFECTIVE_RESULT_EXPRESSION = 'COALESCE(c.correctedResult, r.result)';
const DRAW_IDENTITY_QUERY_BATCH_SIZE = 400;

function textValue(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function timestampValue(value) {
  const text = textValue(value);
  if (!text) return null;
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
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

function validDrawDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function normalizedDigits(value) {
  const digits = typeof value === 'string'
    ? value.trim()
    : Array.isArray(value) ? value.map(String).join('') : '';
  return /^\d{3}$/.test(digits) ? digits : null;
}

function normalizedNumber(value, integer = false) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) return null;
  return number;
}

function parseStoredRecord(row) {
  if (!row?.id) return null;
  const rawDigits = digitsFromText(row.result);
  const correctedDigits = digitsFromText(row.correctedResult);
  if (!rawDigits) throw new Error('Corrupt saved draw result');

  const effectiveDigits = correctedDigits ?? rawDigits;
  const winnersStatus = row.winnersStatus ?? null;
  const slot = row.slot;
  const session = getDrawSession({ slot, gameCode: slot, drawTime: slot });
  return {
    id: row.id,
    lottery: '3DL',
    sourceId: row.id.startsWith('v2-source-') ? row.id.slice('v2-source-'.length) : null,
    gameName: '3D Lotto',
    gameCode: session ? `3d_lotto_${session}` : null,
    drawNumber: slot,
    slot,
    drawDate: row.drawDate,
    result: effectiveDigits,
    originalResult: digitsFromText(row.correctionOriginalResult) ?? rawDigits,
    correctedResult: correctedDigits,
    correctedAt: row.correctedAt ?? null,
    isManuallyCorrected: correctedDigits !== null,
    jackpot: row.jackpot === null || row.jackpot === undefined
      ? null
      : String(row.jackpot),
    totalWinners: row.totalWinners ?? null,
    winnersStatus,
    provisional: winnersStatus === 'pending' || winnersStatus === 'unknown',
    fetchedAt: row.fetchedAt ?? null,
    updatedAt: row.updatedAt ?? null,
    ...(row.manualEntryId ? { isManuallyEntered: true } : {}),
  };
}

async function upsertRecordsInTransaction(db, records, stats, options = {}) {
  const { allowedDrawDate = null } = options;
  const insertedCollector = options.insertedRecords;
  const updatedCollector = options.updatedRecords;
  const inputRecords = Array.isArray(records) ? records : [];
  const existingIdentities = await getExistingDrawIdentities(db, inputRecords);

  for (const record of inputRecords) {
    if (allowedDrawDate && record.drawDate !== allowedDrawDate) {
      stats.skipped += 1;
      continue;
    }

    const recordIdentity = getStorageIdentity(record);
    const digits = normalizedDigits(record?.result);
    const drawDate = record?.drawDate;
    const slot = textValue(record?.slot ?? record?.drawNumber ?? record?.gameCode);
    const session = getDrawSession(record);
    const identityKey = drawIdentityKey(drawDate, session);
    const manualIdentity = identityKey
      ? existingIdentities.manual.get(identityKey)
      : null;
    if (manualIdentity) {
      stats.unchanged += 1;
      continue;
    }
    const aliasIdentity = !textValue(record?.sourceId)
      ? existingIdentities.all.get(identityKey)
      : null;
    const identity = aliasIdentity ?? recordIdentity;
    if (!identity || !validDrawDate(drawDate) || !slot || !digits) {
      stats.skipped += 1;
      continue;
    }

    if (options.onlyInsertMissing && identityKey && existingIdentities.all.has(identityKey)) {
      stats.unchanged += 1;
      continue;
    }

    const previousRow = await db.getFirstAsync(
      `SELECT r.result, r.jackpot, r.totalWinners, r.winnersStatus, c.correctedResult
       ${JOINED_RESULTS_SQL}
       WHERE r.id = ?`,
      [identity]
    );
    const jackpot = normalizedNumber(record.jackpot) ?? previousRow?.jackpot ?? null;
    const totalWinners = normalizedNumber(record.totalWinners, true)
      ?? previousRow?.totalWinners
      ?? null;
    const winnersStatus = ['pending', 'final', 'unknown'].includes(record.winnersStatus)
      ? record.winnersStatus
      : previousRow?.winnersStatus ?? null;
    const fetchedAt = timestampValue(record.fetchedAt);
    const updatedAt = timestampValue(record.updatedAt) ?? new Date().toISOString();

    if (
      previousRow
      && previousRow.result === digits
      && previousRow.jackpot === jackpot
      && previousRow.totalWinners === totalWinners
      && previousRow.winnersStatus === winnersStatus
    ) {
      if (fetchedAt) {
        await db.runAsync(
          'UPDATE results_v2 SET fetchedAt = ? WHERE id = ?',
          [fetchedAt, identity]
        );
      }
      stats.unchanged += 1;
      continue;
    }

    const valuesByColumn = {
      id: identity,
      drawDate,
      slot,
      result: digits,
      jackpot,
      totalWinners,
      winnersStatus,
      fetchedAt,
      updatedAt,
    };
    const values = RESULTS_V2_TABLE_COLUMNS.map((column) => valuesByColumn[column] ?? null);
    const effectiveResult = previousRow?.correctedResult ?? digits;
    const writeOutcome = {
      id: identity,
      numbers: effectiveResult,
      drawDate,
      gameCode: session ? `3d_lotto_${session}` : null,
    };
    if (previousRow) {
      await db.runAsync(
        `UPDATE results_v2
         SET drawDate = ?, slot = ?, result = ?, jackpot = ?, totalWinners = ?,
             winnersStatus = ?, fetchedAt = ?, updatedAt = ?
         WHERE id = ?`,
        [...values.slice(1), identity]
      );
      stats.updated += 1;
      updatedCollector?.push(writeOutcome);
    } else {
      await db.runAsync(INSERT_RESULT_SQL, values);
      stats.inserted += 1;
      insertedCollector?.push(writeOutcome);
    }
    if (identityKey && !existingIdentities.all.has(identityKey)) {
      existingIdentities.all.set(identityKey, identity);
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

function drawIdentityKey(drawDate, session) {
  return session ? `${drawDate}|${session}` : null;
}

async function getExistingDrawIdentities(db, records) {
  const dates = [...new Set(
    records
      .map((record) => record?.drawDate)
      .filter((drawDate) => validDrawDate(drawDate))
  )];
  const identities = { all: new Map(), manual: new Map() };

  for (let index = 0; index < dates.length; index += DRAW_IDENTITY_QUERY_BATCH_SIZE) {
    const batch = dates.slice(index, index + DRAW_IDENTITY_QUERY_BATCH_SIZE);
    const rows = await db.getAllAsync(
      `SELECT r.id, r.drawDate, r.slot, m.drawId AS manualEntryId
       FROM results_v2 AS r
       LEFT JOIN result_manual_entries AS m ON m.drawId = r.id
       WHERE drawDate IN (${batch.map(() => '?').join(', ')})
       ORDER BY r.drawDate DESC, r.id DESC`,
      batch
    );
    for (const row of rows ?? []) {
      const session = getDrawSession({
        slot: row.slot,
        gameCode: row.slot,
        drawTime: row.slot,
      });
      const key = drawIdentityKey(row.drawDate, session);
      if (!key) continue;
      if (!identities.all.has(key)) identities.all.set(key, row.id);
      if (row.manualEntryId && !identities.manual.has(key)) {
        identities.manual.set(key, row.id);
      }
    }
  }

  return identities;
}

/**
 * Post-transaction Collection match evaluation. Runs only after the results
 * transaction committed, so a failed write never queues a notification.
 * Failures here are logged and never break synchronization.
 */
async function runCollectionMatchEvaluation({
  insertedRecords = [],
  updatedRecords = [],
  updatedFirst = false,
} = {}) {
  if (insertedRecords.length === 0 && updatedRecords.length === 0) return;
  try {
    if (updatedFirst && updatedRecords.length > 0) {
      await reconcileMatchesForUpdatedResults(updatedRecords);
    }
    if (insertedRecords.length > 0) {
      const outcome = await evaluateInsertedResults(insertedRecords);
      if (outcome.matchedCount > 0) {
        queueMatchNotification(outcome.matchedCount);
      }
    }
    if (!updatedFirst && updatedRecords.length > 0) {
      await reconcileMatchesForUpdatedResults(updatedRecords);
    }
  } catch (error) {
    console.warn('Collection match evaluation failed', error);
  }
}

/** Inserts or updates validated three-digit result records atomically. */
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

/** Reads one draw, including its effective corrected result. */
export async function getResultById(id) {
  const db = await getResultsDatabase();
  const row = await db.getFirstAsync(
    `${SELECT_RESULTS_SQL} WHERE r.id = ?`,
    [id]
  );
  return row ? parseStoredRecord(row) : null;
}

export class ManualResultConflictError extends Error {
  constructor(record) {
    super('A result already exists for this date and schedule.');
    this.name = 'ManualResultConflictError';
    this.code = 'DRAW_EXISTS';
    this.record = record;
  }
}

function manualResultIdentity(record) {
  return {
    id: record.id,
    numbers: formatCombination(record.result),
    drawDate: record.drawDate,
    gameCode: record.gameCode,
  };
}

async function findDrawForDateAndSlot(db, drawDate, slot, excludeId = null) {
  const session = getDrawSession({ slot, gameCode: slot, drawTime: slot });
  const rows = await db.getAllAsync(
    `${SELECT_RESULTS_SQL} WHERE r.drawDate = ? ORDER BY r.id DESC`,
    [drawDate]
  );
  const row = (rows ?? []).find((candidate) =>
    candidate.id !== excludeId
    && getDrawSession({
      slot: candidate.slot,
      gameCode: candidate.slot,
      drawTime: candidate.slot,
    }) === session
  );
  return row ? parseStoredRecord(row) : null;
}

function createManualResultId() {
  return `v2-manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Inserts a manual draw without changing the existing Results correction flow. */
export async function addManualResult(input = {}) {
  const validation = validateManualResultInput(input);
  if (!validation.valid) {
    const error = new Error(validation.error);
    error.code = 'INVALID_MANUAL_RESULT';
    throw error;
  }

  const db = await getResultsDatabase();
  const now = new Date().toISOString();
  const id = createManualResultId();
  const result = validation.digits;
  let record;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const duplicate = await findDrawForDateAndSlot(txn, input.drawDate, input.slot);
    if (duplicate) throw new ManualResultConflictError(duplicate);

    const valuesByColumn = {
      id,
      drawDate: input.drawDate,
      slot: input.slot,
      result,
      jackpot: null,
      totalWinners: null,
      winnersStatus: 'final',
      fetchedAt: null,
      updatedAt: now,
    };
    await txn.runAsync(
      INSERT_RESULT_SQL,
      RESULTS_V2_TABLE_COLUMNS.map((column) => valuesByColumn[column] ?? null)
    );
    await txn.runAsync(
      'INSERT INTO result_manual_entries (drawId) VALUES (?)',
      [id]
    );
    const row = await txn.getFirstAsync(`${SELECT_RESULTS_SQL} WHERE r.id = ?`, [id]);
    record = parseStoredRecord(row);
  });

  await runCollectionMatchEvaluation({
    insertedRecords: [manualResultIdentity(record)],
  });
  return record;
}

/** Edits only records created through manual entry; API corrections stay separate. */
export async function updateManualResult({ id, ...input } = {}) {
  const validation = validateManualResultInput(input);
  if (!validation.valid) {
    const error = new Error(validation.error);
    error.code = 'INVALID_MANUAL_RESULT';
    throw error;
  }

  const db = await getResultsDatabase();
  let record;
  let changed = false;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync(`${SELECT_RESULTS_SQL} WHERE r.id = ?`, [id]);
    const existing = row ? parseStoredRecord(row) : null;
    if (!existing?.isManuallyEntered) {
      throw new Error('Only manually entered results can be edited here.');
    }

    const duplicate = await findDrawForDateAndSlot(
      txn,
      input.drawDate,
      input.slot,
      id
    );
    if (duplicate) throw new ManualResultConflictError(duplicate);

    if (
      existing.drawDate === input.drawDate
      && existing.slot === input.slot
      && formatCombination(existing.result) === validation.digits
    ) {
      record = existing;
      return;
    }

    const updatedAt = new Date().toISOString();
    await txn.runAsync(
      `UPDATE results_v2 SET drawDate = ?, slot = ?, result = ?, updatedAt = ?
       WHERE id = ?`,
      [input.drawDate, input.slot, validation.digits, updatedAt, id]
    );
    const updatedRow = await txn.getFirstAsync(`${SELECT_RESULTS_SQL} WHERE r.id = ?`, [id]);
    record = parseStoredRecord(updatedRow);
    changed = true;
  });

  if (changed) {
    const outcome = manualResultIdentity(record);
    await runCollectionMatchEvaluation({
      insertedRecords: [outcome],
      updatedRecords: [outcome],
      updatedFirst: true,
    });
  }
  return record;
}

/** Deletes only manual result rows, leaving unrelated Results untouched. */
export async function deleteManualResult(id) {
  const db = await getResultsDatabase();
  let record;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync(`${SELECT_RESULTS_SQL} WHERE r.id = ?`, [id]);
    record = row ? parseStoredRecord(row) : null;
    if (!record?.isManuallyEntered) {
      throw new Error('Only manually entered results can be deleted here.');
    }
    await txn.runAsync('DELETE FROM results_v2 WHERE id = ?', [id]);
  });

  await runCollectionMatchEvaluation({
    updatedRecords: [{
      ...manualResultIdentity(record),
      numbers: '',
    }],
  });
  return record;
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
 * Applies a manual correction while keeping the latest API value in results_v2.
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
      `${SELECT_RESULTS_SQL} WHERE r.id = ?`,
      [id]
    );
    if (!row) throw new Error('Draw result not found');

    const record = parseStoredRecord(row);
    if (!record) throw new Error('Draw result not found');
    if (record.isManuallyEntered) {
      throw new Error('Manually entered results must be edited as manual results.');
    }

    const correctedResult = digitsText;
    const now = new Date().toISOString();
    await txn.runAsync(
      `INSERT INTO result_corrections (drawId, originalResult, correctedResult, correctedAt)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(drawId) DO UPDATE SET correctedResult = excluded.correctedResult,
         correctedAt = excluded.correctedAt`,
      [id, formatCombination(record.originalResult), correctedResult, now]
    );
    if (formatCombination(record.result) !== correctedResult) {
      await txn.runAsync('UPDATE results_v2 SET updatedAt = ? WHERE id = ?', [now, id]);
    }
    const updatedRow = await txn.getFirstAsync(
      `${SELECT_RESULTS_SQL} WHERE r.id = ?`,
      [id]
    );
    const updatedRecord = parseStoredRecord(updatedRow);
    outcome = {
      record: updatedRecord,
      matchOutcome: correctionMatchOutcome(updatedRecord, correctedResult),
    };
  });

  // Corrections are not new API results, so only existing matches are
  // reconciled. No Collection notification is queued.
  await runCollectionMatchEvaluation({ updatedRecords: [outcome.matchOutcome] });
  return outcome.record;
}

/** Removes a correction and reveals the latest raw API result. */
export async function restoreOriginalResult(id) {
  const db = await getResultsDatabase();
  let outcome;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const row = await txn.getFirstAsync(
      `${SELECT_RESULTS_SQL} WHERE r.id = ?`,
      [id]
    );
    if (!row) throw new Error('Draw result not found');

    const record = parseStoredRecord(row);
    if (!record) throw new Error('Draw result not found');
    if (record.isManuallyEntered) {
      throw new Error('Manually entered results do not have an API result to restore.');
    }
    const rawResult = formatCombination(record.originalResult);
    const now = new Date().toISOString();
    const deleted = await txn.runAsync(
      'DELETE FROM result_corrections WHERE drawId = ?',
      [id]
    );
    if (Number(deleted?.changes ?? (record.isManuallyCorrected ? 1 : 0)) > 0) {
      await txn.runAsync('UPDATE results_v2 SET updatedAt = ? WHERE id = ?', [now, id]);
    }
    const updatedRow = await txn.getFirstAsync(
      `${SELECT_RESULTS_SQL} WHERE r.id = ?`,
      [id]
    );
    const updatedRecord = parseStoredRecord(updatedRow);
    outcome = {
      record: updatedRecord,
      matchOutcome: correctionMatchOutcome(updatedRecord, rawResult),
    };
  });

  await runCollectionMatchEvaluation({ updatedRecords: [outcome.matchOutcome] });
  return outcome.record;
}

/** Persists normalized records and their sync metadata in one transaction. */
export async function persistSyncResult({
  records,
  metadata,
  onlyInsertMissing = false,
} = {}) {
  const db = await getResultsDatabase();
  const matchInput = { insertedRecords: [], updatedRecords: [] };
  let stats;
  try {
    await db.withExclusiveTransactionAsync(async (txn) => {
      stats = await upsertRecordsInTransaction(
        txn,
        records,
        emptyUpsertStats(),
        { ...matchInput, onlyInsertMissing }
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

function buildDayExpression(days, params, dateExpression = RESULTS_DATE_EXPRESSION) {
  const selectedDays = normalizeSelectedDays(days);
  if (selectedDays.length === 0) return null;

  const placeholders = selectedDays.map(() => '?').join(', ');
  for (const day of selectedDays) params.push(String(day).padStart(2, '0'));
  return `/* day-filter */ (substr(${dateExpression}, 9, 2) IN (${placeholders}))`;
}

function buildDigitMatchExpression(
  query,
  params,
  resultExpression = EFFECTIVE_RESULT_EXPRESSION
) {
  const terms = parseCombinationSearchTerms(query);
  if (terms.length === 0) return null;

  const termExpressions = terms.map((term) => {
    const digitClauses = [];
    for (const [digit, count] of term.counts) {
      digitClauses.push(
        `(length(${resultExpression}) - length(replace(${resultExpression}, ?, '')) >= ?)`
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
    conditions.push(`${RESULTS_DATE_EXPRESSION} = ?`);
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
        return `(${RESULTS_DATE_EXPRESSION} >= ? AND ${RESULTS_DATE_EXPRESSION} < ?)`;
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
    `${SELECT_RESULTS_SQL} ${whereSql}ORDER BY r.drawDate DESC, r.id DESC LIMIT ?`,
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
  const conditions = [
    'r.drawDate IS NOT NULL',
    "r.drawDate <> ''",
    ...filterConditions,
  ];
  if (before) {
    conditions.push(`/* before-date */ ${RESULTS_DATE_EXPRESSION} < ?`);
    filterParams.push(before);
  }
  const rows = await db.getAllAsync(
    `SELECT DISTINCT r.drawDate AS draw_date ${JOINED_RESULTS_SQL}
     WHERE ${conditions.join(' AND ')}
     ORDER BY r.drawDate DESC LIMIT ?`,
    [...filterParams, pageSize]
  );
  return (rows ?? [])
    .map((row) => row?.draw_date)
    .filter((item) => typeof item === 'string' && item.length > 0);
}

export async function getDrawMonths() {
  const db = await getResultsDatabase();
  const rows = await db.getAllAsync(
    `SELECT DISTINCT substr(r.drawDate, 1, 7) AS month ${JOINED_RESULTS_SQL}
     WHERE r.drawDate IS NOT NULL AND r.drawDate <> ''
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
    `SELECT r.id, ${EFFECTIVE_RESULT_EXPRESSION} AS effectiveResult,
       r.drawDate AS draw_date
     ${JOINED_RESULTS_SQL} ${whereSql}
     ORDER BY r.drawDate DESC, r.id DESC`,
    params
  );

  const ids = new Set();
  const dates = new Set();
  for (const row of rows ?? []) {
    if (!row?.id || !combinationMatchesSearchQuery(row.effectiveResult, query)) continue;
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
      `${SELECT_RESULTS_SQL} WHERE r.drawDate IN (${batch.map(() => '?').join(', ')})
       ORDER BY r.drawDate DESC, r.id DESC`,
      batch
    );
    for (const row of rows) {
      const record = parseStoredRecord(row);
      if (!record) continue;
      records.push(record);
      if (row.id && combinationMatchesSearchQuery(
        row.correctedResult ?? row.result,
        searchQuery
      )) {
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
const SQL_DIGIT_SUM = `CASE WHEN length(${EFFECTIVE_RESULT_EXPRESSION}) = 3
  AND ${EFFECTIVE_RESULT_EXPRESSION} NOT GLOB '*[^0-9]*'
  THEN CAST(substr(${EFFECTIVE_RESULT_EXPRESSION}, 1, 1) AS INTEGER)
    + CAST(substr(${EFFECTIVE_RESULT_EXPRESSION}, 2, 1) AS INTEGER)
    + CAST(substr(${EFFECTIVE_RESULT_EXPRESSION}, 3, 1) AS INTEGER) END`;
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
    conditions.push("r.drawDate <> ''");
    if (cursor) {
      conditions.push('r.drawDate < ?');
      params.push(cursor);
    }
    const digitParams = [];
    const digitMatch = buildDigitMatchExpression(
      searchQuery,
      digitParams,
      'COALESCE(matchedCorrection.correctedResult, matched.result)'
    );
    if (digitMatch) {
      conditions.push(`EXISTS (
        SELECT 1 FROM results_v2 AS matched
        LEFT JOIN result_corrections AS matchedCorrection
          ON matchedCorrection.drawId = matched.id
        WHERE matched.drawDate = r.drawDate AND ${digitMatch}
      )`);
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
      `SELECT r.drawDate AS draw_date
       ${JOINED_RESULTS_SQL}
       WHERE ${conditions.join(' AND ')}
       GROUP BY r.drawDate ${having}
       ORDER BY r.drawDate DESC LIMIT ?`,
      params
    );
    if (!candidateRows.length) return { records, matchingIds, dates, hasMore: false, cursor: null };

    const candidateDates = candidateRows.map((row) => row.draw_date);
    const rows = await db.getAllAsync(
      `${SELECT_RESULTS_SQL} WHERE r.drawDate IN (${candidateDates.map(() => '?').join(', ')})
       ORDER BY r.drawDate DESC, r.id DESC`,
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
    `SELECT COUNT(*) AS count ${JOINED_RESULTS_SQL}${whereSql}`,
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
  skipLegacyImport = false,
} = {}) {
  if (!skipLegacyImport) await importLegacyCacheIfEmpty();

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
