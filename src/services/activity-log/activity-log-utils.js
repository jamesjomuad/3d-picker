/**
 * Shared constants and pure helpers for the Activity Log.
 *
 * No SQLite access lives here. Validation errors throw so a caller writing
 * inside a transaction can roll the whole transaction back.
 */

import { getPathReference } from '@/utils/cell-reference';

/** Every event the platform understands today. Consumers extend this list. */
export const ACTIVITY_EVENTS = Object.freeze([
  'created',
  'updated',
  'deleted',
  'restored',
  'force_deleted',
  'favorited',
  'unfavorited',
  'tagged',
  'untagged',
  'imported',
]);

/** Where a combination originated. Stored in properties, never in a column. */
export const ACTIVITY_SOURCES = Object.freeze([
  'results',
  'angle_board',
  'fun_pick',
  'manual',
  'import',
  'unknown',
]);

const ACTIVITY_ID_RANDOM_LENGTH = 8;

/** Stable, sortable-enough local activity ID. */
export function createActivityId() {
  const time = Date.now().toString(36);
  const random = Math.random().toString(36).slice(2, 2 + ACTIVITY_ID_RANDOM_LENGTH);
  return `act_${time}_${random}`;
}

/** ISO 8601 UTC timestamp. */
export function nowIso() {
  return new Date().toISOString();
}

/** `A1 → B2 → C3` becomes `['A1', 'B2', 'C3']`. Empty paths stay empty. */
export function coordinatesFor(path) {
  const reference = getPathReference(Array.isArray(path) ? path : []);
  if (!reference) return [];
  return reference.split(' → ');
}

/** Unknown or missing sources degrade to `unknown` instead of failing. */
export function normalizeActivitySource(source) {
  return ACTIVITY_SOURCES.includes(source) ? source : 'unknown';
}

/** JSON text for the `properties` column. `undefined` stores as NULL. */
export function serializeProperties(properties) {
  if (properties === undefined || properties === null) return null;
  return JSON.stringify(properties);
}

/** Parsed properties object, or `null` when absent or corrupt. */
export function parseProperties(text) {
  if (typeof text !== 'string' || text.length === 0) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_error) {
    return null;
  }
}

function requireNonEmptyString(value, field) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Activity log: ${field} must be a non-empty string.`);
  }
  return value;
}

/**
 * Validate and normalize one activity input.
 * @returns {{logName: string, event: string, description: string,
 *   subjectType: string, subjectId: string, properties: Object|null}}
 * @throws {Error} When a required field is missing or the event is unknown.
 */
export function validateActivityInput(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('Activity log: input must be an object.');
  }

  const logName = requireNonEmptyString(input.logName, 'logName');
  const event = requireNonEmptyString(input.event, 'event');
  if (!ACTIVITY_EVENTS.includes(event)) {
    throw new Error(`Activity log: unknown event "${event}".`);
  }
  const description = requireNonEmptyString(input.description, 'description');
  const subjectType = requireNonEmptyString(input.subjectType, 'subjectType');
  const subjectId = requireNonEmptyString(input.subjectId, 'subjectId');

  if (
    input.properties !== undefined
    && input.properties !== null
    && (typeof input.properties !== 'object' || Array.isArray(input.properties))
  ) {
    throw new Error('Activity log: properties must be a plain object.');
  }

  return {
    logName,
    event,
    description,
    subjectType,
    subjectId,
    properties: input.properties ?? null,
  };
}
