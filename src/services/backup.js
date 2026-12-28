/**
 * Local backup documents
 *
 * Current backups contain every local persistence source: the board library
 * and settings (AsyncStorage documents) plus raw rows from the shared Results
 * and Collection SQLite database. Versions 1 through 5 are still readable and
 * are migrated in memory; absent categories stay untouched on import.
 *
 * Import is strict. Every file must pass the same structural checks the app's
 * storage services enforce before a caller may preview, restore or merge it.
 */

import { buildCollectionRow } from '@/features/collection/database/collection-repository';
import {
  COLLECTION_BASE_TABLE_COLUMNS,
  COLLECTION_MATCH_COLUMNS,
  COLLECTION_MATCH_READ_STATUS_COLUMNS,
  COLLECTION_MATCH_SNAPSHOT_COLUMNS,
} from '@/features/collection/database/collection-schema';
import {
  RESULT_CORRECTIONS_TABLE_COLUMNS,
  LEGACY_RESULTS_TABLE_COLUMNS,
  RESULTS_SCHEMA_VERSION,
  RESULTS_V2_TABLE_COLUMNS,
} from '@/features/results/database/results-schema';
import { normalizeLegacyResultRow } from '@/features/results/database/results-migration';
import { loadLibrary, saveLibrary } from '@/services/board-storage';
import {
  THEME_MODES,
  loadSettings,
  saveSettings,
} from '@/services/settings-storage';
import { validateBoard } from '@/utils/board-validation';
import {
  LEGACY_TAGS_TABLE_COLUMNS,
  TAGGABLES_TABLE_COLUMNS,
  TAGGABLES_TABLE_NAME,
  TAGS_TABLE_COLUMNS,
  TAGS_TABLE_NAME,
} from '@/features/tags/database/tags-schema';
import { normalizeTagAmount } from '@/features/tags/utils/tag-validation';

import {
  BACKUP_DATABASE_VERSION,
  BACKUP_TABLES,
  exportDatabaseSnapshot,
  mergeDatabaseSnapshot,
  restoreDatabaseSnapshot,
} from './backup-database';

export const APP_ID = '3d-picker';
export const BACKUP_FORMAT = '3d-picker-backup';
export const BACKUP_VERSION = 5;
export const SUPPORTED_BACKUP_VERSIONS = Object.freeze([1, 2, 3, 4, 5]);

const LEGACY_RESULTS_COLUMNS_V1 = LEGACY_RESULTS_TABLE_COLUMNS.filter(
  (column) => !['original_combination', 'corrected_combination', 'is_manually_corrected'].includes(column)
);

function serializeBackup(backup) {
  return JSON.stringify(backup, null, 2);
}

function isCompatibleCollectionColumns(columns) {
  if (
    !Array.isArray(columns) ||
    columns.length < COLLECTION_BASE_TABLE_COLUMNS.length ||
    COLLECTION_BASE_TABLE_COLUMNS.some((column, index) => columns[index] !== column)
  ) {
    return false;
  }

  const optionalColumns = [
    ...COLLECTION_MATCH_COLUMNS,
    ...COLLECTION_MATCH_SNAPSHOT_COLUMNS,
    ...COLLECTION_MATCH_READ_STATUS_COLUMNS,
  ];
  let previousIndex = -1;
  for (const column of columns.slice(COLLECTION_BASE_TABLE_COLUMNS.length)) {
    const index = optionalColumns.indexOf(column);
    if (index <= previousIndex) return false;
    previousIndex = index;
  }
  return true;
}

function normalizeCollectionTable(table, spec) {
  const indexes = new Map(table.columns.map((column, index) => [column, index]));
  return normalizeTable({
    table: table.table,
    columns: spec.columns,
    rows: table.rows.map((row) =>
      spec.columns.map((column) => {
        const index = indexes.get(column);
        if (column === 'match_is_read' && (index === undefined || row[index] == null)) {
          return 1;
        }
        return index === undefined ? null : row[index];
      })
    ),
  });
}

