/**
 * Collection persistence on the shared Results SQLite database.
 *
 * SQLite is the source of truth after the first successful load. Legacy
 * AsyncStorage basket data is imported once, in a transaction, and kept on
 * disk until the import is verified.
 */

import { getResultsDatabase } from '../../results/database/results-database';
import { loadBasket } from '../../../services/basket-storage';
import { getPathReference } from '../../../utils/cell-reference';
import {
  canonicalCombinationKey,
  combinationsMatch,
  isAtLeastAsNew,
  pickLatestMatch,
} from '../../../utils/collection-match';
import { previewCollectionReplacement } from '../../../utils/collection-find-replace';
import {
  COLLECTION_METADATA_KEYS,
  COLLECTION_TABLE_NAME,
} from './collection-schema';
import { deleteTaggableAssignmentsForEntity } from '@/features/tags';
import {
  logCollectionCreated,
  logCollectionCreatedMany,
  logCollectionDeleted,
  logCollectionDeletedMany,
  logCollectionFavorite,
  logCollectionRestored,
  logCollectionRestoredMany,
  logCollectionUpdated,
  logCollectionUpdatedMany,
  COLLECTION_SUBJECT_TYPE,
} from '../../../services/activity-log/collection-activity-log';
import { activityLog } from '../../../services/activity-log/activity-log-service';
import { coordinatesFor } from '../../../services/activity-log/activity-log-utils';

const SELECT_COLUMNS = `id, combination, coordinates, added_at, is_favorite, source_json,
  matched_result_id, matched_draw_date, matched_game_code, matched_at,
  COALESCE(${COLLECTION_TABLE_NAME}.matched_result_numbers,
    (SELECT COALESCE(matchedCorrection.correctedResult, matchedResult.result)
     FROM results_v2 AS matchedResult
     LEFT JOIN result_corrections AS matchedCorrection
       ON matchedCorrection.drawId = matchedResult.id
    WHERE matchedResult.id = ${COLLECTION_TABLE_NAME}.matched_result_id
  )) AS matched_result_numbers,
  match_is_read,
  (SELECT matchedResult.slot
     FROM results_v2 AS matchedResult
    WHERE matchedResult.id = ${COLLECTION_TABLE_NAME}.matched_result_id
  ) AS matched_result_time,
  deleted_at`;
const SQLITE_BUSY_RETRY_DELAYS_MS = [100, 200, 400, 800, 1600];
const SOURCE_KEYS = Object.freeze([
  'drawDate',
  'drawTime',
  'slot',
  'gameCode',
  'gameName',
]);
let legacyMigrationPromise = null;
const collectionEntryListeners = new Set();

function isSQLiteBusyError(error) {
  const code = error?.code;
  return code === 5
    || code === 'SQLITE_BUSY'
    || /(?:Error code 5\b|SQLITE_BUSY\b|database is locked)/i.test(error?.message ?? '');
}

async function withSQLiteBusyRetry(operation) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      if (!isSQLiteBusyError(error) || attempt >= SQLITE_BUSY_RETRY_DELAYS_MS.length) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, SQLITE_BUSY_RETRY_DELAYS_MS[attempt]));
    }
  }
}

export function subscribeToCollectionEntryUpdates(listener) {
  if (typeof listener !== 'function') return () => {};
  collectionEntryListeners.add(listener);
  return () => collectionEntryListeners.delete(listener);
}

function publishCollectionEntryUpdates(entries) {
  if (entries.length === 0) return;
  for (const listener of collectionEntryListeners) {
    try {
      listener(entries);
    } catch (error) {
      console.error('Failed to notify Collection entry subscribers:', error);
    }
  }
}

export function resetCollectionMigrationForTests() {
  legacyMigrationPromise = null;
}

function hasValidTimestamp(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return false;
  if (value === '') return false;
  return !Number.isNaN(new Date(value).getTime());
}

function normalizePath(path) {
  if (!Array.isArray(path)) return null;
  if (path.length === 0) return [];
  const cells = [];
  for (const cell of path) {
    if (!cell || !Number.isInteger(cell.row) || !Number.isInteger(cell.column)) return null;
    cells.push({ row: cell.row, column: cell.column });
  }
  return cells;
}

/** Tokens match `filterBasketEntries` so repository search preserves UI behavior. */
export function tokenizeCollectionQuery(query) {
  const text = typeof query === 'string' ? query.toLowerCase() : '';
  return text.match(/[a-z0-9]+/g) ?? [];
}

function buildSearchText(digits, path) {
  const coordinates = getPathReference(path).replace(/[^a-z0-9]/gi, '').toLowerCase();
  return `${digits.toLowerCase()}${coordinates}`;
}

function normalizeCollectionSource(source) {
  if (!source || typeof source !== 'object' || source.type !== 'results') return null;
  const normalized = { type: 'results' };
  for (const key of SOURCE_KEYS) {
    const value = source[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      normalized[key] = value.trim();
    }
  }
  return normalized;
}

function serializeCollectionSource(source) {
  const normalized = normalizeCollectionSource(source);
  return normalized ? JSON.stringify(normalized) : null;
}

function parseCollectionSource(value) {
  if (typeof value !== 'string' || value.length === 0) return null;
  try {
    return normalizeCollectionSource(JSON.parse(value));
  } catch (_error) {
    return null;
  }
}

