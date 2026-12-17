import * as SQLite from 'expo-sqlite';

import {
  RESULTS_DATABASE_NAME,
  RESULTS_SCHEMA_VERSION,
  statementsForSchemaVersion,
} from './results-schema';
import {
  canDropLegacyResultsTable,
  migrateLegacyCorrectionsToV2,
  migrateLegacyResultsToV2,
} from './results-migration';

const RESULTS_V2_SCHEMA_OBJECTS = [
  'results_v2',
  'result_corrections',
  'idx_results_v2_date',
  'idx_results_v2_slot',
];

/**
 * Shared SQLite connection for Results.
 *
 * One open promise prevents concurrent screen calls from opening or migrating
 * the same database twice. A failed open clears the promise so a later call
 * can retry instead of reusing a broken connection.
 */

let databasePromise = null;

async function applyMigrations(db) {
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const currentRow = await db.getFirstAsync('PRAGMA user_version');
  const parsedVersion = Number(currentRow?.user_version ?? 0);
  const currentVersion = Number.isFinite(parsedVersion) && parsedVersion > 0
    ? Math.floor(parsedVersion)
    : 0;

  if (currentVersion > RESULTS_SCHEMA_VERSION) return;
  if (currentVersion === RESULTS_SCHEMA_VERSION) {
    await repairResultsV2Schema(db);
    return;
  }

  for (let version = currentVersion + 1; version <= RESULTS_SCHEMA_VERSION; version += 1) {
    if (version === 10) await repairResultsV2Schema(db);

    let migrationSafe = true;
    await db.withTransactionAsync(async () => {
      if (version === 10) migrationSafe = await canDropLegacyResultsTable(db);
      if (!migrationSafe) return;

      for (const statement of statementsForSchemaVersion(version)) {
        await db.execAsync(statement);
      }
      if (version === 9) await migrateLegacyResultsToV2(db);
      await db.execAsync(`PRAGMA user_version = ${version};`);
    });
    if (!migrationSafe) break;
  }
}

async function repairResultsV2Schema(db) {
  const objectNames = [
    ...RESULTS_V2_SCHEMA_OBJECTS,
    'lotto_results',
  ];
  const placeholders = objectNames.map(() => '?').join(', ');
  const rows = await db.getAllAsync(
    `SELECT name FROM sqlite_master WHERE name IN (${placeholders})`,
    objectNames
  );
  const existing = new Set((rows ?? []).map((row) => row.name));
  const hasResults = existing.has('results_v2');
  const hasCorrections = existing.has('result_corrections');
  const needsRepair = RESULTS_V2_SCHEMA_OBJECTS.some((name) => !existing.has(name));
  if (!needsRepair) return;

  await db.withTransactionAsync(async () => {
    for (const statement of statementsForSchemaVersion(9)) {
      await db.execAsync(statement);
    }

    if (!hasResults && existing.has('lotto_results')) {
      await migrateLegacyResultsToV2(db);
    } else if (hasResults && !hasCorrections && existing.has('lotto_results')) {
      await migrateLegacyCorrectionsToV2(db);
    }
  });
}

/** Opens, migrates and returns the Results database. */
export function getResultsDatabase() {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync(RESULTS_DATABASE_NAME);
      await applyMigrations(db);
      return db;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}

/** Test-only reset for the connection singleton. */
export function resetResultsDatabaseForTests() {
  databasePromise = null;
}
