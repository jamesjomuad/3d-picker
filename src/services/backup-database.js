/**
 * Raw SQLite backup operations.
 *
 * The app has one local database (`results.db`) shared by Results and
 * Collection. Backups store its six tables as column arrays so exact IDs,
 * timestamps and text values such as leading-zero digits survive a round trip.
 * All writes use the shared connection and one `withTransactionAsync` call.
 */

import {
  getResultsDatabase,
} from '@/features/results/database/results-database';
import {
  COLLECTION_METADATA_TABLE_COLUMNS,
  COLLECTION_METADATA_TABLE_NAME,
  COLLECTION_TABLE_COLUMNS,
  COLLECTION_TABLE_NAME,
} from '@/features/collection/database/collection-schema';
import {
  RESULT_CORRECTIONS_TABLE_COLUMNS,
  RESULT_MANUAL_ENTRIES_TABLE_COLUMNS,
  RESULTS_METADATA_TABLE_COLUMNS,
  RESULTS_SCHEMA_VERSION,
  RESULTS_V2_TABLE_COLUMNS,
} from '@/features/results/database/results-schema';
import {
  TAGGABLES_TABLE_COLUMNS,
  TAGGABLES_TABLE_NAME,
  TAGS_TABLE_COLUMNS,
  TAGS_TABLE_NAME,
} from '@/features/tags/database/tags-schema';
import {
  ACTIVITY_LOG_TABLE_COLUMNS,
  ACTIVITY_LOG_TABLE_NAME,
} from '@/services/activity-log/activity-log-schema';

export const BACKUP_DATABASE_VERSION = 4;

export const BACKUP_TABLES = Object.freeze({
  results_v2: {
    table: 'results_v2',
    columns: RESULTS_V2_TABLE_COLUMNS,
    idColumn: 'id',
    naturalKey: null,
    orderBy: 'id',
  },
  result_manual_entries: {
    table: 'result_manual_entries',
    columns: RESULT_MANUAL_ENTRIES_TABLE_COLUMNS,
    idColumn: 'drawId',
    naturalKey: null,
    orderBy: 'drawId',
  },
  result_corrections: {
    table: 'result_corrections',
    columns: RESULT_CORRECTIONS_TABLE_COLUMNS,
    idColumn: 'drawId',
    naturalKey: null,
    orderBy: 'drawId',
  },
  results_sync_metadata: {
    table: 'results_sync_metadata',
    columns: RESULTS_METADATA_TABLE_COLUMNS,
    idColumn: 'key',
    naturalKey: null,
    orderBy: 'key',
  },
  collection_items: {
    table: COLLECTION_TABLE_NAME,
    columns: COLLECTION_TABLE_COLUMNS,
    idColumn: 'id',
    naturalKey: 'combination',
    orderBy: 'id',
  },
  collection_metadata: {
    table: COLLECTION_METADATA_TABLE_NAME,
    columns: COLLECTION_METADATA_TABLE_COLUMNS,
    idColumn: 'key',
    naturalKey: null,
    orderBy: 'key',
  },
  tags: {
    table: TAGS_TABLE_NAME,
    columns: TAGS_TABLE_COLUMNS,
    idColumn: 'id',
    naturalKey: 'slug',
    uniqueColumns: ['name_key'],
    orderBy: 'id',
  },
  taggables: {
    table: TAGGABLES_TABLE_NAME,
    columns: TAGGABLES_TABLE_COLUMNS,
    identityColumns: ['tag_id', 'taggable_type', 'taggable_id'],
    orderBy: 'taggable_type, taggable_id, tag_id',
  },
  activity_logs: {
    table: ACTIVITY_LOG_TABLE_NAME,
    columns: ACTIVITY_LOG_TABLE_COLUMNS,
    idColumn: 'id',
    naturalKey: null,
    orderBy: 'id',
  },
});

const TABLE_ORDER = Object.keys(BACKUP_TABLES);

function columnsSql(columns) {
  return columns.join(', ');
}

function placeholdersSql(columns) {
  return columns.map(() => '?').join(', ');
}

function rowArray(row, columns) {
  return columns.map((column) => (row?.[column] === undefined ? null : row[column]));
}

/**
 * Reads every supported table from the shared database.
 * @returns {Promise<Object>} Versioned raw table snapshot
 */
export async function exportDatabaseSnapshot() {
  const db = await getResultsDatabase();
  const tables = {};

  for (const key of TABLE_ORDER) {
    const spec = BACKUP_TABLES[key];
    const rows = await db.getAllAsync(
      `SELECT ${columnsSql(spec.columns)} FROM ${spec.table} ORDER BY ${spec.orderBy}`
    );
    tables[key] = {
      table: spec.table,
      columns: [...spec.columns],
      rows: rows.map((row) => rowArray(row, spec.columns)),
    };
  }

  return {
    version: BACKUP_DATABASE_VERSION,
    schemaVersion: RESULTS_SCHEMA_VERSION,
    tables,
  };
}