function normalizeCollectionMatch(match) {
  if (!match || typeof match !== 'object' || typeof match.resultId !== 'string' || !match.resultId) {
    return null;
  }

  return {
    resultId: match.resultId,
    drawDate: typeof match.drawDate === 'string' ? match.drawDate : '',
    gameCode: typeof match.gameCode === 'string' ? match.gameCode : null,
    at: typeof match.at === 'string' ? match.at : null,
    ...(typeof match.numbers === 'string' && /^\d{3}$/.test(match.numbers)
      ? { numbers: match.numbers }
      : {}),
  };
}

/**
 * Builds a complete collection row from a domain entry.
 * Used when migrating v1 backups, whose entries predate raw table dumps.
 * @param {Object} entry
 * @param {string} [now] Timestamp fallback for rows without `addedAt`
 * @returns {Object|null} Row in `COLLECTION_TABLE_COLUMNS` order
 */
export function buildCollectionRow(entry, now = new Date().toISOString()) {
  const normalized = normalizeCollectionEntry(entry);
  if (!normalized) return null;

  const timestamp = normalized.addedAt ?? now;
  return {
    id: normalized.id,
    combination: normalized.digits,
    coordinates: JSON.stringify(normalized.path),
    search_text: buildSearchText(normalized.digits, normalized.path),
    added_at: timestamp,
    is_favorite: normalized.isFavorite ? 1 : 0,
    created_at: timestamp,
    updated_at: timestamp,
    source_json: serializeCollectionSource(normalized.source),
    matched_result_id: normalized.match?.resultId ?? null,
    matched_draw_date: normalized.match?.drawDate ?? null,
    matched_game_code: normalized.match?.gameCode ?? null,
    matched_at: normalized.match?.at ?? null,
    matched_result_numbers: normalized.match?.numbers ?? null,
    match_is_read: normalized.matchIsRead ? 1 : 0,
  };
}

function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Stable local ID. Combination digits alone are never used as identity. */
export function createCollectionId(entry) {
  const path = normalizePath(entry?.path) ?? [];
  const addedAt = hasValidTimestamp(entry?.addedAt) ? String(entry.addedAt) : '';
  return `basket-${stableHash(`${entry?.digits ?? ''}|${JSON.stringify(path)}|${addedAt}`)}`;
}

export function normalizeCollectionEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.digits !== 'string' || entry.digits.length === 0) return null;
  const path = normalizePath(entry.path);
  if (!path) return null;

  const addedAt = hasValidTimestamp(entry.addedAt) ? String(entry.addedAt) : null;
  const id =
    typeof entry.id === 'string' && entry.id.length > 0
      ? entry.id
      : createCollectionId({ digits: entry.digits, path, addedAt });

  const source = normalizeCollectionSource(entry.source);
  const match = normalizeCollectionMatch(entry.match);
  return {
    id,
    digits: entry.digits,
    path,
    addedAt,
    isFavorite: entry.isFavorite === true || entry.isFavorite === 1,
    matchIsRead: entry.matchIsRead !== false,
    ...(source ? { source } : {}),
    ...(match ? { match } : {}),
  };
}

function rowToEntry(row) {
  let path = [];
  try {
    path = JSON.parse(row.coordinates);
  } catch (_error) {
    path = [];
  }
  if (!normalizePath(path)) path = [];
  const source = parseCollectionSource(row.source_json);
  const match = row.matched_result_id
    ? {
        resultId: row.matched_result_id,
        drawDate: typeof row.matched_draw_date === 'string' ? row.matched_draw_date : '',
        gameCode: typeof row.matched_game_code === 'string' ? row.matched_game_code : null,
        at: typeof row.matched_at === 'string' ? row.matched_at : null,
        ...(typeof row.matched_result_numbers === 'string'
          ? { numbers: row.matched_result_numbers }
          : {}),
        ...(typeof row.matched_result_time === 'string'
          ? { drawTime: row.matched_result_time }
          : {}),
      }
    : undefined;

  const deletedAt =
    typeof row.deleted_at === 'string' && row.deleted_at.length > 0
      ? row.deleted_at
      : undefined;
  const matchIsRead = row.match_is_read == null || Number(row.match_is_read) !== 0;

  return {
    id: row.id,
    digits: row.combination,
    path,
    addedAt: typeof row.added_at === 'string' && row.added_at.length > 0
      ? row.added_at
      : undefined,
    isFavorite: Number(row.is_favorite) === 1,
    matchIsRead,
    isMatchUnread: Boolean(match && !matchIsRead),
    ...(source ? { source } : {}),
    ...(match ? { match } : {}),
    ...(deletedAt ? { deletedAt } : {}),
  };
}

async function getCollectionEntryById(db, id) {
  if (typeof id !== 'string' || id.length === 0) return null;
  const row = await db.getFirstAsync(
    `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE id = ?`,
    [id]
  );
  return row ? rowToEntry(row) : null;
}

async function getMetadata(db, key) {
  const row = await db.getFirstAsync(
    `SELECT value FROM collection_metadata WHERE key = ?`,
    [key]
  );
  return typeof row?.value === 'string' ? row.value : null;
}

