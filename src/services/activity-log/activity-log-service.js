/**
 * Activity Log service: validation and orchestration only.
 *
 * SQLite statements stay in `activity-log-repository`. Consumers call
 * `activityLog.log(...)` / `activityLog.logBatch(...)`; pass `{ database }`
 * to write inside an existing transaction so activity history and consumer
 * data commit or roll back together.
 */

import {
  countActivities,
  deleteActivitiesForSubject,
  deleteActivitiesForSubjectType,
  deleteActivitiesForSubjects,
  insertActivityRecord,
  insertActivityRecords,
  queryActivities,
} from './activity-log-repository';
import { validateActivityInput } from './activity-log-utils';

/** Write one activity. Throws on invalid input or SQL failure. */
async function log(input, { database } = {}) {
  const record = validateActivityInput(input);
  return insertActivityRecord(record, database);
}

/** Write many activities with one statement. All inputs are validated first. */
async function logBatch(inputs, { database } = {}) {
  if (!Array.isArray(inputs) || inputs.length === 0) return [];
  const records = inputs.map(validateActivityInput);
  return insertActivityRecords(records, database);
}

/**
 * Newest-first page for one subject (an item's history).
 * @returns {Promise<{items: Array<Object>, total: number, hasMore: boolean}>}
 */
async function getForSubject({ subjectType, subjectId, limit = 50, offset = 0 } = {}) {
  const filters = { subjectType, subjectId, limit, offset };
  const [items, total] = await Promise.all([
    queryActivities(filters),
    countActivities({ subjectType, subjectId }),
  ]);
  return { items, total, hasMore: offset + items.length < total };
}

/** Newest-first page across a whole log (the Activity Log screen). */
async function getByLogName({ logName, limit = 50, offset = 0 } = {}) {
  const filters = { logName, limit, offset };
  const [items, total] = await Promise.all([
    queryActivities(filters),
    countActivities({ logName }),
  ]);
  return { items, total, hasMore: offset + items.length < total };
}

/**
 * Paginated retrieval with optional subject/log filters in one query plan.
 * @returns {Promise<{items: Array<Object>, total: number, hasMore: boolean,
 *   limit: number, offset: number}>}
 */
async function getPaginated({
  logName,
  subjectType,
  subjectId,
  limit = 50,
  offset = 0,
} = {}) {
  const filters = { logName, subjectType, subjectId, limit, offset };
  const [items, total] = await Promise.all([
    queryActivities(filters),
    countActivities({ logName, subjectType, subjectId }),
  ]);
  return { items, total, hasMore: offset + items.length < total, limit, offset };
}

/** Delete one subject's history (force delete). Pass `database` in a transaction. */
async function deleteForSubject({ subjectType, subjectId }, { database } = {}) {
  return deleteActivitiesForSubject({ subjectType, subjectId }, database);
}

/** Delete history for several subjects (bulk force delete). */
async function deleteForSubjects({ subjectType, subjectIds }, { database } = {}) {
  return deleteActivitiesForSubjects({ subjectType, subjectIds }, database);
}

/** Delete every activity of a subject type (full Collection restore). */
async function deleteForSubjectType(subjectType, { database } = {}) {
  return deleteActivitiesForSubjectType(subjectType, database);
}

export const activityLog = Object.freeze({
  log,
  logBatch,
  getForSubject,
  getByLogName,
  getPaginated,
  deleteForSubject,
  deleteForSubjects,
  deleteForSubjectType,
});

export default activityLog;