/** Deletes and rewrites only the tables present in the snapshot. */
async function replaceTables(db, snapshot) {
  for (const key of TABLE_ORDER) {
    const table = snapshot?.tables?.[key];
    if (!table) continue;

    const { columns, table: tableName } = BACKUP_TABLES[key];
    await db.runAsync(`DELETE FROM ${tableName}`);
    if (table.rows.length === 0) continue;

    const statement = await db.prepareAsync(
      `INSERT INTO ${tableName} (${columnsSql(columns)}) VALUES (${placeholdersSql(columns)})`
    );
    try {
      for (const row of table.rows) {
        await statement.executeAsync(row);
      }
    } finally {
      await statement.finalizeAsync();
    }
  }
}

/**
 * Replaces local rows with a validated snapshot.
 * @param {Object} snapshot
 * @returns {Promise<void>}
 */
export async function restoreDatabaseSnapshot(snapshot) {
  const db = await getResultsDatabase();
  await db.withTransactionAsync(async () => {
    await replaceTables(db, snapshot);
  });
}

/**
 * Empties every backed-up table in the shared database.
 * Used by Clear Data, alongside the AsyncStorage wipe, so cached Results and
 * Collection rows cannot survive a reset.
 * @returns {Promise<void>}
 */
export async function clearLocalDatabase() {
  const db = await getResultsDatabase();
  await db.withTransactionAsync(async () => {
    for (const key of TABLE_ORDER) {
      await db.runAsync(`DELETE FROM ${BACKUP_TABLES[key].table}`);
    }
  });
}

function emptyTableSummary() {
  return { added: 0, skipped: 0, conflicts: 0, updated: 0, errors: 0 };
}

function summarizeTable(summary) {
  return Object.values(summary).reduce((total, stats) => {
    for (const [key, value] of Object.entries(stats)) {
      total[key] += value;
    }
    return total;
  }, emptyTableSummary());
}

function isSameRow(existing, incoming, columns) {
  return columns.every((column, index) => existing[column] === incoming[index]);
}

function rowIdentity(row, columns) {
  return JSON.stringify(columns.map((column) => row[column]));
}

/**
 * Inserts rows whose identity and natural key are both free.
 * Local rows always win a conflict; identical rows are skipped.
 * @param {Object} snapshot
 * @returns {Promise<Object>} Per-table and total merge summary
 */
export async function mergeDatabaseSnapshot(snapshot) {
  const db = await getResultsDatabase();
  const summary = {};

  await db.withTransactionAsync(async () => {
    for (const key of TABLE_ORDER) {
      const table = snapshot?.tables?.[key];
      if (!table) continue;

      const spec = BACKUP_TABLES[key];
      const localRows = await db.getAllAsync(
        `SELECT ${columnsSql(spec.columns)} FROM ${spec.table}`
      );
      const identityColumns = spec.identityColumns ?? [spec.idColumn];
      const byId = new Map(
        localRows.map((row) => [rowIdentity(row, identityColumns), row])
      );
      const naturalKeyColumns = spec.naturalKeyColumns
        ?? (spec.naturalKey ? [spec.naturalKey] : null);
      const byNaturalKey = naturalKeyColumns
        ? new Map(
          localRows
            .filter((row) => naturalKeyColumns.every((column) =>
              row[column] !== null && row[column] !== undefined
            ))
            .map((row) => [rowIdentity(row, naturalKeyColumns), row])
        )
        : null;

      const stats = emptyTableSummary();
      for (const row of table.rows) {
        const incoming = Object.fromEntries(spec.columns.map((column, index) => [column, row[index]]));
        const exactMatch = byId.get(rowIdentity(incoming, identityColumns));

        if (exactMatch) {
          if (isSameRow(exactMatch, row, spec.columns)) stats.skipped += 1;
          else stats.conflicts += 1;
          continue;
        }

        const naturalValue = naturalKeyColumns
          ? rowIdentity(incoming, naturalKeyColumns)
          : null;
        if (byNaturalKey?.has(naturalValue)) {
          stats.conflicts += 1;
          continue;
        }

        await db.runAsync(
          `INSERT INTO ${spec.table} (${columnsSql(spec.columns)}) VALUES (${placeholdersSql(spec.columns)})`,
          row
        );
        stats.added += 1;
        byId.set(rowIdentity(incoming, identityColumns), incoming);
        if (naturalKeyColumns) {
          byNaturalKey.set(naturalValue, incoming);
        }
      }
      summary[key] = stats;
    }
  });

  return {
    tables: summary,
    total: summarizeTable(summary),
  };
}
