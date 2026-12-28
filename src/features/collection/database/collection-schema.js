/**
 * Collection tables added to the shared `results.db` database.
 *
 * Schema changes are additive. Results tables and sync metadata stay untouched.
 */

export const COLLECTION_TABLE_NAME = 'collection_items';
export const COLLECTION_METADATA_TABLE_NAME = 'collection_metadata';

/** Base Collection columns kept for compatibility with older backups. */
export const COLLECTION_BASE_TABLE_COLUMNS = Object.freeze([
  'id',
  'combination',
  'coordinates',
  'search_text',
  'added_at',
  'is_favorite',
  'created_at',
  'updated_at',
  'source_json',
]);

export const COLLECTION_MATCH_COLUMNS = Object.freeze([
  'matched_result_id',
  'matched_draw_date',
  'matched_game_code',
  'matched_at',
]);

export const COLLECTION_MATCH_SNAPSHOT_COLUMNS = Object.freeze([
  'matched_result_numbers',
]);

export const COLLECTION_MATCH_READ_STATUS_COLUMNS = Object.freeze([
  'match_is_read',
]);

/** Column order for full-row backup export and restore. Keep in schema order. */
export const COLLECTION_TABLE_COLUMNS = Object.freeze([
  ...COLLECTION_BASE_TABLE_COLUMNS,
  ...COLLECTION_MATCH_COLUMNS,
  ...COLLECTION_MATCH_SNAPSHOT_COLUMNS,
  ...COLLECTION_MATCH_READ_STATUS_COLUMNS,
]);

export const COLLECTION_METADATA_TABLE_COLUMNS = Object.freeze([
  'key',
  'value',
  'updated_at',
]);

export const COLLECTION_METADATA_KEYS = Object.freeze({
  LEGACY_IMPORTED: 'collection_legacy_imported',
});

export const CREATE_COLLECTION_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS collection_items (
  id TEXT PRIMARY KEY NOT NULL,
  combination TEXT NOT NULL UNIQUE,
  coordinates TEXT NOT NULL,
  search_text TEXT NOT NULL,
  added_at TEXT,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const CREATE_COLLECTION_METADATA_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS collection_metadata (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT,
  updated_at TEXT
);
`;

export const CREATE_COLLECTION_INDEXES_SQL = Object.freeze([
  'CREATE INDEX IF NOT EXISTS idx_collection_added_at ON collection_items(added_at DESC, id DESC);',
  'CREATE INDEX IF NOT EXISTS idx_collection_favorite_added_at ON collection_items(is_favorite, added_at DESC, id DESC);',
]);

export const COLLECTION_MIGRATION_STATEMENTS = Object.freeze([
  CREATE_COLLECTION_TABLE_SQL,
  CREATE_COLLECTION_METADATA_TABLE_SQL,
  ...CREATE_COLLECTION_INDEXES_SQL,
]);

/** Optional source metadata, added without rewriting existing Collection rows. */
export const ADD_COLLECTION_SOURCE_SQL =
  'ALTER TABLE collection_items ADD COLUMN source_json TEXT;';

export const COLLECTION_SOURCE_MIGRATION_STATEMENTS = Object.freeze([
  ADD_COLLECTION_SOURCE_SQL,
]);

export const COLLECTION_MATCH_MIGRATION_STATEMENTS = Object.freeze(
  COLLECTION_MATCH_COLUMNS.map(
    (column) => `ALTER TABLE collection_items ADD COLUMN ${column} TEXT;`
  ),
);

export const COLLECTION_MATCH_SNAPSHOT_MIGRATION_STATEMENTS = Object.freeze([
  'ALTER TABLE collection_items ADD COLUMN matched_result_numbers TEXT;',
  `UPDATE collection_items
      SET matched_result_numbers = (
        SELECT COALESCE(matchedCorrection.correctedResult, matchedResult.result)
          FROM results_v2 AS matchedResult
          LEFT JOIN result_corrections AS matchedCorrection
            ON matchedCorrection.drawId = matchedResult.id
         WHERE matchedResult.id = collection_items.matched_result_id
      )
    WHERE matched_result_id IS NOT NULL;`,
]);

export const COLLECTION_MATCH_READ_STATUS_MIGRATION_STATEMENTS = Object.freeze([
  'ALTER TABLE collection_items ADD COLUMN match_is_read INTEGER NOT NULL DEFAULT 1;',
]);

/**
 * Trash lives outside COLLECTION_TABLE_COLUMNS so full-row backups keep their
 * frozen format. NULL means active; a timestamp means the row is in Trash.
 */
export const ADD_COLLECTION_DELETED_AT_SQL =
  'ALTER TABLE collection_items ADD COLUMN deleted_at TEXT;';

export const CREATE_COLLECTION_TRASH_INDEX_SQL =
  'CREATE INDEX IF NOT EXISTS idx_collection_deleted_added_at ON collection_items(deleted_at, added_at DESC, id DESC);';

export const COLLECTION_TRASH_MIGRATION_STATEMENTS = Object.freeze([
  ADD_COLLECTION_DELETED_AT_SQL,
  CREATE_COLLECTION_TRASH_INDEX_SQL,
]);
