import { getResultsDatabase } from '@/features/results/database/results-database';
import { TAGS_TABLE_NAME } from '@/features/tags/database/tags-schema';

import {
  createTagNameKey,
  createTagSlug,
  normalizeTagAmount,
  normalizeTagColor,
  normalizeTagName,
  parseTagAmount,
} from '../utils/tag-validation';

function createTagId() {
  return `tag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function rowToTag(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    color: row.color ?? null,
    amount: parseTagAmount(row.amount),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    usageCount: Number(row.usage_count ?? 0),
  };
}

function rethrowConstraint(error, label) {
  if (/UNIQUE constraint failed/i.test(error?.message ?? '')) {
    throw new Error(`A tag named "${label}" already exists.`);
  }
  throw error;
}

export async function createTag({ name, color = null, amount = null } = {}) {
  const normalizedName = normalizeTagName(name);
  const id = createTagId();
  const slug = createTagSlug(normalizedName, id);
  const nameKey = createTagNameKey(normalizedName);
  const normalizedColor = normalizeTagColor(color);
  const normalizedAmount = normalizeTagAmount(amount);
  const timestamp = new Date().toISOString();
  const db = await getResultsDatabase();

  try {
    await db.runAsync(
      `INSERT INTO ${TAGS_TABLE_NAME}
        (id, name, slug, name_key, color, created_at, updated_at, amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        normalizedName,
        slug,
        nameKey,
        normalizedColor,
        timestamp,
        timestamp,
        normalizedAmount,
      ]
    );
  } catch (error) {
    rethrowConstraint(error, normalizedName);
  }

  return rowToTag({
    id,
    name: normalizedName,
    slug,
    color: normalizedColor,
    amount: normalizedAmount,
    created_at: timestamp,
    updated_at: timestamp,
  });
}

export async function getTags() {
  const db = await getResultsDatabase();
  const rows = await db.getAllAsync(
    `SELECT id, name, slug, color, created_at, updated_at, amount
     FROM ${TAGS_TABLE_NAME}
     ORDER BY name COLLATE NOCASE, id`
  );
  return rows.map(rowToTag);
}

export async function getTagsWithUsageCounts(taggableType = 'collection_item') {
  const db = await getResultsDatabase();
  const rows = await db.getAllAsync(
    `SELECT tags.id, tags.name, tags.slug, tags.color, tags.created_at, tags.updated_at,
       tags.amount,
       COUNT(DISTINCT taggables.taggable_id) AS usage_count
     FROM ${TAGS_TABLE_NAME} AS tags
     LEFT JOIN taggables
       ON taggables.tag_id = tags.id AND taggables.taggable_type = ?
     GROUP BY tags.id
     ORDER BY tags.name COLLATE NOCASE, tags.id`,
    [taggableType]
  );
  return rows.map(rowToTag);
}

export async function renameTag(tagId, name) {
  if (typeof tagId !== 'string' || !tagId.trim()) throw new Error('A tag ID is required.');
  const normalizedName = normalizeTagName(name);
  const nameKey = createTagNameKey(normalizedName);
  const slug = createTagSlug(normalizedName, tagId);
  const db = await getResultsDatabase();

  try {
    const result = await db.runAsync(
      `UPDATE ${TAGS_TABLE_NAME}
       SET name = ?, name_key = ?, slug = ?, updated_at = ?
       WHERE id = ?`,
      [normalizedName, nameKey, slug, new Date().toISOString(), tagId]
    );
    if (Number(result?.changes ?? 0) === 0) return null;
  } catch (error) {
    rethrowConstraint(error, normalizedName);
  }

  const row = await db.getFirstAsync(
    `SELECT id, name, slug, color, created_at, updated_at, amount
     FROM ${TAGS_TABLE_NAME} WHERE id = ?`,
    [tagId]
  );
  return row ? rowToTag(row) : null;
}

export async function updateTag(tagId, { name, color, amount } = {}) {
  if (typeof tagId !== 'string' || !tagId.trim()) throw new Error('A tag ID is required.');
  const normalizedName = normalizeTagName(name);
  const nameKey = createTagNameKey(normalizedName);
  const slug = createTagSlug(normalizedName, tagId);
  const normalizedColor = normalizeTagColor(color);
  const shouldUpdateAmount = amount !== undefined;
  const normalizedAmount = shouldUpdateAmount ? normalizeTagAmount(amount) : null;
  const db = await getResultsDatabase();
  let updated = false;

  try {
    await db.withExclusiveTransactionAsync(async (txn) => {
      const result = await txn.runAsync(
        `UPDATE ${TAGS_TABLE_NAME}
         SET name = ?, name_key = ?, slug = ?, color = ?,
           amount = CASE WHEN ? = 1 THEN ? ELSE amount END, updated_at = ?
         WHERE id = ?`,
        [
          normalizedName,
          nameKey,
          slug,
          normalizedColor,
          shouldUpdateAmount ? 1 : 0,
          normalizedAmount,
          new Date().toISOString(),
          tagId,
        ]
      );
      updated = Number(result?.changes ?? 0) > 0;
    });
  } catch (error) {
    rethrowConstraint(error, normalizedName);
  }
  if (!updated) return null;

  const row = await db.getFirstAsync(
    `SELECT id, name, slug, color, created_at, updated_at, amount
     FROM ${TAGS_TABLE_NAME} WHERE id = ?`,
    [tagId]
  );
  return row ? rowToTag(row) : null;
}

export async function updateTagColor(tagId, color) {
  if (typeof tagId !== 'string' || !tagId.trim()) throw new Error('A tag ID is required.');
  const normalizedColor = normalizeTagColor(color);
  const db = await getResultsDatabase();
  const result = await db.runAsync(
    `UPDATE ${TAGS_TABLE_NAME} SET color = ?, updated_at = ? WHERE id = ?`,
    [normalizedColor, new Date().toISOString(), tagId]
  );
  if (Number(result?.changes ?? 0) === 0) return null;

  const row = await db.getFirstAsync(
    `SELECT id, name, slug, color, created_at, updated_at, amount
     FROM ${TAGS_TABLE_NAME} WHERE id = ?`,
    [tagId]
  );
  return row ? rowToTag(row) : null;
}

export async function deleteTag(tagId) {
  if (typeof tagId !== 'string' || !tagId.trim()) throw new Error('A tag ID is required.');
  const db = await getResultsDatabase();
  const result = await db.runAsync(`DELETE FROM ${TAGS_TABLE_NAME} WHERE id = ?`, [tagId]);
  return Number(result?.changes ?? 0) > 0;
}
