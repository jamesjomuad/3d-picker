// Lightweight in-memory expo-sqlite mock for Results and Collection repository tests.
// It understands only the statements emitted by the shared database modules.

const RESULT_COLUMNS = [
  'id',
  'source_id',
  'game_code',
  'game_name',
  'draw_date',
  'slot',
  'numbers',
  'original_combination',
  'corrected_combination',
  'is_manually_corrected',
  'extra_numbers',
  'prize_amount',
  'currency',
  'winners_count',
  'winners_status',
  'server_time',
  'fetched_at',
  'updated_at',
  'record_json',
];

const COLLECTION_COLUMNS = [
  'id',
  'combination',
  'coordinates',
  'search_text',
  'added_at',
  'is_favorite',
  'created_at',
  'updated_at',
  'source_json',
];

const state = {
  rows: new Map(),
  metadata: new Map(),
  collectionRows: new Map(),
  collectionMetadata: new Map(),
  userVersion: 0,
  openedNames: [],
  activeTransactions: 0,
};

function snapshotState() {
  return {
    rows: new Map([...state.rows].map(([key, value]) => [key, { ...value }])),
    metadata: new Map(state.metadata),
    collectionRows: new Map(
      [...state.collectionRows].map(([key, value]) => [key, { ...value }])
    ),
    collectionMetadata: new Map(state.collectionMetadata),
    userVersion: state.userVersion,
  };
}

function restoreState(snapshot) {
  state.rows = snapshot.rows;
  state.metadata = snapshot.metadata;
  state.collectionRows = snapshot.collectionRows;
  state.collectionMetadata = snapshot.collectionMetadata;
  state.userVersion = snapshot.userVersion;
}

function matchLimit(params) {
  const value = params[params.length - 1];
  return Number.isFinite(value) && value > 0 ? value : Infinity;
}

function likeNeedle(value) {
  return String(value ?? '').replace(/^%|%$/g, '').toLowerCase();
}

function rowMatchesDigitSearch(row, sql, params, startIndex) {
  const markerIndex = sql.indexOf('/* digit-match */');
  if (markerIndex === -1) return { matches: true, nextIndex: startIndex };

  const expression = sql.slice(markerIndex);
  const termParts = expression.split('/* digit-term */').slice(1);
  if (termParts.length === 0) return { matches: false, nextIndex: startIndex };

  let index = startIndex;
  let matchesAnyTerm = false;
  const clausePattern =
    /length\(numbers\)\s*-\s*length\(replace\(numbers,\s*\?,\s*''\)\)\s*>=\s*\?/gi;

  for (const termPart of termParts) {
    const clauses = [...termPart.matchAll(clausePattern)];
    let matchesTerm = clauses.length > 0;
    for (const _clause of clauses) {
      const digit = String(params[index]);
      const required = Number(params[index + 1]);
      index += 2;
      const available = [...String(row.numbers ?? '')]
        .filter((value) => value === digit).length;
      if (!Number.isFinite(required) || available < required) matchesTerm = false;
    }
    if (matchesTerm) matchesAnyTerm = true;
  }

  return { matches: matchesAnyTerm, nextIndex: index };
}

function rowMatchesDayFilter(row, sql, params, startIndex) {
  const clause = sql.match(
    /\/\* day-filter \*\/\s*\(substr\(draw_date,\s*9,\s*2\)\s*IN\s*\(([^)]*)\)\)/i
  );
  if (!clause) return { matches: true, nextIndex: startIndex };

  const count = (clause[1].match(/\?/g) ?? []).length;
  const selectedDays = params.slice(startIndex, startIndex + count).map(String);
  const day = typeof row.draw_date === 'string' ? row.draw_date.slice(8, 10) : '';
  return {
    matches: selectedDays.includes(day),
    nextIndex: startIndex + count,
  };
}

function rowMatchesFilters(row, sql, params = []) {
  let index = 0;

  if (/draw_date = \?/i.test(sql)) {
    if (row.draw_date !== params[index]) return false;
    index += 1;
  }

  if (/draw_date >= \? AND draw_date < \?/i.test(sql)) {
    const start = params[index];
    const end = params[index + 1];
    index += 2;
    if (typeof row.draw_date !== 'string') return false;
    if (row.draw_date < start || row.draw_date >= end) return false;
  }

  const dayMatch = rowMatchesDayFilter(row, sql, params, index);
  if (!dayMatch.matches) return false;

  const digitMatch = rowMatchesDigitSearch(row, sql, params, dayMatch.nextIndex);
  return digitMatch.matches;
}

