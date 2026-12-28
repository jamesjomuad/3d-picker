/**
 * SQLite schema for 3D Lotto results.
 *
 * The database stays local to this device. Schema changes are driven by
 * `PRAGMA user_version`; the legacy Results table is dropped only after its
 * records have been verified in the compact table.
 */

import {
  COLLECTION_MIGRATION_STATEMENTS,
  COLLECTION_MATCH_MIGRATION_STATEMENTS,
  COLLECTION_MATCH_READ_STATUS_MIGRATION_STATEMENTS,
  COLLECTION_MATCH_SNAPSHOT_MIGRATION_STATEMENTS,
  COLLECTION_SOURCE_MIGRATION_STATEMENTS,
  COLLECTION_TRASH_MIGRATION_STATEMENTS,
} from '../../collection/database/collection-schema';
import {
  TAG_AMOUNT_MIGRATION_STATEMENTS,
  TAGS_MIGRATION_STATEMENTS,
} from '../../tags/database/tags-schema';
import { ACTIVITY_LOG_MIGRATION_STATEMENTS } from '../../../services/activity-log/activity-log-schema';

export const RESULTS_DATABASE_NAME = 'results.db';
export const RESULTS_SCHEMA_VERSION = 15;
export const RESULTS_PAGE_SIZE = 200;

