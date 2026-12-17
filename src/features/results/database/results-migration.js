import {
  LEGACY_RESULTS_TABLE_COLUMNS,
  RESULTS_V2_TABLE_COLUMNS,
  RESULT_CORRECTIONS_TABLE_COLUMNS,
} from './results-schema';

const WINNERS_STATUSES = new Set(['pending', 'final', 'unknown']);
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DIGITS_PATTERN = /^\d{3}$/;

function optionalText(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  return value.trim();
}

function normalizeDate(value) {
  const date = optionalText(value);
  if (!date || !DATE_PATTERN.test(date)) return null;
  const parsed = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === date
    ? date
    : null;
}

function normalizeTimestamp(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function normalizeDigits(value) {
  if (typeof value === 'string') return DIGITS_PATTERN.test(value) ? value : null;
  if (!Array.isArray(value) || value.length !== 3) return null;
  const digits = value.map(String).join('');
  return DIGITS_PATTERN.test(digits) ? digits : null;
}

function normalizeNumber(value, integer = false) {
  if (value === null || value === undefined || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) return null;
  return number;
}

function parseRecordJson(value) {
  if (typeof value !== 'string') return {};
  try {
    const record = JSON.parse(value);
    return record && typeof record === 'object' && !Array.isArray(record) ? record : {};
  } catch {
    return {};
  }
}

function legacyRowObject(row) {
  if (!Array.isArray(row)) return row;
  return Object.fromEntries(
    LEGACY_RESULTS_TABLE_COLUMNS.map((column, index) => [column, row[index]])
  );
}

/**
 * Maps one legacy row without making up required values. Unmappable records
 * remain in the untouched legacy table and can be recovered manually.
 */
export function normalizeLegacyResultRow(source) {
  const row = legacyRowObject(source);
  if (!row || typeof row !== 'object') return null;

  const json = parseRecordJson(row.record_json);
  const drawDate = normalizeDate(row.draw_date ?? json.drawDate);
  const slot = optionalText(row.slot)
    ?? optionalText(json.slot)
    ?? optionalText(json.drawNumber)
    ?? optionalText(row.game_code)
    ?? optionalText(json.gameCode)
    ?? optionalText(json.drawTime);
  const rawResult = normalizeDigits(row.original_combination)
    ?? normalizeDigits(json.result)
    ?? normalizeDigits(row.numbers);

  if (typeof row.id !== 'string' || row.id.length === 0 || !drawDate || !slot || !rawResult) {
    return null;
  }

  const draw = {
    id: row.id,
    drawDate,
    slot,
    result: rawResult,
    jackpot: normalizeNumber(row.prize_amount),
    totalWinners: normalizeNumber(row.winners_count, true),
    winnersStatus: WINNERS_STATUSES.has(row.winners_status) ? row.winners_status : null,
    fetchedAt: normalizeTimestamp(row.fetched_at),
    updatedAt: normalizeTimestamp(row.updated_at),
  };

  const correctedResult = Number(row.is_manually_corrected) === 1
    ? normalizeDigits(row.corrected_combination)
    : null;
  if (!correctedResult) return { draw, correction: null };

  const correctedAt = normalizeTimestamp(row.updated_at);
  if (!correctedAt) return null;

  return {
    draw,
    correction: {
      drawId: row.id,
      originalResult: rawResult,
      correctedResult,
      correctedAt,
    },
  };
}

function insertSql(table, columns) {
  return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
}

/**
 * Copies valid legacy draws and recoverable corrections inside the caller's
 * migration transaction, then checks row counts, uniqueness and FK integrity.
 */
export async function migrateLegacyResultsToV2(db) {
  const legacyRows = await db.getAllAsync(
    `SELECT ${LEGACY_RESULTS_TABLE_COLUMNS.join(', ')} FROM lotto_results ORDER BY id`
  );
  const draws = [];
  const corrections = [];
  const seenIds = new Set();

  for (const row of legacyRows ?? []) {
    const normalized = normalizeLegacyResultRow(row);
    if (!normalized) continue;
    if (seenIds.has(normalized.draw.id)) {
      throw new Error(`Duplicate legacy Results identity: ${normalized.draw.id}`);
    }
    seenIds.add(normalized.draw.id);
    draws.push(normalized.draw);
    if (normalized.correction) corrections.push(normalized.correction);
  }

  const insertDraw = insertSql('results_v2', RESULTS_V2_TABLE_COLUMNS);
  for (const draw of draws) {
    await db.runAsync(insertDraw, RESULTS_V2_TABLE_COLUMNS.map((column) => draw[column]));
  }

  const insertCorrection = insertSql('result_corrections', RESULT_CORRECTIONS_TABLE_COLUMNS)
    .replace('INSERT INTO', 'INSERT OR IGNORE INTO');
  for (const correction of corrections) {
    await db.runAsync(
      insertCorrection,
      RESULT_CORRECTIONS_TABLE_COLUMNS.map((column) => correction[column])
    );
  }

  const resultCount = await db.getFirstAsync('SELECT COUNT(*) AS count FROM results_v2');
  const distinctCount = await db.getFirstAsync(
    'SELECT COUNT(DISTINCT id) AS count FROM results_v2'
  );
  const correctionCount = await db.getFirstAsync(
    'SELECT COUNT(*) AS count FROM result_corrections'
  );
  const foreignKeyErrors = await db.getAllAsync('PRAGMA foreign_key_check(result_corrections)');

  if (
    Number(resultCount?.count) !== draws.length
    || Number(distinctCount?.count) !== draws.length
    || Number(correctionCount?.count) !== corrections.length
    || foreignKeyErrors.length > 0
  ) {
    throw new Error(
      `Results v2 migration verification failed (source ${legacyRows?.length ?? 0}, `
      + `expected ${draws.length}, stored ${resultCount?.count}, unique ${distinctCount?.count}, `
      + `corrections ${correctionCount?.count}/${corrections.length}).`
    );
  }

  const skippedCount = (legacyRows?.length ?? 0) - draws.length;
  if (skippedCount > 0) {
    console.warn(
      `Results v2 migration left ${skippedCount} unmappable legacy row(s) in lotto_results.`
    );
  }
}

/** Rebuilds corrections if a database has v2 draws but is missing that table. */
export async function migrateLegacyCorrectionsToV2(db) {
  const legacyRows = await db.getAllAsync(
    `SELECT ${LEGACY_RESULTS_TABLE_COLUMNS.join(', ')} FROM lotto_results ORDER BY id`
  );
  const resultRows = await db.getAllAsync('SELECT id FROM results_v2');
  const resultIds = new Set((resultRows ?? []).map((row) => row.id));

  const insertCorrection = insertSql('result_corrections', RESULT_CORRECTIONS_TABLE_COLUMNS)
    .replace('INSERT INTO', 'INSERT OR IGNORE INTO');
  for (const row of legacyRows ?? []) {
    const correction = normalizeLegacyResultRow(row)?.correction;
    if (!correction || !resultIds.has(correction.drawId)) continue;
    await db.runAsync(
      insertCorrection,
      RESULT_CORRECTIONS_TABLE_COLUMNS.map((column) => correction[column])
    );
  }

  const foreignKeyErrors = await db.getAllAsync('PRAGMA foreign_key_check(result_corrections)');
  if (foreignKeyErrors.length > 0) {
    throw new Error('Results correction recovery failed foreign-key verification.');
  }
}

/** Allows legacy-table removal only when every legacy identity exists in v2. */
export async function canDropLegacyResultsTable(db) {
  const legacyTables = await db.getAllAsync(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    ['lotto_results']
  );
  if (legacyTables.length === 0) return true;

  const legacyRows = await db.getAllAsync('SELECT id FROM lotto_results ORDER BY id');
  const activeRows = await db.getAllAsync('SELECT id FROM results_v2');
  const activeIds = new Set((activeRows ?? []).map((row) => row.id));
  const missingCount = (legacyRows ?? []).filter((row) => !activeIds.has(row.id)).length;
  if (missingCount === 0) return true;

  console.warn(
    `Keeping lotto_results: ${missingCount} legacy record(s) are missing from results_v2.`
  );
  return false;
}