function normalizeTagsTable(table, spec) {
  let compatibleTable = table;
  const isLegacyColumns = Array.isArray(table?.columns)
    && table.columns.length === LEGACY_TAGS_TABLE_COLUMNS.length
    && table.columns.every((column, index) => column === LEGACY_TAGS_TABLE_COLUMNS[index]);
  if (isLegacyColumns) {
    compatibleTable = {
      table: table.table,
      columns: spec.columns,
      rows: Array.isArray(table.rows)
        ? table.rows.map((row) => (Array.isArray(row) ? [...row, null] : row))
        : table.rows,
    };
  } else if (
    Array.isArray(table?.columns) &&
    table.columns.length === spec.columns.length &&
    table.columns.every((column, index) => column === spec.columns[index]) &&
    Array.isArray(table.rows)
  ) {
    const amountIndex = spec.columns.indexOf('amount');
    compatibleTable = {
      ...table,
      rows: table.rows.map((row) => {
        if (!Array.isArray(row) || row.length !== spec.columns.length) return row;
        const normalizedRow = [...row];
        try {
          normalizedRow[amountIndex] = normalizeTagAmount(normalizedRow[amountIndex]);
        } catch {
          return row;
        }
        return normalizedRow;
      }),
    };
  }

  const error = tableError('tags', spec, compatibleTable);
  if (error) return { error };
  return { table: normalizeTable(compatibleTable) };
}

export { serializeBackup };

/**
 * Builds a full backup from every supported persistence source.
 * @returns {Promise<Object>} Backup document
 */
