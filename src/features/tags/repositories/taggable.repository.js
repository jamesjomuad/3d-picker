import { getResultsDatabase } from '@/features/results/database/results-database';
import {
  normalizeTagReference,
  parseTagAmount,
} from '@/features/tags/utils/tag-validation';

const IDENTIFIER_PATTERN = /^[a-z_][a-z0-9_]*$/;
const SQLITE_PARAMETER_BATCH_SIZE = 400;
const taggableTypes = new Map();

export function registerTaggableType(type, { table, idColumn, trashedColumn = null } = {}) {
  if (typeof type !== 'string' || !/^[a-z][a-z0-9_]*$/.test(type)) {
    throw new Error('Taggable type must be a stable lowercase identifier.');
  }
  if (
    typeof table !== 'string' ||
    !IDENTIFIER_PATTERN.test(table) ||
    typeof idColumn !== 'string' ||
    !IDENTIFIER_PATTERN.test(idColumn) ||
    (trashedColumn !== null &&
      (typeof trashedColumn !== 'string' || !IDENTIFIER_PATTERN.test(trashedColumn)))
  ) {
    throw new Error('Taggable type configuration contains an invalid SQLite identifier.');
  }
  taggableTypes.set(type, { table, idColumn, trashedColumn });
}

registerTaggableType('collection_item', {
  table: 'collection_items',
  idColumn: 'id',
  trashedColumn: 'deleted_at',
});

function resolveType(type) {
  const config = taggableTypes.get(type);
  if (!config) throw new Error(`Unsupported taggable type: ${String(type)}.`);
  return config;
}

function normalizeIds(ids, label) {
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id.trim())) {
    throw new Error(`${label} must be a list of non-empty IDs.`);
  }
  return [...new Set(ids.map((id) => id.trim()))];
}

function assertIdentifiers(values, label) {
  if (!Array.isArray(values)) throw new Error(`${label} must be a list.`);
  return [...new Set(values.map(normalizeTagReference))];
}

async function resolveTagIds(db, identifiers) {
  if (identifiers.length === 0) return [];
  const placeholders = identifiers.map(() => '?').join(', ');
  const rows = await db.getAllAsync(
    `SELECT id, slug FROM tags
     WHERE id IN (${placeholders}) OR slug IN (${placeholders})`,
    [...identifiers, ...identifiers]
  );
  const byId = new Map(rows.map((tag) => [tag.id.toLowerCase(), tag.id]));
  const bySlug = new Map(rows.map((tag) => [tag.slug.toLowerCase(), tag.id]));
  return identifiers.map((value) => byId.get(value) ?? bySlug.get(value) ?? null);
}

async function assertEntitiesExist(db, type, ids, { activeOnly = true } = {}) {
  const config = resolveType(type);
  if (ids.length === 0) return;
  const activeClause = activeOnly && config.trashedColumn
    ? ` AND ${config.trashedColumn} IS NULL`
    : '';
  const available = new Set();
  for (let index = 0; index < ids.length; index += SQLITE_PARAMETER_BATCH_SIZE) {
    const batch = ids.slice(index, index + SQLITE_PARAMETER_BATCH_SIZE);
    const placeholders = batch.map(() => '?').join(', ');
    const rows = await db.getAllAsync(
      `SELECT ${config.idColumn} AS id FROM ${config.table}
       WHERE ${config.idColumn} IN (${placeholders})${activeClause}`,
      batch
    );
    rows.forEach((row) => available.add(row.id));
  }
  const missing = ids.filter((id) => !available.has(id));
  if (missing.length > 0) {
    throw new Error(`Unknown or inactive ${type} entity: ${missing.join(', ')}.`);
  }
}

async function resolveRequestedTagIds(db, identifiers) {
  const resolved = await resolveTagIds(db, identifiers);
  if (resolved.some((id) => !id)) {
    const missing = identifiers.filter((_, index) => !resolved[index]);
    throw new Error(`Unknown tag: ${missing.join(', ')}.`);
  }
  return [...new Set(resolved)];
}