async function setMetadata(db, key, value) {
  await db.runAsync(
    `INSERT INTO collection_metadata (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value, new Date().toISOString()]
  );
}

/**
 * Insert one row and report whether it was actually new.
 * `onlyNew` returns null on a combination conflict (existing behavior of
 * `insertEntry`); `inserted` lets callers log activities only for real writes.
 */
async function insertEntryTracked(db, entry, now = new Date().toISOString(), onlyNew = false) {
  const result = await db.runAsync(
    `INSERT INTO ${COLLECTION_TABLE_NAME}
      (id, combination, coordinates, search_text, added_at, is_favorite, created_at, updated_at, source_json,
       matched_result_id, matched_draw_date, matched_game_code, matched_at, matched_result_numbers, match_is_read)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(combination) DO NOTHING`,
    [
      entry.id,
      entry.digits,
      JSON.stringify(entry.path),
      buildSearchText(entry.digits, entry.path),
      entry.addedAt,
      entry.isFavorite ? 1 : 0,
      now,
      now,
      serializeCollectionSource(entry.source),
      entry.match?.resultId ?? null,
      entry.match?.drawDate ?? null,
      entry.match?.gameCode ?? null,
      entry.match?.at ?? null,
      entry.match?.numbers ?? null,
      entry.matchIsRead ? 1 : 0,
    ]
  );

  const inserted = Number(result?.changes ?? 0) > 0;
  if (onlyNew && !inserted) return null;
  const row = await db.getFirstAsync(
    `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE combination = ?`,
    [entry.digits]
  );
  return { entry: rowToEntry(row), inserted };
}

async function insertEntry(db, entry, now = new Date().toISOString(), onlyNew = false) {
  const tracked = await insertEntryTracked(db, entry, now, onlyNew);
  return tracked ? tracked.entry : null;
}

async function markLegacyImported(db) {
  await setMetadata(db, COLLECTION_METADATA_KEYS.LEGACY_IMPORTED, '1');
}

async function runLegacyBasketMigration(db) {
  if (await getMetadata(db, COLLECTION_METADATA_KEYS.LEGACY_IMPORTED)) return;

  const countRow = await db.getFirstAsync(
    `SELECT COUNT(*) AS count FROM ${COLLECTION_TABLE_NAME}`
  );
  const existingCount = Number(countRow?.count ?? 0);
  if (Number.isFinite(existingCount) && existingCount > 0) {
    await markLegacyImported(db);
    return;
  }

  const legacy = await loadBasket();
  const prepared = [];
  const seen = new Set();
  for (const raw of legacy) {
    const entry = normalizeCollectionEntry(raw);
    if (!entry || seen.has(entry.digits)) continue;
    seen.add(entry.digits);
    prepared.push(entry);
  }

  if (prepared.length === 0) {
    await markLegacyImported(db);
    return;
  }

  await db.withExclusiveTransactionAsync(async (txn) => {
    for (const entry of prepared) {
      await insertEntry(txn, entry);
    }

    const verifyRow = await txn.getFirstAsync(
      `SELECT COUNT(*) AS count FROM ${COLLECTION_TABLE_NAME}`
    );
    if (Number(verifyRow?.count ?? 0) !== prepared.length) {
      throw new Error('Collection migration verification failed');
    }
    await markLegacyImported(txn);
  });
}

/** One migration at a time on the shared connection, even under concurrent loads. */
async function migrateLegacyBasketIfNeeded(db) {
  if (!legacyMigrationPromise) {
    legacyMigrationPromise = runLegacyBasketMigration(db).catch((error) => {
      legacyMigrationPromise = null;
      throw error;
    });
  }
  return legacyMigrationPromise;
}

async function readyDatabase() {
  const db = await getResultsDatabase();
  await migrateLegacyBasketIfNeeded(db);
  return db;
}

function appendTokenClause(sql, params, token) {
  if (/^\d+$/.test(token)) {
    return {
      sql: `${sql} AND combination LIKE ?`,
      params: [...params, `%${token}%`],
    };
  }
  return {
    sql: `${sql} AND search_text LIKE ?`,
    params: [...params, `%${token}%`],
  };
}

async function queryEntries(db, {
  favoritesOnly = false,
  trashedOnly = false,
  includeTrashed = false,
  query = '',
} = {}) {
  let sql = `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE 1 = 1`;
  let params = [];

  if (trashedOnly) {
    sql = `${sql} AND deleted_at IS NOT NULL`;
  } else if (!includeTrashed) {
    sql = `${sql} AND deleted_at IS NULL`;
  }

  if (favoritesOnly) {
    sql = `${sql} AND is_favorite = 1`;
  }

  for (const token of tokenizeCollectionQuery(query)) {
    const next = appendTokenClause(sql, params, token);
    sql = next.sql;
    params = next.params;
  }

  sql = `${sql} ORDER BY added_at DESC, id DESC`;
  const rows = await db.getAllAsync(sql, params);
  return rows.map(rowToEntry);
}

async function getCounts(db) {
  const row = await db.getFirstAsync(
    `SELECT
       COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS total,
       COALESCE(SUM(CASE WHEN deleted_at IS NULL AND is_favorite = 1 THEN 1 ELSE 0 END), 0) AS favorites,
       COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS trashed
     FROM ${COLLECTION_TABLE_NAME}`
  );
  return {
    totalCount: Number(row?.total ?? 0),
    favoriteCount: Number(row?.favorites ?? 0),
    trashCount: Number(row?.trashed ?? 0),
  };
}

/** Load entries matching the requested view and return current global counts. */
export async function getCollectionSnapshot(options = {}) {
  return withSQLiteBusyRetry(async () => {
    const db = await readyDatabase();
    const entries = await queryEntries(db, options);
    const counts = await getCounts(db);
    return { entries, ...counts };
  });
}

/** Load every saved entry, independent of the active UI filter or search. */
export async function getAllCollectionEntries() {
  const db = await readyDatabase();
  return queryEntries(db);
}

/** Find an entry by combination. Used for duplicate checks outside the active filter. */
export async function getCollectionEntryByDigits(digits) {
  if (typeof digits !== 'string' || digits.length === 0) return null;
  const db = await readyDatabase();
  const row = await db.getFirstAsync(
    `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE combination = ?`,
    [digits]
  );
  return row ? rowToEntry(row) : null;
}

/** Find exact combinations in one query, including rows in Trash. */
export async function getCollectionEntriesByDigits(combinations) {
  if (!Array.isArray(combinations) || combinations.some((digits) =>
    typeof digits !== 'string' || !/^\d{3}$/.test(digits)
  )) {
    throw new Error('Lookup contains an invalid combination.');
  }
  const unique = [...new Set(combinations)];
  if (unique.length === 0) return [];

  const db = await readyDatabase();
  const rows = await db.getAllAsync(
    `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME}
      WHERE combination IN (${unique.map(() => '?').join(', ')})`,
    unique
  );
  return rows.map(rowToEntry);
}

/**
 * Save one entry. Duplicate combinations keep their original row and timestamp.
 * A real insert commits its `created` activity in the same transaction.
 * @param {Object} entry
 * @param {{activitySource?: string, activityEvent?: string}} [options]
 */
export async function saveCollectionEntry(entry, options = {}) {
  const normalized = normalizeCollectionEntry({
    ...entry,
    match: undefined,
    addedAt: hasValidTimestamp(entry?.addedAt)
      ? entry.addedAt
      : new Date().toISOString(),
  });
  if (!normalized) return null;

  const db = await readyDatabase();
  const now = new Date().toISOString();
  let insertedEntry = null;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const tracked = await insertEntryTracked(txn, normalized, now, true);
    if (!tracked) return;
    insertedEntry = tracked.entry;
    if (tracked.inserted) {
      await logCollectionCreated(insertedEntry, {
        source: options.activitySource,
        event: options.activityEvent ?? 'created',
        database: txn,
      });
    }
  });

  if (insertedEntry) return insertedEntry;
  const row = await db.getFirstAsync(
    `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE combination = ?`,
    [normalized.digits]
  );
  return row ? rowToEntry(row) : null;
}

/**
 * Save many entries atomically.
 * @param {Array<Object>} entries
 * @param {{activitySource?: string, activityEvent?: string}} [options]
 */
export async function saveCollectionEntries(entries, options = {}) {
  const normalized = [];
  const seen = new Set();
  for (const raw of entries ?? []) {
    const entry = normalizeCollectionEntry({
      ...raw,
      match: undefined,
      addedAt: hasValidTimestamp(raw?.addedAt)
        ? raw.addedAt
        : new Date().toISOString(),
    });
    if (!entry || seen.has(entry.digits)) continue;
    seen.add(entry.digits);
    normalized.push(entry);
  }
  if (normalized.length === 0) return [];

  const db = await readyDatabase();
  let saved = [];
  await db.withExclusiveTransactionAsync(async (txn) => {
    const created = [];
    for (const entry of normalized) {
      const tracked = await insertEntryTracked(txn, entry);
      if (tracked) {
        saved.push(tracked.entry);
        if (tracked.inserted) created.push(tracked.entry);
      } else {
        const row = await txn.getFirstAsync(
          `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME} WHERE combination = ?`,
          [entry.digits]
        );
        if (row) saved.push(rowToEntry(row));
      }
    }
    await logCollectionCreatedMany(created, {
      source: options.activitySource,
      event: options.activityEvent ?? 'created',
      database: txn,
    });
  });
  return saved;
}

/**
 * Import three-digit strings without returning or changing existing rows.
 * Only newly inserted rows are logged, inside the same transaction.
 * @param {Array<string>} combinations
 * @param {{source?: Object, activitySource?: string, activityEvent?: string}} [options]
 *   `source` is the item's stored result metadata; `activitySource`/`activityEvent`
 *   describe the activity record (`import`/`imported` by default).
 */
export async function importCollectionCombinations(
  combinations,
  { source, activitySource, activityEvent } = {}
) {
  if (!Array.isArray(combinations) || combinations.some((digits) =>
    typeof digits !== 'string' || !/^\d{3}$/.test(digits)
  )) {
    throw new Error('Import contains an invalid combination.');
  }
  const unique = [...new Set(combinations)];
  if (unique.length === 0) return [];

  const db = await readyDatabase();
  const addedAt = new Date().toISOString();
  const saved = [];
  await db.withExclusiveTransactionAsync(async (txn) => {
    const inserted = [];
    for (const digits of unique) {
      const entry = normalizeCollectionEntry({ digits, path: [], addedAt, source });
      const tracked = await insertEntryTracked(txn, entry, addedAt, true);
      if (tracked) {
        saved.push(tracked.entry);
        if (tracked.inserted) inserted.push(tracked.entry);
      }
    }
    await logCollectionCreatedMany(inserted, {
      source: activitySource ?? 'import',
      event: activityEvent ?? 'imported',
      database: txn,
    });
  });
  return saved;
}

/**
 * Edit one saved entry in place. A stored result match is cleared if the new
 * digits no longer match that result.
 */
export async function updateCollectionEntry(id, candidate) {
  if (typeof id !== 'string' || id.length === 0) return { status: 'invalid' };
  if (
    !candidate ||
    typeof candidate.digits !== 'string' ||
    !/^\d{3}$/.test(candidate.digits)
  ) {
    return { status: 'invalid' };
  }
  const path = normalizePath(candidate.path);
  if (!path) return { status: 'invalid' };

  const db = await readyDatabase();
  const existingEntry = await getCollectionEntryById(db, id);
  const clearMatch =
    existingEntry?.match?.numbers &&
    !combinationsMatch(candidate.digits, existingEntry.match.numbers);
  const clearMatchColumns = clearMatch
    ? ', matched_result_id = NULL, matched_draw_date = NULL, matched_game_code = NULL, matched_at = NULL, matched_result_numbers = NULL, match_is_read = 1'
    : '';
  // Spatie-style diff: only fields that really changed are logged.
  const oldValues = {};
  const newValues = {};
  if (existingEntry && existingEntry.digits !== candidate.digits) {
    oldValues.combination = existingEntry.digits;
    newValues.combination = candidate.digits;
  }
  if (existingEntry && JSON.stringify(existingEntry.path) !== JSON.stringify(path)) {
    oldValues.coordinates = coordinatesFor(existingEntry.path);
    newValues.coordinates = coordinatesFor(path);
  }

  let changes = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const result = await txn.runAsync(
      `UPDATE ${COLLECTION_TABLE_NAME}
       SET combination = ?, coordinates = ?, search_text = ?, updated_at = ?${clearMatchColumns}
       WHERE id = ?
         AND deleted_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM ${COLLECTION_TABLE_NAME}
           WHERE combination = ? AND id <> ?
         )`,
      [
        candidate.digits,
        JSON.stringify(path),
        buildSearchText(candidate.digits, path),
        new Date().toISOString(),
        id,
        candidate.digits,
        id,
      ]
    );
    changes = Number(result?.changes ?? 0);
    if (changes > 0 && Object.keys(newValues).length > 0) {
      await logCollectionUpdated({
        entryId: id,
        old: oldValues,
        attributes: newValues,
        database: txn,
      });
    }
  });

  if (changes > 0) {
    return { status: 'updated', entry: await getCollectionEntryById(db, id) };
  }

  const duplicate = await getCollectionEntryByDigits(candidate.digits);
  if (duplicate && duplicate.id !== id) {
    return { status: 'duplicate', entry: duplicate };
  }

  const current = await getCollectionEntryById(db, id);
  if (!current || current.deletedAt) return { status: 'missing' };
  return { status: 'updated', entry: current };
}

/** Update only the favorite flag for one stable entry ID. Logs only real changes. */
export async function setCollectionFavorite(id, isFavorite) {
  if (typeof id !== 'string' || id.length === 0) return 0;
  const db = await readyDatabase();
  const current = await getCollectionEntryById(db, id);
  if (!current || current.deletedAt) return 0;

  let changes = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const result = await txn.runAsync(
      `UPDATE ${COLLECTION_TABLE_NAME}
       SET is_favorite = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [isFavorite ? 1 : 0, new Date().toISOString(), id]
    );
    changes = Number(result?.changes ?? 0);
    if (changes > 0 && current.isFavorite !== Boolean(isFavorite)) {
      await logCollectionFavorite({ ...current, isFavorite }, Boolean(isFavorite), {
        database: txn,
      });
    }
  });
  return changes;
}