export async function createBackup() {
  const [library, loadedSettings, database] = await Promise.all([
    loadLibrary(),
    loadSettings(),
    exportDatabaseSnapshot(),
  ]);
  const settings = { version: 1, themeMode: loadedSettings.themeMode };

  return {
    app: APP_ID,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: RESULTS_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: { library, settings, database },
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidEntry(entry) {
  if (!isPlainObject(entry)) return false;
  if (typeof entry.digits !== 'string' || entry.digits.length === 0) return false;
  if (!Array.isArray(entry.path) || entry.path.length === 0) return false;
  if (
    !entry.path.every(
      (cell) => cell && Number.isInteger(cell.row) && Number.isInteger(cell.column)
    )
  ) {
    return false;
  }

  if (entry.addedAt !== undefined) {
    if (typeof entry.addedAt !== 'string' && typeof entry.addedAt !== 'number') return false;
    if (Number.isNaN(new Date(entry.addedAt).getTime())) return false;
  }
  if (entry.id !== undefined && (typeof entry.id !== 'string' || entry.id.length === 0)) return false;
  if (entry.isFavorite !== undefined && typeof entry.isFavorite !== 'boolean') return false;
  if (entry.match !== undefined && !isPlainObject(entry.match)) return false;
  return true;
}

function normalizeBoard(board) {
  return {
    id: board.id,
    name: board.name,
    isFavorite: board.isFavorite === true,
    grid: board.grid.map((row) => [...row]),
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
  };
}

function normalizeEntry(entry) {
  const normalized = {
    digits: entry.digits,
    path: entry.path.map((cell) => ({ row: cell.row, column: cell.column })),
  };
  if (entry.id !== undefined) normalized.id = entry.id;
  if (entry.isFavorite !== undefined) normalized.isFavorite = entry.isFavorite;
  if (entry.addedAt !== undefined) normalized.addedAt = entry.addedAt;
  if (entry.match !== undefined) normalized.match = entry.match;
  return normalized;
}

function parseLibrary(library) {
  if (!isPlainObject(library) || library.version !== 1) {
    return { error: 'The backup library format is invalid.' };
  }
  if (!Array.isArray(library.boards) || library.boards.length === 0) {
    return { error: 'The backup contains no boards.' };
  }
  if (library.activeBoardId !== null && typeof library.activeBoardId !== 'string') {
    return { error: 'The active board reference is invalid.' };
  }

  const seenIds = new Set();
  const boards = [];
  for (const board of library.boards) {
    if (!isPlainObject(board) || typeof board.id !== 'string' || board.id.length === 0) {
      return { error: 'A board in the backup has no valid ID.' };
    }
    if (seenIds.has(board.id)) {
      return { error: 'The backup contains duplicate board IDs.' };
    }
    if (board.isFavorite !== undefined && typeof board.isFavorite !== 'boolean') {
      return { error: `Board "${board.name}" has an invalid favorite flag.` };
    }
    if (typeof board.createdAt !== 'string' || typeof board.updatedAt !== 'string') {
      return { error: `Board "${board.name}" has invalid dates.` };
    }
    const validation = validateBoard(board);
    if (!validation.valid) {
      return { error: `Invalid board "${board.name}": ${validation.error}` };
    }
    seenIds.add(board.id);
    boards.push(normalizeBoard(board));
  }

  if (typeof library.activeBoardId === 'string' && !seenIds.has(library.activeBoardId)) {
    return { error: 'The active board is not in the backup.' };
  }

  return {
    library: {
      version: 1,
      activeBoardId: library.activeBoardId,
      boards,
    },
  };
}

function parseSettings(settings) {
  if (
    !isPlainObject(settings)
    || settings.version !== 1
    || !THEME_MODES.includes(settings.themeMode)
  ) {
    return { error: 'The backup settings are invalid.' };
  }
  return { settings: { version: 1, themeMode: settings.themeMode } };
}

function isBackupCell(value) {
  if (value === null || value === undefined) return true;
  return ['string', 'number'].includes(typeof value);
}

function tableError(name, spec, table) {
  if (!isPlainObject(table)) return `Backup table ${name} is invalid.`;
  if (table.table !== spec.table) return `Backup table ${name} targets the wrong table.`;
  if (!Array.isArray(table.columns)) return `Backup table ${name} has no columns.`;
  if (
    table.columns.length !== spec.columns.length
    || table.columns.some((column, index) => column !== spec.columns[index])
  ) {
    return `Backup table ${name} has incompatible columns.`;
  }
  if (!Array.isArray(table.rows)) return `Backup table ${name} has invalid rows.`;

  const identityColumns = spec.identityColumns ?? [spec.idColumn].filter(Boolean);
  const uniqueColumns = [
    ...(spec.naturalKey ? [spec.naturalKey] : []),
    ...(spec.uniqueColumns ?? []),
  ];
  const seenIdentity = new Set();
  const seenUnique = new Map(uniqueColumns.map((column) => [column, new Set()]));

  for (const row of table.rows) {
    if (!Array.isArray(row) || row.length !== spec.columns.length) {
      return `Backup table ${name} contains a malformed row.`;
    }
    if (row.some((value) => !isBackupCell(value))) {
      return `Backup table ${name} contains an unsupported value.`;
    }
    if (name === 'tags') {
      try {
        normalizeTagAmount(row[spec.columns.indexOf('amount')]);
      } catch {
        return 'Backup contains an invalid tag amount.';
      }
    }

    if (name === 'results_v2') {
      const field = (column) => row[spec.columns.indexOf(column)];
      const date = field('drawDate');
      if (
        typeof date !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || !Number.isFinite(Date.parse(`${date}T00:00:00.000Z`))
        || new Date(Date.parse(`${date}T00:00:00.000Z`)).toISOString().slice(0, 10) !== date
      ) {
        return 'Backup Results contain an invalid drawDate.';
      }
      if (typeof field('slot') !== 'string' || field('slot').trim() === '') {
        return 'Backup Results contain an invalid slot.';
      }
      if (typeof field('result') !== 'string' || !/^\d{3}$/.test(field('result'))) {
        return 'Backup Results contain an invalid three-digit result.';
      }
      if (field('jackpot') !== null && typeof field('jackpot') !== 'number') {
        return 'Backup Results contain an invalid jackpot.';
      }
      if (field('jackpot') !== null && !Number.isFinite(field('jackpot'))) {
        return 'Backup Results contain an invalid jackpot.';
      }
      if (field('totalWinners') !== null && !Number.isInteger(field('totalWinners'))) {
        return 'Backup Results contain an invalid totalWinners.';
      }
      if (
        field('winnersStatus') !== null
        && !['pending', 'final', 'unknown'].includes(field('winnersStatus'))
      ) {
        return 'Backup Results contain an unsupported winnersStatus.';
      }
      if (
        ['fetchedAt', 'updatedAt'].some((column) =>
          field(column) !== null && !isIsoUtcTimestamp(field(column))
        )
      ) {
        return 'Backup Results contain an invalid timestamp.';
      }
    }

    if (name === 'result_corrections') {
      const original = row[spec.columns.indexOf('originalResult')];
      const corrected = row[spec.columns.indexOf('correctedResult')];
      if (
        typeof original !== 'string' || !/^\d{3}$/.test(original)
        || typeof corrected !== 'string' || !/^\d{3}$/.test(corrected)
        || !isIsoUtcTimestamp(row[spec.columns.indexOf('correctedAt')])
      ) {
        return 'Backup contains an invalid Results correction.';
      }
    }

    for (const column of new Set([...identityColumns, ...uniqueColumns])) {
      const index = spec.columns.indexOf(column);
      const value = row[index];
      if (typeof value !== 'string' || value.length === 0) {
        return `Backup table ${name} contains an invalid ${column}.`;
      }
    }

    const identity = JSON.stringify(identityColumns.map((column) => row[spec.columns.indexOf(column)]));
    if (identityColumns.length > 0 && seenIdentity.has(identity)) {
      return `Backup table ${name} contains duplicate identity values.`;
    }
    if (identityColumns.length > 0) seenIdentity.add(identity);

    for (const column of uniqueColumns) {
      const value = row[spec.columns.indexOf(column)];
      if (seenUnique.get(column).has(value)) {
        return `Backup table ${name} contains duplicate ${column} values.`;
      }
      seenUnique.get(column).add(value);
    }
  }

  return null;
}

function isIsoUtcTimestamp(value) {
  if (typeof value !== 'string') return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === value;
}

function legacyResultsTables(table) {
  if (!isPlainObject(table)) return { error: 'Backup table lotto_results is invalid.' };
  const allowedColumns = [LEGACY_RESULTS_TABLE_COLUMNS, LEGACY_RESULTS_COLUMNS_V1];
  if (!allowedColumns.some((columns) =>
    columns.length === table.columns?.length
    && columns.every((column, index) => column === table.columns[index])
  )) {
    return { error: 'Backup table lotto_results has incompatible columns.' };
  }
  const spec = {
    table: 'lotto_results',
    columns: table.columns,
    idColumn: 'id',
  };
  const error = tableError('lotto_results', spec, table);
  if (error) return { error };

  const results = [];
  const corrections = [];
  for (const values of table.rows) {
    const source = Object.fromEntries(table.columns.map((column, index) => [column, values[index]]));
    const normalized = normalizeLegacyResultRow(source);
    if (!normalized) {
      return { error: 'A legacy Results row cannot be converted to the compact format.' };
    }
    results.push(RESULTS_V2_TABLE_COLUMNS.map((column) => normalized.draw[column] ?? null));
    if (normalized.correction) {
      corrections.push(
        RESULT_CORRECTIONS_TABLE_COLUMNS.map((column) => normalized.correction[column] ?? null)
      );
    }
  }

  return {
    tables: {
      results_v2: {
        table: BACKUP_TABLES.results_v2.table,
        columns: [...RESULTS_V2_TABLE_COLUMNS],
        rows: results,
      },
      result_corrections: {
        table: BACKUP_TABLES.result_corrections.table,
        columns: [...RESULT_CORRECTIONS_TABLE_COLUMNS],
        rows: corrections,
      },
    },
  };
}

function normalizeTable(table) {
  return {
    table: table.table,
    columns: [...table.columns],
    rows: table.rows.map((row) => row.map((value) => (value === undefined ? null : value))),
  };
}

function parseDatabase(database) {
  if (
    !isPlainObject(database)
    || ![1, 2, 3, 4, BACKUP_DATABASE_VERSION].includes(database.version)
  ) {
    return { error: 'The backup database format is invalid.' };
  }
  const isLegacyResults = database.version === 1;

  const schemaVersion = Number(database.schemaVersion);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > RESULTS_SCHEMA_VERSION) {
    return { error: 'The backup was made with an incompatible database schema.' };
  }

  if (!isPlainObject(database.tables)) {
    return { error: 'The backup database tables are invalid.' };
  }

  let migratedResults = null;
  if (isLegacyResults) {
    migratedResults = legacyResultsTables(database.tables.lotto_results);
    if (migratedResults.error) return { error: migratedResults.error };
  }

  const tables = {};
  for (const [name, spec] of Object.entries(BACKUP_TABLES)) {
    const isNewTagTable = name === 'tags' || name === 'taggables';
    const isOptionalActivityTable = name === 'activity_logs';
    const migratedTable = migratedResults?.tables?.[name];
    if (migratedTable) {
      tables[name] = migratedTable;
      continue;
    }
    if (isLegacyResults && (name === 'results_v2' || name === 'result_corrections')) {
      tables[name] = normalizeTable({
        table: spec.table,
        columns: spec.columns,
        rows: [],
      });
      continue;
    }
    const sourceTable = database.tables[name];
    if (name === 'result_manual_entries' && database.version < 3 && !sourceTable) {
      tables[name] = normalizeTable({
        table: spec.table,
        columns: spec.columns,
        rows: [],
      });
      continue;
    }
    if (isNewTagTable && !sourceTable) {
      tables[name] = normalizeTable({
        table: spec.table,
        columns: spec.columns,
        rows: [],
      });
      continue;
    }
    if (isOptionalActivityTable && !sourceTable) {
      tables[name] = normalizeTable({
        table: spec.table,
        columns: spec.columns,
        rows: [],
      });
      continue;
    }
    if (name === 'tags') {
      const normalized = normalizeTagsTable(sourceTable, spec);
      if (normalized.error) return { error: normalized.error };
      tables[name] = normalized.table;
      continue;
    }
    if (name === 'collection_items') {
      if (!isPlainObject(sourceTable)) {
        return { error: `Backup table ${name} is invalid.` };
      }
      if (!isCompatibleCollectionColumns(sourceTable.columns)) {
        return { error: `Backup table ${name} has incompatible columns.` };
      }
      const error = tableError(name, { ...spec, columns: sourceTable.columns }, sourceTable);
      if (error) return { error };
      tables[name] = normalizeCollectionTable(sourceTable, spec);
      continue;
    }
    const error = tableError(name, spec, sourceTable);
    if (error) return { error };
    tables[name] = normalizeTable(sourceTable);
  }

  const resultIds = new Set(
    tables.results_v2.rows.map((row) => row[RESULTS_V2_TABLE_COLUMNS.indexOf('id')])
  );
  const manualEntryDrawIds = tables.result_manual_entries.rows.map(
    (row) => row[BACKUP_TABLES.result_manual_entries.columns.indexOf('drawId')]
  );
  if (manualEntryDrawIds.some((drawId) => !resultIds.has(drawId))) {
    return { error: 'Backup contains a manual entry for a missing draw.' };
  }
  const drawIdIndex = RESULT_CORRECTIONS_TABLE_COLUMNS.indexOf('drawId');
  if (tables.result_corrections.rows.some((row) => !resultIds.has(row[drawIdIndex]))) {
    return { error: 'Backup contains a correction for a missing draw.' };
  }

  return {
    database: {
      version: BACKUP_DATABASE_VERSION,
      schemaVersion,
      tables,
    },
  };
}

function collectionTableFromEntries(entries) {
  const rows = entries
    .map((entry) => buildCollectionRow(entry))
    .filter(Boolean)
    .map((row) => COLLECTION_ROW_COLUMNS.map((column) => (row[column] === undefined ? null : row[column])));

  return {
    table: BACKUP_TABLES.collection_items.table,
    columns: [...BACKUP_TABLES.collection_items.columns],
    rows,
  };
}

const COLLECTION_ROW_COLUMNS = BACKUP_TABLES.collection_items.columns;

function warningsFor(sourceVersion) {
  if (sourceVersion === 1) {
    return ['Older backup: Results and settings were not included and stay unchanged.'];
  }
  if (sourceVersion === 2) {
    return ['Older backup: legacy Results records were converted to the compact format.'];
  }
  return [];
}

function invalid(error) {
  return { valid: false, error };
}

/**
 * Parses, validates and normalizes backup text from a file.
 * Older documents are migrated in memory to the current internal shape.
 * @param {string} text
 * @returns {{ valid: true, backup: Object } | { valid: false, error: string }}
 */
export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return invalid('The selected file is not valid JSON.');
  }

  if (!isPlainObject(parsed)) {
    return invalid('The backup document is not an object.');
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return invalid('The selected file is not a 3D Picker backup.');
  }
  if (!SUPPORTED_BACKUP_VERSIONS.includes(parsed.version)) {
    return invalid(`Unsupported backup version: ${parsed.version}.`);
  }
  if (typeof parsed.exportedAt !== 'string' || Number.isNaN(new Date(parsed.exportedAt).getTime())) {
    return invalid('The backup has no valid export date.');
  }
  if (parsed.version >= 2 && parsed.app !== APP_ID) {
    return invalid('The selected file is not a 3D Picker backup.');
  }
  if (!isPlainObject(parsed.data)) {
    return invalid('The backup is missing its data.');
  }

  const libraryResult = parseLibrary(parsed.data.library);
  if (libraryResult.error) return invalid(libraryResult.error);

  const common = {
    app: APP_ID,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: parsed.exportedAt,
    warnings: warningsFor(parsed.version),
  };

  if (parsed.version === 1) {
    if (!isPlainObject(parsed.data.basket) || parsed.data.basket.version !== 1) {
      return invalid('The backup collection format is invalid.');
    }
    if (!Array.isArray(parsed.data.basket.entries)) {
      return invalid('The backup collection entries are invalid.');
    }
    for (const entry of parsed.data.basket.entries) {
      if (!isValidEntry(entry)) return invalid('The backup contains an invalid saved pick.');
    }

    return {
      valid: true,
      backup: {
        ...common,
        sourceVersion: 1,
        schemaVersion: RESULTS_SCHEMA_VERSION,
        data: {
          library: libraryResult.library,
          settings: null,
          database: {
            version: BACKUP_DATABASE_VERSION,
            schemaVersion: RESULTS_SCHEMA_VERSION,
            tables: {
              collection_items: collectionTableFromEntries(
                parsed.data.basket.entries.map(normalizeEntry)
              ),
              collection_metadata: normalizeTable({
                table: BACKUP_TABLES.collection_metadata.table,
                columns: BACKUP_TABLES.collection_metadata.columns,
                rows: [],
              }),
              [TAGS_TABLE_NAME]: normalizeTable({
                table: TAGS_TABLE_NAME,
                columns: TAGS_TABLE_COLUMNS,
                rows: [],
              }),
              [TAGGABLES_TABLE_NAME]: normalizeTable({
                table: TAGGABLES_TABLE_NAME,
                columns: TAGGABLES_TABLE_COLUMNS,
                rows: [],
              }),
            },
          },
        },
      },
    };
  }

  const schemaVersion = Number(parsed.schemaVersion);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > RESULTS_SCHEMA_VERSION) {
    return invalid('The backup was made with an incompatible database schema.');
  }

  const settingsResult = parseSettings(parsed.data.settings);
  if (settingsResult.error) return invalid(settingsResult.error);

  const databaseResult = parseDatabase(parsed.data.database);
  if (databaseResult.error) return invalid(databaseResult.error);

  return {
    valid: true,
    backup: {
      ...common,
      sourceVersion: parsed.version,
      schemaVersion,
      data: {
        library: libraryResult.library,
        settings: settingsResult.settings,
        database: databaseResult.database,
      },
    },
  };
}

