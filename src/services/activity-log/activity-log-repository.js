/**
 * SQLite access for the Activity Log.
 *
 * Every statement in this module is also understood by the in-memory
 * expo-sqlite mock in `test/expo-sqlite-mock.js`. Keep the SQL shapes stable:
 * tests match them by pattern.
 *
 * All writes accept an optional `database` handle so a consumer can run them
 * inside its own transaction (force delete does exactly that).
 */

import { getResultsDatabase } from '@/features/results/database/results-database';

import {
  ACTIVITY_LOG_TABLE_NAME,
  ACTIVITY_LOG_TABLE_COLUMNS,
} from './activity-log-schema';
import {
  createActivityId,
  nowIso,
  parseProperties,
  serializeProperties,
} from './activity-log-utils';

const INSERT_COLUMNS = ACTIVITY_LOG_TABLE_COLUMNS.join(', ');
const INSERT_PLACEHOLDERS = ACTIVITY_LOG_TABLE_COLUMNS.map(() => '?').join(', ');
/** SQLite's bound-parameter ceiling is 999; stay well under it. */
const DELETE_CHUNK_SIZE = 400;
const DEFAULT_PAGE_SIZE = 50;

async function resolveDatabase(database) {
  return database ?? (await getResultsDatabase());
}

function rowToActivity(row) {
  if (!row) return null;
  return {
    id: row.id,
    logName: row.log_name,
    event: row.event,
    description: row.description ?? '',
    subjectType: row.subject_type,
    subjectId: row.subject_id,
    properties: parseProperties(row.properties),
    createdAt: row.created_at,
  };
}

function activityParams(activity) {
  return ACTIVITY_LOG_TABLE_COLUMNS.map((column) => {
    switch (column) {
      case 'id':
        return activity.id;
      case 'properties':
        return serializeProperties(activity.properties);
      default:
        return activity[column] ?? null;
    }
  });
}

function buildActivityRecord(input) {
  return {
    id: createActivityId(),
    log_name: input.logName,
    event: input.event,
    description: input.description,
    subject_type: input.subjectType,
    subject_id: input.subjectId,
    properties: input.properties ?? null,
    created_at: input.createdAt ?? nowIso(),
  };
}

function appendFilters(clauses, params, { logName, subjectType, subjectId }) {
  if (logName) {
    clauses.push('log_name = ?');
    params.push(logName);
  }
  if (subjectType) {
    clauses.push('subject_type = ?');
    params.push(subjectType);
  }
  if (subjectId) {
    clauses.push('subject_id = ?');
    params.push(subjectId);
  }
}

/** Insert one validated activity. Pass `database` to join a caller transaction. */
export async function insertActivityRecord(input, database) {
  const db = await resolveDatabase(database);
  const activity = buildActivityRecord(input);
  await db.runAsync(
    `INSERT INTO ${ACTIVITY_LOG_TABLE_NAME} (${INSERT_COLUMNS})
     VALUES (${INSERT_PLACEHOLDERS})`,
    activityParams(activity)
  );
  return rowToActivity({ ...activity, properties: serializeProperties(activity.properties) });
}

/** Insert many activities with a single multi-row statement. */
export async function insertActivityRecords(inputs, database) {
  const activities = (inputs ?? []).map(buildActivityRecord);
  if (activities.length === 0) return [];

  const db = await resolveDatabase(database);
  const rowPlaceholders = `(${INSERT_PLACEHOLDERS})`;
  const values = activities.map(() => rowPlaceholders).join(', ');
  const params = activities.flatMap(activityParams);
  await db.runAsync(
    `INSERT INTO ${ACTIVITY_LOG_TABLE_NAME} (${INSERT_COLUMNS}) VALUES ${values}`,
    params
  );
  return activities.map((activity) =>
    rowToActivity({ ...activity, properties: serializeProperties(activity.properties) })
  );
}

/**
 * One indexed page of activities, newest first.
 * @returns {Promise<Array<Object>>} Parsed activity records.
 */
export async function queryActivities(filters = {}, database) {
  const {
    logName,
    subjectType,
    subjectId,
    limit = DEFAULT_PAGE_SIZE,
    offset = 0,
  } = filters;

  const clauses = [];
  const params = [];
  appendFilters(clauses, params, { logName, subjectType, subjectId });

  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  const db = await resolveDatabase(database);
  const rows = await db.getAllAsync(
    `SELECT * FROM ${ACTIVITY_LOG_TABLE_NAME}${where}
     ORDER BY created_at DESC, id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );
  return rows.map(rowToActivity);
}

/** Total matching row count for pagination. */
export async function countActivities(filters = {}, database) {
  const { logName, subjectType, subjectId } = filters;
  const clauses = [];
  const params = [];
  appendFilters(clauses, params, { logName, subjectType, subjectId });

  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  const db = await resolveDatabase(database);
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS count FROM ${ACTIVITY_LOG_TABLE_NAME}${where}`,
    params
  );
  return Number(row?.count ?? 0);
}

/** Delete every activity for one subject. Returns rows removed. */
export async function deleteActivitiesForSubject({ subjectType, subjectId }, database) {
  if (typeof subjectType !== 'string' || subjectType.length === 0) return 0;
  if (typeof subjectId !== 'string' || subjectId.length === 0) return 0;

  const db = await resolveDatabase(database);
  const result = await db.runAsync(
    `DELETE FROM ${ACTIVITY_LOG_TABLE_NAME} WHERE subject_type = ? AND subject_id = ?`,
    [subjectType, subjectId]
  );
  return Number(result?.changes ?? 0);
}

/** Delete activities for many subjects of one type, in safe chunks. */
export async function deleteActivitiesForSubjects({ subjectType, subjectIds }, database) {
  if (typeof subjectType !== 'string' || subjectType.length === 0) return 0;
  const ids = [...new Set(
    Array.isArray(subjectIds) ? subjectIds.filter((id) => typeof id === 'string' && id) : []
  )];
  if (ids.length === 0) return 0;

  const db = await resolveDatabase(database);
  let deleted = 0;
  for (let start = 0; start < ids.length; start += DELETE_CHUNK_SIZE) {
    const chunk = ids.slice(start, start + DELETE_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const result = await db.runAsync(
      `DELETE FROM ${ACTIVITY_LOG_TABLE_NAME}
       WHERE subject_type = ? AND subject_id IN (${placeholders})`,
      [subjectType, ...chunk]
    );
    deleted += Number(result?.changes ?? 0);
  }
  return deleted;
}

/** Delete every activity of one subject type (used by full Collection restore). */
export async function deleteActivitiesForSubjectType(subjectType, database) {
  if (typeof subjectType !== 'string' || subjectType.length === 0) return 0;
  const db = await resolveDatabase(database);
  const result = await db.runAsync(
    `DELETE FROM ${ACTIVITY_LOG_TABLE_NAME} WHERE subject_type = ?`,
    [subjectType]
  );
  return Number(result?.changes ?? 0);
}