/**
 * Move one active entry to Trash. Trashed rows keep every other field.
 * History is preserved; a `deleted` activity is added in the same transaction.
 */
export async function removeCollectionEntry(id, deletedAt = new Date().toISOString()) {
  if (typeof id !== 'string' || id.length === 0) return 0;
  const db = await readyDatabase();
  let removed = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const result = await txn.runAsync(
      `UPDATE ${COLLECTION_TABLE_NAME}
       SET deleted_at = ?, updated_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [deletedAt, deletedAt, id]
    );
    removed = Number(result?.changes ?? 0);
    if (removed > 0) {
      const entry = await getCollectionEntryById(txn, id);
      if (entry) await logCollectionDeleted(entry, { database: txn });
    }
  });
  return removed;
}

/** Move several active entries to Trash in one transaction, logging each change. */
export async function removeCollectionEntries(ids, deletedAt = new Date().toISOString()) {
  const cleanIds = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : [];
  if (cleanIds.length === 0) return 0;

  const db = await readyDatabase();
  let removed = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const trashedEntries = [];
    for (const id of cleanIds) {
      const result = await txn.runAsync(
        `UPDATE ${COLLECTION_TABLE_NAME}
         SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`,
        [deletedAt, deletedAt, id]
      );
      const changes = Number(result?.changes ?? 0);
      removed += changes;
      if (changes > 0) {
        const entry = await getCollectionEntryById(txn, id);
        if (entry) trashedEntries.push(entry);
      }
    }
    await logCollectionDeletedMany(trashedEntries, { database: txn });
  });
  return removed;
}

/** Update the saved date of selected active entries in one transaction. */
export async function moveCollectionEntriesToToday(ids, timestamp = new Date().toISOString()) {
  const cleanIds = [...new Set(
    Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : []
  )];
  if (cleanIds.length === 0) return [];

  const db = await readyDatabase();
  const updatedIds = [];
  await withSQLiteBusyRetry(async () => {
    updatedIds.length = 0;
    await db.withExclusiveTransactionAsync(async (txn) => {
      const dateChanges = [];
      for (const id of cleanIds) {
        const before = await txn.getFirstAsync(
          `SELECT added_at FROM ${COLLECTION_TABLE_NAME} WHERE id = ? AND deleted_at IS NULL`,
          [id]
        );
        const result = await txn.runAsync(
          `UPDATE ${COLLECTION_TABLE_NAME}
           SET added_at = ?, updated_at = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [timestamp, timestamp, id]
        );
        if (Number(result?.changes ?? 0) > 0) {
          updatedIds.push(id);
          const previous = typeof before?.added_at === 'string' ? before.added_at : null;
          if (previous !== timestamp) {
            dateChanges.push({
              entryId: id,
              old: { addedAt: previous },
              attributes: { addedAt: timestamp },
            });
          }
        }
      }
      await logCollectionUpdatedMany(dateChanges, { database: txn });
    });
  });
  return updatedIds;
}