/**
 * Preview-only description of a validated backup. Performs no storage reads
 * or writes, so cancellation cannot change device data.
 * @param {Object} backup
 */
export function describeBackup(backup) {
  const tables = backup.data.database?.tables;
  const rowsFor = (name) => tables?.[name]?.rows?.length ?? 0;
  const collectionRows = tables?.collection_items;
  const isFavoriteIndex = collectionRows?.columns?.indexOf('is_favorite') ?? -1;

  return {
    createdAt: backup.exportedAt,
    version: backup.sourceVersion ?? backup.version,
    schemaVersion: backup.schemaVersion,
    counts: {
      boards: backup.data.library.boards.length,
      collection: rowsFor('collection_items'),
      results: rowsFor('results_v2'),
      settings: backup.data.settings ? 1 : 0,
    },
    favorites: {
      boards: backup.data.library.boards.filter((board) => board.isFavorite).length,
      collection: isFavoriteIndex >= 0
        ? collectionRows.rows.filter((row) => Number(row[isFavoriteIndex]) === 1).length
        : 0,
    },
    warnings: [...(backup.warnings ?? [])],
  };
}

/**
 * Replaces local data with a validated backup. SQLite writes run in one
 * transaction. AsyncStorage writes are rolled back by rewriting their previous
 * documents if the database commit succeeds but a document write fails.
 * @param {Object} backup
 */