async function readTagsForEntity(db, type, id) {
  const rows = await db.getAllAsync(
    `SELECT tags.id, tags.name, tags.slug, tags.color, tags.created_at, tags.updated_at,
       tags.amount
     FROM taggables
     JOIN tags ON tags.id = taggables.tag_id
     WHERE taggables.taggable_type = ? AND taggables.taggable_id = ?
     ORDER BY tags.name COLLATE NOCASE, tags.id`,
    [type, id]
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    color: row.color ?? null,
    amount: parseTagAmount(row.amount),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function getTagsForEntity(type, id) {
  resolveType(type);
  if (typeof id !== 'string' || !id.trim()) throw new Error('A taggable entity ID is required.');
  const db = await getResultsDatabase();
  return readTagsForEntity(db, type, id);
}

export async function getTagsForEntities(type, entityIds) {
  resolveType(type);
  const ids = normalizeIds(entityIds, 'Entity IDs');
  if (ids.length === 0) return {};
  const db = await getResultsDatabase();
  const assignments = Object.fromEntries(ids.map((id) => [id, []]));
  for (let index = 0; index < ids.length; index += SQLITE_PARAMETER_BATCH_SIZE) {
    const batch = ids.slice(index, index + SQLITE_PARAMETER_BATCH_SIZE);
    const placeholders = batch.map(() => '?').join(', ');
    const rows = await db.getAllAsync(
      `SELECT taggables.taggable_id, tags.id, tags.name, tags.slug, tags.color,
         tags.created_at, tags.updated_at, tags.amount
       FROM taggables
       JOIN tags ON tags.id = taggables.tag_id
       WHERE taggables.taggable_type = ? AND taggables.taggable_id IN (${placeholders})
       ORDER BY tags.name COLLATE NOCASE, tags.id`,
      [type, ...batch]
    );
    for (const row of rows) {
      assignments[row.taggable_id]?.push({
        id: row.id,
        name: row.name,
        slug: row.slug,
        color: row.color ?? null,
        amount: parseTagAmount(row.amount),
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      });
    }
  }
  return assignments;
}

export async function attachTags(type, entityId, tagReferences) {
  resolveType(type);
  const ids = normalizeIds([entityId], 'Entity ID');
  const references = assertIdentifiers(tagReferences, 'Tag references');
  const db = await getResultsDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await assertEntitiesExist(txn, type, ids);
    const tagIds = await resolveRequestedTagIds(txn, references);
    const now = new Date().toISOString();
    for (const tagId of tagIds) {
      await txn.runAsync(
        `INSERT OR IGNORE INTO taggables (tag_id, taggable_type, taggable_id, created_at)
         VALUES (?, ?, ?, ?)`,
        [tagId, type, ids[0], now]
      );
    }
  });
  return getTagsForEntity(type, ids[0]);
}

export async function detachTags(type, entityId, tagReferences) {
  resolveType(type);
  const ids = normalizeIds([entityId], 'Entity ID');
  const references = assertIdentifiers(tagReferences, 'Tag references');
  const db = await getResultsDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await assertEntitiesExist(txn, type, ids);
    const tagIds = await resolveRequestedTagIds(txn, references);
    for (const tagId of tagIds) {
      await txn.runAsync(
        `DELETE FROM taggables
         WHERE tag_id = ? AND taggable_type = ? AND taggable_id = ?`,
        [tagId, type, ids[0]]
      );
    }
  });
  return getTagsForEntity(type, ids[0]);
}

export async function syncTags(type, entityId, tagReferences) {
  resolveType(type);
  const ids = normalizeIds([entityId], 'Entity ID');
  const references = assertIdentifiers(tagReferences, 'Tag references');
  const db = await getResultsDatabase();
  await db.withExclusiveTransactionAsync(async (txn) => {
    await assertEntitiesExist(txn, type, ids);
    const tagIds = await resolveRequestedTagIds(txn, references);
    await txn.runAsync(
      `DELETE FROM taggables WHERE taggable_type = ? AND taggable_id = ?`,
      [type, ids[0]]
    );
    const now = new Date().toISOString();
    for (const tagId of tagIds) {
      await txn.runAsync(
        `INSERT INTO taggables (tag_id, taggable_type, taggable_id, created_at)
         VALUES (?, ?, ?, ?)`,
        [tagId, type, ids[0], now]
      );
    }
  });
  return getTagsForEntity(type, ids[0]);
}