const database = {
  execAsync: jest.fn(),
  getFirstAsync: jest.fn(),
  getAllAsync: jest.fn(),
  prepareAsync: jest.fn(),
  runAsync: jest.fn(),
  withTransactionAsync: jest.fn(),
  withExclusiveTransactionAsync: jest.fn(),
};

const openDatabaseAsync = jest.fn();

function applyImplementations() {
  openDatabaseAsync.mockImplementation(async (name) => {
    state.openedNames.push(name);
    return database;
  });

  database.execAsync.mockImplementation(async (sql) => {
    const versionMatch = /PRAGMA user_version\s*=\s*(\d+)/i.exec(sql);
    if (versionMatch) state.userVersion = Number(versionMatch[1]);
    return [];
  });

  database.getFirstAsync.mockImplementation(async (sql, params = []) => {
    if (/PRAGMA user_version/i.test(sql)) {
      return { user_version: state.userVersion };
    }
    if (/SELECT \* FROM lotto_results WHERE id = \?/i.test(sql)) {
      const row = state.rows.get(params[0]);
      if (!row) return null;
      return Object.fromEntries(
        RESULT_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
      );
    }
    if (/SELECT record_json FROM lotto_results WHERE id = \?/i.test(sql)) {
      const row = state.rows.get(params[0]);
      return row ? { record_json: row.record_json } : null;
    }
    if (/SELECT COUNT\(\*\) AS count FROM lotto_results/i.test(sql)) {
      const rows = [...state.rows.values()].filter((row) => rowMatchesFilters(row, sql, params));
      return { count: rows.length };
    }

    if (/FROM collection_metadata WHERE key = \?/i.test(sql)) {
      const value = state.collectionMetadata.get(params[0]);
      return typeof value === 'string' ? { value } : null;
    }
    if (/SELECT COUNT\(\*\) AS count FROM collection_items/i.test(sql)) {
      return { count: state.collectionRows.size };
    }
    if (/COALESCE\(SUM\(CASE WHEN deleted_at IS NULL/i.test(sql)) {
      let total = 0;
      let favorites = 0;
      let trashed = 0;
      for (const row of state.collectionRows.values()) {
        if (row.deleted_at) {
          trashed += 1;
          continue;
        }
        total += 1;
        if (Number(row.is_favorite) === 1) favorites += 1;
      }
      return { total, favorites, trashed };
    }
    if (/SELECT COUNT\(\*\) AS total/i.test(sql)) {
      let favorites = 0;
      for (const row of state.collectionRows.values()) {
        if (Number(row.is_favorite) === 1) favorites += 1;
      }
      return { total: state.collectionRows.size, favorites };
    }
    if (/FROM collection_items WHERE id = \?/i.test(sql)) {
      const row = state.collectionRows.get(params[0]);
      return row ? { ...row } : null;
    }
    if (/FROM collection_items WHERE combination = \?/i.test(sql)) {
      const row = [...state.collectionRows.values()].find(
        (item) => item.combination === params[0]
      );
      return row ? { ...row } : null;
    }
    return null;
  });

  database.getAllAsync.mockImplementation(async (sql, params = []) => {
    if (/SELECT id, source_id, game_code, game_name, draw_date, slot, numbers, extra_numbers, prize_amount, currency, winners_count, winners_status, server_time, fetched_at, updated_at, record_json FROM lotto_results/i.test(sql)) {
      return [...state.rows.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => Object.fromEntries(
          RESULT_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
        ));
    }

    if (/SELECT key, value, updated_at FROM results_sync_metadata/i.test(sql)) {
      return [...state.metadata]
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([key, value]) => ({ key, value, updated_at: null }));
    }

    if (/SELECT key, value FROM results_sync_metadata/i.test(sql)) {
      return [...state.metadata].map(([key, value]) => ({ key, value }));
    }

    if (/SELECT DISTINCT substr\(draw_date, 1, 7\) AS month/i.test(sql)) {
      const months = [...new Set(
        [...state.rows.values()]
          .map((row) => row.draw_date)
          .filter((date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))
          .map((date) => date.slice(0, 7))
      )].sort().reverse();
      return months.map((month) => ({ month }));
    }

    if (/SELECT DISTINCT draw_date/i.test(sql)) {
      const dates = [...new Set(
        [...state.rows.values()]
          .filter((row) => rowMatchesFilters(row, sql, params))
          .map((row) => row.draw_date)
          .filter((date) => typeof date === 'string' && date.length > 0)
      )].sort().reverse();
      return dates.slice(0, matchLimit(params)).map((draw_date) => ({ draw_date }));
    }

    if (/SELECT id, numbers(?:, draw_date)? FROM lotto_results/i.test(sql)) {
      return [...state.rows.values()]
        .filter((row) => rowMatchesFilters(row, sql, params))
        .sort(
          (a, b) =>
            String(b.draw_date ?? '').localeCompare(String(a.draw_date ?? '')) ||
            String(b.id).localeCompare(String(a.id))
        )
        .map(({ id, numbers, draw_date: drawDate }) => ({ id, numbers, draw_date: drawDate }));
    }

    if (/SELECT \* FROM lotto_results/i.test(sql)) {
      const rows = [...state.rows.values()]
        .filter((row) => rowMatchesFilters(row, sql, params));

      rows.sort(
        (a, b) =>
          String(b.draw_date ?? '').localeCompare(String(a.draw_date ?? '')) ||
          String(b.id).localeCompare(String(a.id))
      );
      return rows.slice(0, matchLimit(params)).map((row) => Object.fromEntries(
        RESULT_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
      ));
    }

    if (/SELECT record_json FROM lotto_results/i.test(sql)) {
      const rows = [...state.rows.values()]
        .filter((row) => rowMatchesFilters(row, sql, params));

      rows.sort(
        (a, b) =>
          String(b.draw_date ?? '').localeCompare(String(a.draw_date ?? '')) ||
          String(b.id).localeCompare(String(a.id))
      );
      return rows.slice(0, matchLimit(params)).map(({ record_json }) => ({ record_json }));
    }

    if (/SELECT key, value, updated_at FROM collection_metadata/i.test(sql)) {
      return [...state.collectionMetadata]
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([key, value]) => ({ key, value, updated_at: null }));
    }

    if (/SELECT id, combination, coordinates, search_text, added_at, is_favorite, created_at, updated_at, source_json FROM collection_items/i.test(sql)) {
      return [...state.collectionRows.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => Object.fromEntries(
          COLLECTION_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
        ));
    }

    if (/FROM collection_items/i.test(sql)) {
      let rows = [...state.collectionRows.values()];

      if (/deleted_at IS NOT NULL/i.test(sql)) {
        rows = rows.filter((row) => Boolean(row.deleted_at));
      } else if (/deleted_at IS NULL/i.test(sql)) {
        rows = rows.filter((row) => !row.deleted_at);
      }

      if (/is_favorite = 1/i.test(sql)) {
        rows = rows.filter((row) => Number(row.is_favorite) === 1);
      }

      const likeClauses = [...sql.matchAll(/(combination|search_text) LIKE \?/gi)];
      let paramIndex = 0;
      for (const clause of likeClauses) {
        const field = clause[1] === 'combination' ? 'combination' : 'search_text';
        const needle = likeNeedle(params[paramIndex]);
        paramIndex += 1;
        rows = rows.filter((row) =>
          String(row[field] ?? '').toLowerCase().includes(needle)
        );
      }

      rows.sort(
        (a, b) =>
          String(b.added_at ?? '').localeCompare(String(a.added_at ?? '')) ||
          String(b.id).localeCompare(String(a.id))
      );
      return rows.map((row) => ({
        id: row.id,
        combination: row.combination,
        coordinates: row.coordinates,
        added_at: row.added_at,
        is_favorite: row.is_favorite,
        source_json: row.source_json,
        matched_result_id: row.matched_result_id ?? null,
        matched_draw_date: row.matched_draw_date ?? null,
        matched_game_code: row.matched_game_code ?? null,
        matched_at: row.matched_at ?? null,
        deleted_at: row.deleted_at ?? null,
      }));
    }

    return [];
  });

  database.prepareAsync.mockImplementation(async (sql) => ({
    executeAsync: jest.fn(async (params = []) => database.runAsync(sql, params)),
    finalizeAsync: jest.fn(async () => {}),
  }));

  database.runAsync.mockImplementation(async (sql, params = []) => {
    if (/INSERT INTO lotto_results/i.test(sql)) {
      const row = {};
      RESULT_COLUMNS.forEach((column, index) => {
        row[column] = params[index] ?? null;
      });
      state.rows.set(row.id, row);
      return { changes: 1 };
    }

    if (/UPDATE lotto_results/i.test(sql)) {
      const isCorrection = /SET corrected_combination = \?, is_manually_corrected = 1,/i.test(sql);
      const isRestore = /SET corrected_combination = NULL, is_manually_corrected = 0,/i.test(sql);
      if (isCorrection || isRestore) {
        const [corrected, numbers, updatedAt, id] = isRestore
          ? [null, ...params]
          : params;
        const existing = state.rows.get(id);
        if (!existing) return { changes: 0 };
        state.rows.set(id, {
          ...existing,
          corrected_combination: isRestore ? null : corrected,
          is_manually_corrected: isRestore ? 0 : 1,
          numbers,
          updated_at: updatedAt,
        });
        return { changes: 1 };
      }

      const id = params[params.length - 1];
      const existing = state.rows.get(id);
      if (!existing) return { changes: 0 };
      const updates = {};
      RESULT_COLUMNS.filter((column) => column !== 'id').forEach((column, index) => {
        updates[column] = params[index] ?? null;
      });
      state.rows.set(id, { ...existing, ...updates });
      return { changes: 1 };
    }

    if (/INSERT INTO results_sync_metadata/i.test(sql)) {
      state.metadata.set(params[0], params[1]);
      return { changes: 1 };
    }

    if (/INSERT INTO collection_metadata/i.test(sql)) {
      state.collectionMetadata.set(params[0], params[1]);
      return { changes: 1 };
    }

    if (/INSERT INTO collection_items/i.test(sql)) {
      const row = { deleted_at: null };
      COLLECTION_COLUMNS.forEach((column, index) => {
        row[column] = params[index] ?? null;
      });
      const existing = [...state.collectionRows.values()].find(
        (item) => item.combination === row.combination
      );
      if (existing && /DO NOTHING/i.test(sql)) return { changes: 0 };
      state.collectionRows.set(row.id, row);
      return { changes: 1 };
    }

    if (/UPDATE collection_items/i.test(sql)) {
      const isDigitReplacement =
        /SET combination = \?, search_text = \?, updated_at = \?/i.test(sql);
      if (isDigitReplacement) {
        const [digits, searchText, updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || existing.deleted_at) return { changes: 0 };
        if ([...state.collectionRows.values()].some((row) => row.id !== id && row.combination === digits)) {
          throw new Error('UNIQUE constraint failed: collection_items.combination');
        }
        state.collectionRows.set(id, {
          ...existing, combination: digits, search_text: searchText, updated_at: updatedAt,
        });
        return { changes: 1 };
      }

      const isMoveToToday =
        /SET added_at = \?, updated_at = \?\s+WHERE id = \? AND deleted_at IS NULL/i.test(sql);
      if (isMoveToToday) {
        const [addedAt, updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || existing.deleted_at) return { changes: 0 };
        state.collectionRows.set(id, { ...existing, added_at: addedAt, updated_at: updatedAt });
        return { changes: 1 };
      }

      const isSoftDeleteOne =
        /SET deleted_at = \?, updated_at = \?\s+WHERE id = \? AND deleted_at IS NULL/i.test(sql);
      if (isSoftDeleteOne) {
        const [deletedAt, updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || existing.deleted_at) return { changes: 0 };
        state.collectionRows.set(id, {
          ...existing,
          deleted_at: deletedAt,
          updated_at: updatedAt,
        });
        return { changes: 1 };
      }

      const isSoftDeleteAll =
        /SET deleted_at = \?, updated_at = \?\s+WHERE deleted_at IS NULL/i.test(sql);
      if (isSoftDeleteAll) {
        const [deletedAt, updatedAt] = params;
        let changed = 0;
        for (const [id, row] of state.collectionRows) {
          if (row.deleted_at) continue;
          state.collectionRows.set(id, {
            ...row,
            deleted_at: deletedAt,
            updated_at: updatedAt,
          });
          changed += 1;
        }
        return { changes: changed };
      }

      const isRestoreOne =
        /SET deleted_at = NULL, updated_at = \?\s+WHERE id = \? AND deleted_at IS NOT NULL/i.test(sql);
      if (isRestoreOne) {
        const [updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || !existing.deleted_at) return { changes: 0 };
        state.collectionRows.set(id, {
          ...existing,
          deleted_at: null,
          updated_at: updatedAt,
        });
        return { changes: 1 };
      }

      const isMatchUpdate = /SET matched_result_id = \?/i.test(sql);
      if (isMatchUpdate) {
        const [resultId, drawDate, gameCode, at, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing) return { changes: 0 };
        state.collectionRows.set(id, {
          ...existing,
          matched_result_id: resultId ?? null,
          matched_draw_date: drawDate ?? null,
          matched_game_code: gameCode ?? null,
          matched_at: at ?? null,
        });
        return { changes: 1 };
      }

      const isEdit = /SET combination = \?, coordinates = \?, search_text = \?, updated_at = \?/i.test(sql);
      if (isEdit) {
        const id = params[4];
        const existing = state.collectionRows.get(id);
        if (!existing) return { changes: 0 };
        const duplicate = [...state.collectionRows.values()].find(
          (item) => item.id !== id && item.combination === params[0]
        );
        if (duplicate) return { changes: 0 };
        state.collectionRows.set(id, {
          ...existing,
          combination: params[0],
          coordinates: params[1],
          search_text: params[2],
          updated_at: params[3],
        });
        return { changes: 1 };
      }

      const id = params[params.length - 1];
      const existing = state.collectionRows.get(id);
      if (!existing || existing.deleted_at) return { changes: 0 };
      state.collectionRows.set(id, {
        ...existing,
        is_favorite: params[0],
        updated_at: params[1],
      });
      return { changes: 1 };
    }

    if (/DELETE FROM collection_items WHERE id = \? AND deleted_at IS NOT NULL/i.test(sql)) {
      const row = state.collectionRows.get(params[0]);
      if (!row || row.deleted_at == null) return { changes: 0 };
      state.collectionRows.delete(params[0]);
      return { changes: 1 };
    }

    if (/DELETE FROM collection_items WHERE deleted_at IS NOT NULL\s*$/i.test(sql)) {
      const ids = [...state.collectionRows]
        .filter(([, row]) => row.deleted_at != null)
        .map(([id]) => id);
      for (const id of ids) state.collectionRows.delete(id);
      return { changes: ids.length };
    }

    if (/DELETE FROM lotto_results\s*$/i.test(sql)) {
      const count = state.rows.size;
      state.rows.clear();
      return { changes: count };
    }

    if (/DELETE FROM results_sync_metadata\s*$/i.test(sql)) {
      const count = state.metadata.size;
      state.metadata.clear();
      return { changes: count };
    }

    if (/DELETE FROM collection_metadata\s*$/i.test(sql)) {
      const count = state.collectionMetadata.size;
      state.collectionMetadata.clear();
      return { changes: count };
    }

    if (/DELETE FROM collection_items\s*$/i.test(sql)) {
      const count = state.collectionRows.size;
      state.collectionRows.clear();
      return { changes: count };
    }

    if (/DELETE FROM collection_items WHERE id = \?/i.test(sql)) {
      if (!state.collectionRows.has(params[0])) return { changes: 0 };
      state.collectionRows.delete(params[0]);
      return { changes: 1 };
    }

    return { changes: 0 };
  });

  database.withTransactionAsync.mockImplementation(async (callback) => {
    if (state.activeTransactions > 0) {
      throw new Error('cannot start a transaction within a transaction');
    }
    state.activeTransactions += 1;
    const before = snapshotState();
    try {
      return await callback();
    } catch (error) {
      restoreState(before);
      throw error;
    } finally {
      state.activeTransactions -= 1;
    }
  });

  database.withExclusiveTransactionAsync.mockImplementation(async (callback) => {
    const before = snapshotState();
    try {
      return await callback(database);
    } catch (error) {
      restoreState(before);
      throw error;
    }
  });
}

function reset() {
  state.rows.clear();
  state.metadata.clear();
  state.collectionRows.clear();
  state.collectionMetadata.clear();
  state.userVersion = 0;
  state.openedNames.length = 0;
  state.activeTransactions = 0;
  jest.resetAllMocks();
  applyImplementations();
}

applyImplementations();

module.exports = {
  openDatabaseAsync,
  __database: database,
  __dbState: state,
  __resetSqliteMock: reset,
};
