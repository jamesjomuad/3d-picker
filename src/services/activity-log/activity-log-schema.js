/**
 * SQLite schema for the reusable Activity Log.
 *
 * The table lives on the shared Results database and is created by migration
 * 12 in `results-schema`. There is deliberately no foreign key to its subject:
 * activities survive Trash and Restore, and their deletion is controlled
 * explicitly by the consumer's repository inside its own transaction.
 */

export const ACTIVITY_LOG_TABLE_NAME = 'activity_logs';

export const ACTIVITY_LOG_TABLE_COLUMNS = Object.freeze([
  'id',
  'log_name',
  'event',
  'description',
  'subject_type',
  'subject_id',
  'properties',
  'created_at',
]);

export const CREATE_ACTIVITY_LOG_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY NOT NULL,
  log_name TEXT NOT NULL,
  event TEXT NOT NULL,
  description TEXT,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  properties TEXT,
  created_at TEXT NOT NULL
);
`;

export const CREATE_ACTIVITY_LOG_INDEXES_SQL = Object.freeze([
  'CREATE INDEX IF NOT EXISTS idx_activity_logs_log_name ON activity_logs(log_name);',
  'CREATE INDEX IF NOT EXISTS idx_activity_logs_subject ON activity_logs(subject_type, subject_id);',
  'CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON activity_logs(created_at);',
  'CREATE INDEX IF NOT EXISTS idx_activity_logs_log_created ON activity_logs(log_name, created_at);',
]);

export const ACTIVITY_LOG_MIGRATION_STATEMENTS = Object.freeze([
  CREATE_ACTIVITY_LOG_TABLE_SQL,
  ...CREATE_ACTIVITY_LOG_INDEXES_SQL,
]);