/** Legacy column order for migrations and older backup formats. */
export const LEGACY_RESULTS_TABLE_COLUMNS = Object.freeze([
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

/** Column order for the active compact Results table. */
export const RESULTS_V2_TABLE_COLUMNS = Object.freeze([
  'id',
  'drawDate',
  'slot',
  'result',
  'jackpot',
  'totalWinners',
  'winnersStatus',
  'fetchedAt',
  'updatedAt',
]);

export const RESULT_CORRECTIONS_TABLE_COLUMNS = Object.freeze([
  'drawId',
  'originalResult',
  'correctedResult',
  'correctedAt',
]);

export const RESULT_MANUAL_ENTRIES_TABLE_COLUMNS = Object.freeze([
  'drawId',
]);

export const RESULTS_METADATA_TABLE_COLUMNS = Object.freeze([
  'key',
  'value',
  'updated_at',
]);

export const RESULTS_METADATA_KEYS = Object.freeze({
  GAME_CODES: 'game_codes',
  HISTORY_CURSORS: 'history_cursors',
  HAS_MORE: 'has_more',
  LAST_SYNC_AT: 'last_sync_at',
  LATEST_SYNCED_AT: 'latest_synced_at',
  LATEST_REFRESH_WINDOW: 'latest_refresh_window',
  LATEST_CONFIRMED_REFRESH_WINDOW: 'latest_confirmed_refresh_window',
  REFRESH_ATTEMPT_AT: 'refresh_attempt_at',
  HISTORY_SYNCED_AT: 'history_synced_at',
  HISTORY_SOURCE: 'history_source',
  CORRECTION_SYNC_AT: 'correction_sync_at',
  CORRECTION_DRAW_DATE: 'correction_draw_date',
  LEGACY_IMPORTED: 'legacy_imported',
  DISPLAY_LIMIT: 'display_limit',
  LAST_ERROR: 'last_error',
});

/** Number of newest local records currently shown by the Results screen. */
export const RESULTS_DISPLAY_LIMIT_STEP = RESULTS_PAGE_SIZE;

export function parseDisplayLimit(value, fallback = RESULTS_PAGE_SIZE) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.max(RESULTS_PAGE_SIZE, Math.floor(parsed / RESULTS_PAGE_SIZE) * RESULTS_PAGE_SIZE);
}

export const CREATE_RESULTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS lotto_results (
  id TEXT PRIMARY KEY NOT NULL,
  source_id TEXT,
  game_code TEXT,
  game_name TEXT,
  draw_date TEXT NOT NULL,
  slot TEXT,
  numbers TEXT NOT NULL,
  extra_numbers TEXT,
  prize_amount TEXT,
  currency TEXT,
  winners_count TEXT,
  winners_status TEXT,
  server_time TEXT,
  fetched_at TEXT,
  updated_at TEXT,
  record_json TEXT NOT NULL
);
`;

export const CREATE_RESULTS_INDEXES_SQL = Object.freeze([
  'CREATE INDEX IF NOT EXISTS idx_results_draw_date ON lotto_results(draw_date DESC, id DESC);',
  'CREATE INDEX IF NOT EXISTS idx_results_game_code ON lotto_results(game_code, draw_date DESC);',
  'CREATE INDEX IF NOT EXISTS idx_results_slot ON lotto_results(slot, draw_date DESC);',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_results_source_id ON lotto_results(source_id) WHERE source_id IS NOT NULL;',
]);

export const CREATE_METADATA_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS results_sync_metadata (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT,
  updated_at TEXT
);
`;

export const CREATE_RESULTS_V2_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS results_v2 (
  id TEXT PRIMARY KEY NOT NULL,
  drawDate TEXT NOT NULL
    CHECK(length(drawDate) = 10 AND drawDate GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  slot TEXT NOT NULL,
  result TEXT NOT NULL CHECK(length(result) = 3 AND result NOT GLOB '*[^0-9]*'),
  jackpot REAL,
  totalWinners INTEGER,
  winnersStatus TEXT CHECK(winnersStatus IS NULL OR winnersStatus IN ('pending', 'final', 'unknown')),
  fetchedAt TEXT,
  updatedAt TEXT
);
`;

export const CREATE_RESULT_CORRECTIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS result_corrections (
  drawId TEXT PRIMARY KEY NOT NULL REFERENCES results_v2(id) ON DELETE CASCADE,
  originalResult TEXT NOT NULL CHECK(length(originalResult) = 3 AND originalResult NOT GLOB '*[^0-9]*'),
  correctedResult TEXT NOT NULL CHECK(length(correctedResult) = 3 AND correctedResult NOT GLOB '*[^0-9]*'),
  correctedAt TEXT NOT NULL
);
`;

export const CREATE_RESULT_MANUAL_ENTRIES_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS result_manual_entries (
  drawId TEXT PRIMARY KEY NOT NULL REFERENCES results_v2(id) ON DELETE CASCADE
);
`;

export const CREATE_RESULTS_V2_INDEXES_SQL = Object.freeze([
  'CREATE INDEX IF NOT EXISTS idx_results_v2_date ON results_v2(drawDate DESC, id DESC);',
  'CREATE INDEX IF NOT EXISTS idx_results_v2_slot ON results_v2(slot, drawDate DESC, id DESC);',
]);

/**
 * Manual correction columns are added by migration 5 rather than in the
 * version-1 CREATE, so a fresh database and an upgraded one run the exact
 * same ALTER statements. Keeping the CREATE at its original shape avoids a
 * duplicate-column failure when the migration chain runs from zero.
 */
const RESULTS_CORRECTION_MIGRATION_STATEMENTS = Object.freeze([
  'ALTER TABLE lotto_results ADD COLUMN original_combination TEXT;',
  'ALTER TABLE lotto_results ADD COLUMN corrected_combination TEXT;',
  'ALTER TABLE lotto_results ADD COLUMN is_manually_corrected INTEGER NOT NULL DEFAULT 0;',
  'UPDATE lotto_results SET original_combination = numbers WHERE original_combination IS NULL;',
]);

const MIGRATIONS = Object.freeze({
  1: [
    CREATE_RESULTS_TABLE_SQL,
    CREATE_METADATA_TABLE_SQL,
    ...CREATE_RESULTS_INDEXES_SQL,
  ],
  2: COLLECTION_MIGRATION_STATEMENTS,
  3: COLLECTION_SOURCE_MIGRATION_STATEMENTS,
  4: COLLECTION_MATCH_MIGRATION_STATEMENTS,
  5: RESULTS_CORRECTION_MIGRATION_STATEMENTS,
  6: COLLECTION_TRASH_MIGRATION_STATEMENTS,
  7: TAGS_MIGRATION_STATEMENTS,
  // Re-run idempotent tag DDL for databases stamped at version 7 without those tables.
  8: TAGS_MIGRATION_STATEMENTS,
  9: [
    CREATE_RESULTS_V2_TABLE_SQL,
    CREATE_RESULT_CORRECTIONS_TABLE_SQL,
    ...CREATE_RESULTS_V2_INDEXES_SQL,
  ],
  10: ['DROP TABLE IF EXISTS lotto_results;'],
  11: [CREATE_RESULT_MANUAL_ENTRIES_TABLE_SQL],
  12: ACTIVITY_LOG_MIGRATION_STATEMENTS,
  13: COLLECTION_MATCH_SNAPSHOT_MIGRATION_STATEMENTS,
  14: TAG_AMOUNT_MIGRATION_STATEMENTS,
  15: COLLECTION_MATCH_READ_STATUS_MIGRATION_STATEMENTS,
});

/** Every migration for one schema version. Unknown versions are no-ops. */
export function statementsForSchemaVersion(version) {
  return MIGRATIONS[version] ?? [];
}
