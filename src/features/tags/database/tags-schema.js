export const TAGS_TABLE_NAME = 'tags';
export const TAGGABLES_TABLE_NAME = 'taggables';

export const TAGS_TABLE_COLUMNS = Object.freeze([
  'id',
  'name',
  'slug',
  'name_key',
  'color',
  'created_at',
  'updated_at',
]);

export const TAGGABLES_TABLE_COLUMNS = Object.freeze([
  'tag_id',
  'taggable_type',
  'taggable_id',
  'created_at',
]);

export const CREATE_TAGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  name_key TEXT NOT NULL UNIQUE,
  color TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`;

export const CREATE_TAGGABLES_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS taggables (
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  taggable_type TEXT NOT NULL,
  taggable_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tag_id, taggable_type, taggable_id)
);
`;

export const TAGS_INDEX_MIGRATION_STATEMENTS = Object.freeze([
  'CREATE INDEX IF NOT EXISTS idx_taggables_entity ON taggables(taggable_type, taggable_id);',
  'CREATE INDEX IF NOT EXISTS idx_taggables_tag_entity ON taggables(tag_id, taggable_type, taggable_id);',
]);

export const TAGS_MIGRATION_STATEMENTS = Object.freeze([
  CREATE_TAGS_TABLE_SQL,
  CREATE_TAGGABLES_TABLE_SQL,
  ...TAGS_INDEX_MIGRATION_STATEMENTS,
]);
