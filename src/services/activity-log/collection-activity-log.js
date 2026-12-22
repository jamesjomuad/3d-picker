/**
 * Collection-specific Activity Log glue.
 *
 * Collection is the first `activity_log` consumer. This module owns the
 * Collection constants (`log_name`, `subject_type`), event descriptions and
 * property shapes so neither the repository nor the UI hardcodes them.
 * Every write accepts `{ database }` to join the caller's transaction.
 */

import { activityLog } from './activity-log-service';
import { coordinatesFor, normalizeActivitySource } from './activity-log-utils';

export const COLLECTION_LOG_NAME = 'collection';
export const COLLECTION_SUBJECT_TYPE = 'collection_item';

function subject(entry) {
  return { subjectType: COLLECTION_SUBJECT_TYPE, subjectId: entry.id };
}

/** Snapshot kept on delete/restore activities so history reads without the item. */
function entrySnapshot(entry) {
  return {
    combination: entry.digits,
    coordinates: coordinatesFor(entry.path),
    addedAt: entry.addedAt ?? null,
    isFavorite: Boolean(entry.isFavorite),
  };
}

function entryAttributes(entry) {
  return {
    combination: entry.digits,
    coordinates: coordinatesFor(entry.path),
  };
}

function createdInput(entry, { source, event }) {
  return {
    logName: COLLECTION_LOG_NAME,
    event,
    description: event === 'imported' ? 'Combination imported' : 'Combination added',
    ...subject(entry),
    properties: {
      source: normalizeActivitySource(source),
      attributes: entryAttributes(entry),
    },
  };
}

/** Log one newly inserted combination (`created` by default). */
export async function logCollectionCreated(entry, { source, event = 'created', database } = {}) {
  return activityLog.log(createdInput(entry, { source, event }), { database });
}

/** Batch-log newly inserted combinations in one statement. */
export async function logCollectionCreatedMany(entries, { source, event = 'created', database } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  return activityLog.logBatch(
    entries.map((entry) => createdInput(entry, { source, event })),
    { database }
  );
}

/** Log a detail change with Spatie-style `old` / `attributes` diff. */
export async function logCollectionUpdated({ entryId, old, attributes, database } = {}) {
  if (!old || !attributes || Object.keys(attributes).length === 0) return null;
  return activityLog.log(
    {
      logName: COLLECTION_LOG_NAME,
      event: 'updated',
      description: 'Combination updated',
      subjectType: COLLECTION_SUBJECT_TYPE,
      subjectId: entryId,
      properties: { old, attributes },
    },
    { database }
  );
}

/** Batch-log detail changes with one statement. Inputs without a diff are skipped. */
export async function logCollectionUpdatedMany(inputs, { database } = {}) {
  const usable = (inputs ?? []).filter(
    (input) => input?.old && input?.attributes && Object.keys(input.attributes).length > 0
  );
  if (usable.length === 0) return [];
  return activityLog.logBatch(
    usable.map(({ entryId, old, attributes }) => ({
      logName: COLLECTION_LOG_NAME,
      event: 'updated',
      description: 'Combination updated',
      subjectType: COLLECTION_SUBJECT_TYPE,
      subjectId: entryId,
      properties: { old, attributes },
    })),
    { database }
  );
}

async function snapshotInput(entry, event, description, database) {
  return activityLog.log(
    {
      logName: COLLECTION_LOG_NAME,
      event,
      description,
      ...subject(entry),
      properties: { attributes: entrySnapshot(entry) },
    },
    { database }
  );
}

/** Log a move to Trash. Keeps every earlier activity for the subject. */
export async function logCollectionDeleted(entry, { database } = {}) {
  return snapshotInput(entry, 'deleted', 'Combination moved to Trash', database);
}

/** Batch-log moves to Trash. */
export async function logCollectionDeletedMany(entries, { database } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  return activityLog.logBatch(
    entries.map((entry) => ({
      logName: COLLECTION_LOG_NAME,
      event: 'deleted',
      description: 'Combination moved to Trash',
      ...subject(entry),
      properties: { attributes: entrySnapshot(entry) },
    })),
    { database }
  );
}

/** Log a restore from Trash. Keeps every earlier activity for the subject. */
export async function logCollectionRestored(entry, { database } = {}) {
  return snapshotInput(entry, 'restored', 'Combination restored', database);
}

/** Batch-log restores. */
export async function logCollectionRestoredMany(entries, { database } = {}) {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  return activityLog.logBatch(
    entries.map((entry) => ({
      logName: COLLECTION_LOG_NAME,
      event: 'restored',
      description: 'Combination restored',
      ...subject(entry),
      properties: { attributes: entrySnapshot(entry) },
    })),
    { database }
  );
}

/** Log a favorite-state change. Only called when the state actually changed. */
export async function logCollectionFavorite(entry, isFavorite, { database } = {}) {
  return activityLog.log(
    {
      logName: COLLECTION_LOG_NAME,
      event: isFavorite ? 'favorited' : 'unfavorited',
      description: isFavorite ? 'Added to Favorites' : 'Removed from Favorites',
      ...subject(entry),
      properties: { attributes: entrySnapshot(entry) },
    },
    { database }
  );
}

function tagList(tags) {
  return (Array.isArray(tags) ? tags : [])
    .filter((tag) => tag && typeof tag.id === 'string')
    .map((tag) => ({ id: tag.id, name: tag.name ?? tag.id }));
}

/**
 * Log tag assignments/removals after a Taggable mutation.
 * @param {Array<{entityId: string, combination?: string,
 *   before: Array<Object>, after: Array<Object>}>} changes
 */
export async function logCollectionTagChanges(changes, { database } = {}) {
  const inputs = [];
  for (const change of changes ?? []) {
    if (!change?.entityId) continue;
    const beforeById = new Map(tagList(change.before).map((tag) => [tag.id, tag]));
    const afterById = new Map(tagList(change.after).map((tag) => [tag.id, tag]));
    const added = [...afterById.values()].filter((tag) => !beforeById.has(tag.id));
    const removed = [...beforeById.values()].filter((tag) => !afterById.has(tag.id));

    const attributes = change.combination
      ? { combination: change.combination }
      : undefined;

    if (added.length > 0) {
      inputs.push({
        logName: COLLECTION_LOG_NAME,
        event: 'tagged',
        description: added.length === 1
          ? `Tag assigned: ${added[0].name}`
          : `Tags assigned: ${added.map((tag) => tag.name).join(', ')}`,
        subjectType: COLLECTION_SUBJECT_TYPE,
        subjectId: change.entityId,
        properties: { tags: added, ...(attributes ? { attributes } : {}) },
      });
    }
    if (removed.length > 0) {
      inputs.push({
        logName: COLLECTION_LOG_NAME,
        event: 'untagged',
        description: removed.length === 1
          ? `Tag removed: ${removed[0].name}`
          : `Tags removed: ${removed.map((tag) => tag.name).join(', ')}`,
        subjectType: COLLECTION_SUBJECT_TYPE,
        subjectId: change.entityId,
        properties: { tags: removed, ...(attributes ? { attributes } : {}) },
      });
    }
  }
  if (inputs.length === 0) return [];
  return activityLog.logBatch(inputs, { database });
}