export async function restoreBackup(backup) {
  const [previousLibrary, previousSettings, previousDatabase] = await Promise.all([
    loadLibrary(),
    loadSettings(),
    exportDatabaseSnapshot(),
  ]);
  let databaseChanged = false;

  try {
    if (backup.data.database) {
      await restoreDatabaseSnapshot(backup.data.database);
      databaseChanged = true;
    }
    await saveLibrary(backup.data.library);
    if (backup.data.settings) await saveSettings(backup.data.settings);
  } catch (error) {
    try {
      if (databaseChanged) await restoreDatabaseSnapshot(previousDatabase);
      await saveLibrary(previousLibrary);
      await saveSettings(previousSettings);
    } catch (rollbackError) {
      console.error('Failed to roll back backup restore:', rollbackError);
    }
    throw error;
  }

  return { state: await readPostImportState() };
}

/**
 * Reads the documents actually saved by an import. Store refreshes must use
 * these values, not the incoming backup, because merge changes library data
 * and deliberately keeps local settings.
 */
async function readPostImportState() {
  const [library, settings] = await Promise.all([loadLibrary(), loadSettings()]);
  return { library, settings };
}

function emptyMergeSummary() {
  return {
    tables: {},
    total: { added: 0, skipped: 0, conflicts: 0, updated: 0, errors: 0 },
    library: { added: 0, skipped: 0, conflicts: 0 },
    settings: { added: 0, skipped: 0, conflicts: 0 },
  };
}