/** Replace digits in selected active rows, rechecking conflicts inside the transaction. */
export async function replaceCollectionDigits(selected, findDigit, replaceDigit) {
  if (!Array.isArray(selected) || selected.some((entry) =>
    typeof entry?.id !== 'string' || !entry.id || !/^\d{3}$/.test(entry.digits)
  )) {
    throw new Error('Selection contains an invalid combination.');
  }
  if (!/^\d$/.test(findDigit) || !/^\d$/.test(replaceDigit)) {
    throw new Error('Find and replacement must be single digits.');
  }
  const expected = new Map(selected.map((entry) => [entry.id, entry.digits]));
  if (expected.size === 0) return { entries: [], conflictCount: 0, unavailableCount: 0 };

  const db = await readyDatabase();
  let result;
  await withSQLiteBusyRetry(async () => {
    await db.withExclusiveTransactionAsync(async (txn) => {
      const allEntries = await queryEntries(txn, { includeTrashed: true });
      const current = allEntries.filter((entry) =>
        !entry.deletedAt && expected.get(entry.id) === entry.digits
      );
      const preview = previewCollectionReplacement(current, allEntries, findDigit, replaceDigit);
      const entries = [];
      const digitChanges = [];
      const now = new Date().toISOString();
      for (const { entry, replacement } of preview.changes) {
        const update = await txn.runAsync(
          `UPDATE ${COLLECTION_TABLE_NAME}
           SET combination = ?, search_text = ?, updated_at = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [replacement, buildSearchText(replacement, entry.path), now, entry.id]
        );
        if (Number(update?.changes ?? 0) !== 1) {
          throw new Error('A selected combination could not be updated.');
        }
        entries.push({ ...entry, digits: replacement });
        digitChanges.push({
          entryId: entry.id,
          old: { combination: entry.digits },
          attributes: { combination: replacement },
        });
      }
      await logCollectionUpdatedMany(digitChanges, { database: txn });
      result = {
        entries,
        conflictCount: preview.conflictCount,
        unavailableCount: expected.size - current.length,
      };
    });
  });
  return result;
}

/** Restore one trashed entry to active. Identity and metadata stay untouched. */
export async function restoreCollectionEntry(id) {
  if (typeof id !== 'string' || id.length === 0) return 0;
  const db = await readyDatabase();
  let restored = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const result = await txn.runAsync(
      `UPDATE ${COLLECTION_TABLE_NAME}
       SET deleted_at = NULL, updated_at = ?
       WHERE id = ? AND deleted_at IS NOT NULL`,
      [new Date().toISOString(), id]
    );
    restored = Number(result?.changes ?? 0);
    if (restored > 0) {
      const entry = await getCollectionEntryById(txn, id);
      if (entry) await logCollectionRestored(entry, { database: txn });
    }
  });
  return restored;
}

/** Restore several trashed entries in one transaction, logging each change. */
export async function restoreCollectionEntries(ids) {
  const cleanIds = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : [];
  if (cleanIds.length === 0) return 0;

  const db = await readyDatabase();
  let restored = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const now = new Date().toISOString();
    const restoredEntries = [];
    for (const id of cleanIds) {
      const result = await txn.runAsync(
        `UPDATE ${COLLECTION_TABLE_NAME}
         SET deleted_at = NULL, updated_at = ?
         WHERE id = ? AND deleted_at IS NOT NULL`,
        [now, id]
      );
      const changes = Number(result?.changes ?? 0);
      restored += changes;
      if (changes > 0) {
        const entry = await getCollectionEntryById(txn, id);
        if (entry) restoredEntries.push(entry);
      }
    }
    await logCollectionRestoredMany(restoredEntries, { database: txn });
  });
  return restored;
}

/**
 * Permanently delete one entry, but only while it is in Trash.
 * Activities, tag assignments and the row are removed in one transaction:
 * any failure rolls the whole force delete back.
 */
export async function deleteCollectionEntryPermanently(id) {
  if (typeof id !== 'string' || id.length === 0) return 0;
  const db = await readyDatabase();
  let deleted = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const trashed = await txn.getFirstAsync(
      `SELECT id FROM ${COLLECTION_TABLE_NAME} WHERE id = ? AND deleted_at IS NOT NULL`,
      [id]
    );
    if (!trashed) return;

    await activityLog.deleteForSubject(
      { subjectType: COLLECTION_SUBJECT_TYPE, subjectId: id },
      { database: txn }
    );
    await deleteTaggableAssignmentsForEntity(txn, 'collection_item', id);
    const result = await txn.runAsync(
      `DELETE FROM ${COLLECTION_TABLE_NAME} WHERE id = ? AND deleted_at IS NOT NULL`,
      [id]
    );
    deleted = Number(result?.changes ?? 0);
    if (deleted === 0) {
      throw new Error('The pick could not be permanently deleted.');
    }
  });
  return deleted;
}

/**
 * Permanently delete several trashed entries in one transaction.
 * Activity history is removed only for rows that are actually in Trash;
 * everything rolls back together on failure.
 */
export async function deleteCollectionEntriesPermanently(ids) {
  const cleanIds = [...new Set(
    Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : []
  )];
  if (cleanIds.length === 0) return 0;

  const db = await readyDatabase();
  let deleted = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const trashedIds = [];
    for (const id of cleanIds) {
      const row = await txn.getFirstAsync(
        `SELECT id FROM ${COLLECTION_TABLE_NAME} WHERE id = ? AND deleted_at IS NOT NULL`,
        [id]
      );
      if (row) trashedIds.push(id);
    }
    if (trashedIds.length === 0) return;

    await activityLog.deleteForSubjects(
      { subjectType: COLLECTION_SUBJECT_TYPE, subjectIds: trashedIds },
      { database: txn }
    );
    for (const id of trashedIds) {
      await deleteTaggableAssignmentsForEntity(txn, 'collection_item', id);
      const result = await txn.runAsync(
        `DELETE FROM ${COLLECTION_TABLE_NAME} WHERE id = ? AND deleted_at IS NOT NULL`,
        [id]
      );
      deleted += Number(result?.changes ?? 0);
    }
    if (deleted !== trashedIds.length) {
      throw new Error('Some picks could not be permanently deleted.');
    }
  });
  return deleted;
}

/** Permanently remove every Trash entry. Active rows are never touched. */
export async function emptyCollectionTrash() {
  const db = await readyDatabase();
  let deleted = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const rows = await txn.getAllAsync(
      `SELECT id FROM ${COLLECTION_TABLE_NAME} WHERE deleted_at IS NOT NULL`
    );
    const trashedIds = rows.map((row) => row.id);
    if (trashedIds.length === 0) return;

    await activityLog.deleteForSubjects(
      { subjectType: COLLECTION_SUBJECT_TYPE, subjectIds: trashedIds },
      { database: txn }
    );
    for (const id of trashedIds) {
      await deleteTaggableAssignmentsForEntity(txn, 'collection_item', id);
    }
    const result = await txn.runAsync(
      `DELETE FROM ${COLLECTION_TABLE_NAME} WHERE deleted_at IS NOT NULL`
    );
    deleted = Number(result?.changes ?? 0);
    if (deleted !== trashedIds.length) {
      throw new Error('Trash could not be emptied.');
    }
  });
  return deleted;
}

/**
 * Move every active pick to Trash. The migration flag stays set so legacy data
 * never returns, and Trash keeps the rows until it is emptied explicitly.
 */
export async function clearCollection(deletedAt = new Date().toISOString()) {
  const db = await readyDatabase();
  let removed = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const activeRows = await txn.getAllAsync(
      `SELECT id FROM ${COLLECTION_TABLE_NAME} WHERE deleted_at IS NULL`
    );
    const result = await txn.runAsync(
      `UPDATE ${COLLECTION_TABLE_NAME}
         SET deleted_at = ?, updated_at = ?
         WHERE deleted_at IS NULL`,
      [deletedAt, deletedAt]
    );
    removed = Number(result?.changes ?? 0);
    if (activeRows.length > 0) {
      const entries = [];
      for (const row of activeRows) {
        const entry = await getCollectionEntryById(txn, row.id);
        if (entry) entries.push(entry);
      }
      await logCollectionDeletedMany(entries, { database: txn });
    }
    await markLegacyImported(txn);
  });
  return removed;
}

/** Replace all Collection rows in one transaction. Used by backup restore. */
export async function replaceCollectionEntries(entries) {
  const normalized = [];
  const seen = new Set();
  for (const raw of entries ?? []) {
    const entry = normalizeCollectionEntry(raw);
    if (!entry || seen.has(entry.digits)) continue;
    seen.add(entry.digits);
    normalized.push(entry);
  }

  const db = await readyDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    // Every Collection row is replaced, so its history would be orphaned.
    await activityLog.deleteForSubjectType(COLLECTION_SUBJECT_TYPE, { database: txn });
    await txn.runAsync(
      'DELETE FROM taggables WHERE taggable_type = ?',
      ['collection_item']
    );
    await txn.runAsync(`DELETE FROM ${COLLECTION_TABLE_NAME}`);
    for (const entry of normalized) {
      await insertEntry(txn, entry);
    }

    const verifyRow = await txn.getFirstAsync(
      `SELECT COUNT(*) AS count FROM ${COLLECTION_TABLE_NAME}`
    );
    if (Number(verifyRow?.count ?? 0) !== normalized.length) {
      throw new Error('Collection restore verification failed');
    }
    await markLegacyImported(txn);
  });
  return getCollectionSnapshot({ includeTrashed: true });
}

const MATCH_UPDATE_SQL = `UPDATE ${COLLECTION_TABLE_NAME}
   SET matched_result_id = ?, matched_draw_date = ?, matched_game_code = ?, matched_at = ?,
       matched_result_numbers = ?, match_is_read = COALESCE(?, match_is_read)
   WHERE id = ?`;

async function writeMatch(db, entryId, match, matchIsRead = null) {
  await db.runAsync(MATCH_UPDATE_SQL, [
    match?.resultId ?? null,
    match?.drawDate ?? null,
    match?.gameCode ?? null,
    match?.at ?? null,
    match?.numbers ?? null,
    matchIsRead,
    entryId,
  ]);
}

async function setMatchReadStatus(db, entryId, isRead) {
  await db.runAsync(
    `UPDATE ${COLLECTION_TABLE_NAME} SET match_is_read = ? WHERE id = ?`,
    [isRead ? 1 : 0, entryId]
  );
}

function normalizeResultRecords(records) {
  if (!Array.isArray(records)) return [];
  return records.filter(
    (record) =>
      record &&
      typeof record.id === 'string' &&
      record.id.length > 0 &&
      typeof record.numbers === 'string'
  );
}

/**
 * Evaluate one batch of genuinely inserted Results against every saved
 * Collection entry. Writes the newest matching draw per entry and returns how
 * many entries matched (used to queue a single notification). Never clears an
 * existing match: corrections go through `reconcileMatchesForUpdatedResults`.
 */
export async function evaluateInsertedResults(insertedRecords) {
  const records = normalizeResultRecords(insertedRecords);
  if (records.length === 0) return { matchedCount: 0 };

  const db = await readyDatabase();

  const recordsByKey = new Map();
  for (const record of records) {
    const key = canonicalCombinationKey(record.numbers);
    if (!key) continue;
    const candidates = recordsByKey.get(key);
    if (candidates) candidates.push(record);
    else recordsByKey.set(key, [record]);
  }

  let matchedCount = 0;
  const updatedEntries = [];
  await db.withExclusiveTransactionAsync(async (txn) => {
    const entries = await queryEntries(txn);
    for (const entry of entries) {
      const candidates = recordsByKey.get(canonicalCombinationKey(entry.digits)) ?? [];
      const best = pickLatestMatch(candidates);
      if (!best) continue;

      const current = entry.match
        ? { id: entry.match.resultId, drawDate: entry.match.drawDate }
        : null;
      const candidate = { id: best.id, drawDate: best.drawDate ?? '' };
      const shouldReplaceMatch = !current
        || (current.id !== candidate.id && isAtLeastAsNew(current, candidate));
      if (shouldReplaceMatch) {
        const match = {
          resultId: best.id,
          drawDate: best.drawDate ?? '',
          gameCode: best.gameCode ?? null,
          at: new Date().toISOString(),
          numbers: best.numbers,
        };
        await writeMatch(txn, entry.id, match, 0);
        matchedCount += 1;
        updatedEntries.push({
          ...entry,
          match,
          matchIsRead: false,
          isMatchUnread: true,
        });
      } else if (entry.matchIsRead !== false) {
        await setMatchReadStatus(txn, entry.id, false);
        updatedEntries.push({
          ...entry,
          matchIsRead: false,
          isMatchUnread: true,
        });
      }
    }
  });

  publishCollectionEntryUpdates(updatedEntries);
  return { matchedCount };
}

/**
 * Reconcile stored matches after Results updates/corrections. A stored match
 * whose result still matches the entry is kept; one invalidated by a
 * correction is cleared. Never notifies.
 */
export async function reconcileMatchesForUpdatedResults(updatedRecords) {
  const records = normalizeResultRecords(updatedRecords);
  if (records.length === 0) return { cleared: 0 };

  const db = await readyDatabase();
  const entries = await queryEntries(db, { includeTrashed: true });
  const byId = new Map(records.map((record) => [record.id, record]));

  let cleared = 0;
  const updatedEntries = [];
  for (const entry of entries) {
    if (!entry.match) continue;
    const record = byId.get(entry.match.resultId);
    if (!record) continue;

    if (combinationsMatch(entry.digits, record.numbers)) {
      const drawDate = record.drawDate ?? '';
      const gameCode = record.gameCode ?? null;
      const drifted =
        (entry.match.drawDate ?? '') !== drawDate ||
        (entry.match.gameCode ?? null) !== gameCode ||
        (entry.match.numbers ?? null) !== record.numbers;
      const match = {
        resultId: entry.match.resultId,
        drawDate,
        gameCode,
        at: entry.match.at ?? new Date().toISOString(),
        numbers: record.numbers,
      };
      if (drifted) {
        await writeMatch(db, entry.id, match);
      }
      updatedEntries.push({ ...entry, match });
      continue;
    }

    await writeMatch(db, entry.id, null, 1);
    cleared += 1;
    const updatedEntry = { ...entry };
    delete updatedEntry.match;
    updatedEntries.push(updatedEntry);
  }

  publishCollectionEntryUpdates(updatedEntries);
  return { cleared };
}

/** Mark every unread active Collection match as read in one transaction. */
export async function markAllCollectionMatchesAsRead() {
  const db = await readyDatabase();
  let updatedEntries = [];
  await withSQLiteBusyRetry(async () => {
    await db.withExclusiveTransactionAsync(async (txn) => {
      const unreadRows = await txn.getAllAsync(
        `SELECT ${SELECT_COLUMNS} FROM ${COLLECTION_TABLE_NAME}
         WHERE deleted_at IS NULL AND matched_result_id IS NOT NULL AND match_is_read = 0`
      );
      if (unreadRows.length === 0) return;

      await txn.runAsync(
        `UPDATE ${COLLECTION_TABLE_NAME} SET match_is_read = 1
         WHERE deleted_at IS NULL AND matched_result_id IS NOT NULL AND match_is_read = 0`
      );
      updatedEntries = unreadRows.map((row) => ({
        ...rowToEntry(row),
        matchIsRead: true,
        isMatchUnread: false,
      }));
    });
  });

  return { markedCount: updatedEntries.length, entries: updatedEntries };
}