async function updateBulkAssignments(type, entityIds, tagReferences, operation) {
  resolveType(type);
  const ids = normalizeIds(entityIds, 'Entity IDs');
  const references = assertIdentifiers(tagReferences, 'Tag references');
  if (ids.length === 0) return 0;
  const db = await getResultsDatabase();
  let changes = 0;
  await db.withExclusiveTransactionAsync(async (txn) => {
    await assertEntitiesExist(txn, type, ids);
    const tagIds = await resolveRequestedTagIds(txn, references);
    const now = new Date().toISOString();
    for (const tagId of tagIds) {
      const batchSize = operation === 'attach'
        ? SQLITE_PARAMETER_BATCH_SIZE / 4
        : SQLITE_PARAMETER_BATCH_SIZE;
      for (let index = 0; index < ids.length; index += batchSize) {
        const batch = ids.slice(index, index + batchSize);
        const sql = operation === 'attach'
          ? `INSERT OR IGNORE INTO taggables
             (tag_id, taggable_type, taggable_id, created_at)
             VALUES ${batch.map(() => '(?, ?, ?, ?)').join(', ')}`
          : `DELETE FROM taggables WHERE tag_id = ? AND taggable_type = ?
             AND taggable_id IN (${batch.map(() => '?').join(', ')})`;
        const params = operation === 'attach'
          ? batch.flatMap((id) => [tagId, type, id, now])
          : [tagId, type, ...batch];
        const result = await txn.runAsync(sql, params);
        changes += Number(result?.changes ?? 0);
      }
    }
  });
  return changes;
}

export function attachTagsToEntities(type, entityIds, tagReferences) {
  return updateBulkAssignments(type, entityIds, tagReferences, 'attach');
}

export function detachTagsFromEntities(type, entityIds, tagReferences) {
  return updateBulkAssignments(type, entityIds, tagReferences, 'detach');
}

async function matchingEntityIds(type, tagReferences, requireAll) {
  const config = resolveType(type);
  const references = assertIdentifiers(tagReferences, 'Tag references');
  const db = await getResultsDatabase();
  const tagIds = await resolveRequestedTagIds(db, references);
  const activeClause = config.trashedColumn
    ? ` AND entities.${config.trashedColumn} IS NULL`
    : '';
  if (tagIds.length === 0) {
    const rows = await db.getAllAsync(
      `SELECT entities.${config.idColumn} AS id FROM ${config.table} AS entities
       WHERE 1 = 1${activeClause}`
    );
    return rows.map((row) => row.id);
  }
  const placeholders = tagIds.map(() => '?').join(', ');
  const having = requireAll ? 'HAVING COUNT(DISTINCT taggables.tag_id) = ?' : '';
  const params = requireAll
    ? [type, ...tagIds, tagIds.length]
    : [type, ...tagIds];
  const rows = await db.getAllAsync(
    `SELECT taggables.taggable_id AS id
     FROM taggables
     JOIN ${config.table} AS entities
       ON entities.${config.idColumn} = taggables.taggable_id
     WHERE taggables.taggable_type = ?
       AND taggables.tag_id IN (${placeholders})${activeClause}
     GROUP BY taggables.taggable_id ${having}`,
    params
  );
  return rows.map((row) => row.id);
}

export function entitiesWithAnyTags(type, tagReferences) {
  return matchingEntityIds(type, tagReferences, false);
}

export function entitiesWithAllTags(type, tagReferences) {
  return matchingEntityIds(type, tagReferences, true);
}

export async function deleteTaggableAssignmentsForEntity(db, type, entityId) {
  resolveType(type);
  if (typeof entityId !== 'string' || !entityId) {
    throw new Error('A taggable entity ID is required.');
  }
  return db.runAsync(
    `DELETE FROM taggables WHERE taggable_type = ? AND taggable_id = ?`,
    [type, entityId]
  );
}