function mergeLibrary(local, incoming) {
  const localById = new Map(local.boards.map((board) => [board.id, board]));
  const importedIds = new Set(incoming.boards.map((board) => board.id));
  const added = [];
  const stats = { added: 0, skipped: 0, conflicts: 0 };

  for (const board of incoming.boards) {
    const existing = localById.get(board.id);
    if (!existing) {
      added.push(board);
      stats.added += 1;
    } else if (JSON.stringify(existing) === JSON.stringify(board)) {
      stats.skipped += 1;
    } else {
      stats.conflicts += 1;
    }
  }

  const activeBoardId = localById.has(local.activeBoardId)
    ? local.activeBoardId
    : importedIds.has(incoming.activeBoardId)
      ? incoming.activeBoardId
      : local.activeBoardId;

  return {
    library: {
      version: 1,
      activeBoardId,
      boards: [...local.boards, ...added],
    },
    stats,
  };
}

/**
 * Adds missing records while preserving every conflicting local record.
 * Settings stay local by design; the incoming settings row is reported as a
 * skipped conflict rather than silently changing the device theme.
 * @param {Object} backup
 * @returns {Promise<Object>} Merge summary
 */
export async function mergeBackup(backup) {
  const previousLibrary = await loadLibrary();
  const previousDatabase = await exportDatabaseSnapshot();
  const summary = emptyMergeSummary();
  const mergedLibrary = mergeLibrary(previousLibrary, backup.data.library);

  try {
    if (backup.data.database) {
      const databaseSummary = await mergeDatabaseSnapshot(backup.data.database);
      summary.tables = databaseSummary.tables;
      summary.total = databaseSummary.total;
    }
    await saveLibrary(mergedLibrary.library);
    summary.library = mergedLibrary.stats;
    summary.settings.skipped = backup.data.settings ? 1 : 0;
    return {
      ...summary,
      state: await readPostImportState(),
    };
  } catch (error) {
    try {
      await restoreDatabaseSnapshot(previousDatabase);
      await saveLibrary(previousLibrary);
    } catch (rollbackError) {
      console.error('Failed to roll back backup merge:', rollbackError);
    }
    throw error;
  }
}
