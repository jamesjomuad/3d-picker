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

const RESULTS_V2_COLUMNS = [
  'id',
  'drawDate',
  'slot',
  'result',
  'jackpot',
  'totalWinners',
  'winnersStatus',
  'fetchedAt',
  'updatedAt',
];

const CORRECTION_COLUMNS = [
  'drawId',
  'originalResult',
  'correctedResult',
  'correctedAt',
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
  'matched_result_id',
  'matched_draw_date',
  'matched_game_code',
  'matched_at',
  'matched_result_numbers',
  'match_is_read',
];

const TAG_COLUMNS = [
  'id',
  'name',
  'slug',
  'name_key',
  'color',
  'created_at',
  'updated_at',
  'amount',
];

const TAGGABLE_COLUMNS = [
  'tag_id',
  'taggable_type',
  'taggable_id',
  'created_at',
];

const state = {
  rows: new Map(),
  resultsV2: new Map(),
  corrections: new Map(),
  manualResults: new Set(),
  metadata: new Map(),
  collectionRows: new Map(),
  collectionMetadata: new Map(),
  tags: new Map(),
  taggables: new Map(),
  activityRows: new Map(),
  schemaObjects: new Set(),
  userVersion: 0,
  openedNames: [],
  activeTransactions: 0,
};

function getMatchedResultNumbers(row) {
  if (typeof row.matched_result_numbers === 'string') return row.matched_result_numbers;
  const result = state.resultsV2.get(row.matched_result_id);
  if (!result) return null;
  const correction = state.corrections.get(row.matched_result_id);
  return correction?.correctedResult ?? result.result ?? null;
}

function snapshotState() {
  return {
    rows: new Map([...state.rows].map(([key, value]) => [key, { ...value }])),
    resultsV2: new Map([...state.resultsV2].map(([key, value]) => [key, { ...value }])),
    corrections: new Map([...state.corrections].map(([key, value]) => [key, { ...value }])),
    manualResults: new Set(state.manualResults),
    metadata: new Map(state.metadata),
    collectionRows: new Map(
      [...state.collectionRows].map(([key, value]) => [key, { ...value }])
    ),
    collectionMetadata: new Map(state.collectionMetadata),
    tags: new Map([...state.tags].map(([key, value]) => [key, { ...value }])),
    taggables: new Map([...state.taggables].map(([key, value]) => [key, { ...value }])),
    activityRows: new Map(
      [...state.activityRows].map(([key, value]) => [key, { ...value }])
    ),
    schemaObjects: new Set(state.schemaObjects),
    userVersion: state.userVersion,
  };
}

function restoreState(snapshot) {
  state.rows = snapshot.rows;
  state.resultsV2 = snapshot.resultsV2;
  state.corrections = snapshot.corrections;
  state.manualResults = snapshot.manualResults;
  state.metadata = snapshot.metadata;
  state.collectionRows = snapshot.collectionRows;
  state.collectionMetadata = snapshot.collectionMetadata;
  state.tags = snapshot.tags;
  state.taggables = snapshot.taggables;
  state.activityRows = snapshot.activityRows;
  state.schemaObjects = snapshot.schemaObjects;
  state.userVersion = snapshot.userVersion;
}

function matchLimit(params, sql) {
  if (!/LIMIT\s*\?/i.test(sql)) return Infinity;
  const value = params[params.length - 1];
  return Number.isFinite(value) && value > 0 ? value : Infinity;
}

function activeResultRows() {
  return [...state.resultsV2.values()].map((row) => {
    const correction = state.corrections.get(row.id);
    return {
      ...row,
      correctionOriginalResult: correction?.originalResult ?? null,
      correctedResult: correction?.correctedResult ?? null,
      correctedAt: correction?.correctedAt ?? null,
      manualEntryId: state.manualResults.has(row.id) ? row.id : null,
    };
  });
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
  for (const termPart of termParts) {
    const clauses = [...termPart.matchAll(/>=\s*\?/g)];
    let matchesTerm = clauses.length > 0;
    for (const _clause of clauses) {
      const digit = String(params[index]);
      const required = Number(params[index + 1]);
      index += 2;
      const available = [...String(row.correctedResult ?? row.result ?? row.numbers ?? '')]
        .filter((value) => value === digit).length;
      if (!Number.isFinite(required) || available < required) matchesTerm = false;
    }
    if (matchesTerm) matchesAnyTerm = true;
  }

  return { matches: matchesAnyTerm, nextIndex: index };
}

function rowMatchesDayFilter(row, sql, params, startIndex) {
  const clause = sql.match(
    /\/\* day-filter \*\/\s*\(substr\([^,]+,\s*9,\s*2\)\s*IN\s*\(([^)]*)\)\)/i
  );
  if (!clause) return { matches: true, nextIndex: startIndex };

  const count = (clause[1].match(/\?/g) ?? []).length;
  const selectedDays = params.slice(startIndex, startIndex + count).map(String);
  const drawDate = row.drawDate ?? row.draw_date;
  const day = typeof drawDate === 'string' ? drawDate.slice(8, 10) : '';
  return {
    matches: selectedDays.includes(day),
    nextIndex: startIndex + count,
  };
}

function rowMatchesFilters(row, sql, params = []) {
  let index = 0;

  const dateList = sql.match(/(?:r\.)?drawDate IN\s*\(([^)]*)\)|draw_date IN\s*\(([^)]*)\)/i);
  if (dateList) {
    const placeholders = dateList[1] ?? dateList[2] ?? '';
    const count = (placeholders.match(/\?/g) ?? []).length;
    if (!params.slice(index, index + count).includes(row.drawDate ?? row.draw_date)) return false;
    index += count;
  }

  if (/(?:r\.)?drawDate = \?|draw_date = \?/i.test(sql)) {
    if ((row.drawDate ?? row.draw_date) !== params[index]) return false;
    index += 1;
  }

  const monthRanges = [...sql.matchAll(/(?:r\.)?drawDate >= \? AND (?:r\.)?drawDate < \?|draw_date >= \? AND draw_date < \?/gi)];
  if (monthRanges.length) {
    const drawDate = row.drawDate ?? row.draw_date;
    if (typeof drawDate !== 'string') return false;
    const matches = monthRanges.some((_, rangeIndex) => {
      const start = params[index + rangeIndex * 2];
      const end = params[index + rangeIndex * 2 + 1];
      return drawDate >= start && drawDate < end;
    });
    index += monthRanges.length * 2;
    if (!matches) return false;
  }

  const dayMatch = rowMatchesDayFilter(row, sql, params, index);
  if (!dayMatch.matches) return false;

  const digitMatch = rowMatchesDigitSearch(row, sql, params, dayMatch.nextIndex);
  if (!digitMatch.matches) return false;
  if (/\/\* before-date \*\/\s*(?:r\.)?drawDate < \?|draw_date < \?/i.test(sql)) {
    if ((row.drawDate ?? row.draw_date) >= params[digitMatch.nextIndex]) return false;
  }
  return true;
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
    if (/DROP TABLE IF EXISTS lotto_results/i.test(sql)) {
      state.schemaObjects.delete('lotto_results');
      state.schemaObjects.delete('idx_results_draw_date');
      state.schemaObjects.delete('idx_results_game_code');
      state.schemaObjects.delete('idx_results_slot');
      state.schemaObjects.delete('idx_results_source_id');
      state.rows.clear();
    }
    if (/ALTER TABLE tags ADD COLUMN amount REAL/i.test(sql)) {
      for (const [id, tag] of state.tags) {
        if (tag.amount === undefined) state.tags.set(id, { ...tag, amount: null });
      }
    }
    if (/ALTER TABLE collection_items ADD COLUMN match_is_read INTEGER NOT NULL DEFAULT 1/i.test(sql)) {
      for (const [id, row] of state.collectionRows) {
        if (row.match_is_read === undefined) {
          state.collectionRows.set(id, { ...row, match_is_read: 1 });
        }
      }
    }
    for (const match of sql.matchAll(
      /CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+([^\s(]+)/gi
    )) {
      state.schemaObjects.add(match[1]);
    }
    return [];
  });

  database.getFirstAsync.mockImplementation(async (sql, params = []) => {
    if (/PRAGMA user_version/i.test(sql)) {
      return { user_version: state.userVersion };
    }
    if (/SELECT r\.result, c\.correctedResult\s+FROM results_v2/i.test(sql)) {
      const row = state.resultsV2.get(params[0]);
      if (!row) return null;
      return {
        result: row.result,
        correctedResult: state.corrections.get(params[0])?.correctedResult ?? null,
      };
    }
    if (/SELECT r\.id, r\.drawDate, r\.slot, m\.drawId AS manualEntryId/i.test(sql)) {
      const rows = activeResultRows().filter((row) => rowMatchesFilters(row, sql, params));
      return rows.map(({ id, drawDate, slot, manualEntryId }) => ({
        id, drawDate, slot, manualEntryId,
      }));
    }
    if (/FROM results_v2 AS r/i.test(sql) && /WHERE r\.id = \?/i.test(sql)) {
      return activeResultRows().find((row) => row.id === params[0]) ?? null;
    }
    if (/SELECT COUNT\(DISTINCT id\) AS count FROM results_v2/i.test(sql)) {
      return { count: state.resultsV2.size };
    }
    if (/SELECT COUNT\(\*\) AS count FROM result_corrections/i.test(sql)) {
      return { count: state.corrections.size };
    }
    if (/SELECT COUNT\(\*\) AS count\s+FROM results_v2/i.test(sql)) {
      return {
        count: activeResultRows().filter((row) => rowMatchesFilters(row, sql, params)).length,
      };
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
    if (/FROM collection_items WHERE id = \? AND deleted_at IS NOT NULL/i.test(sql)) {
      const row = state.collectionRows.get(params[0]);
      return row && row.deleted_at ? { id: row.id } : null;
    }
    if (/FROM collection_items WHERE id = \?/i.test(sql)) {
      const row = state.collectionRows.get(params[0]);
      return row
        ? {
            ...row,
            matched_result_numbers: getMatchedResultNumbers(row),
            matched_result_time: state.resultsV2.get(row.matched_result_id)?.slot ?? null,
          }
        : null;
    }
    if (/FROM collection_items WHERE combination = \?/i.test(sql)) {
      const row = [...state.collectionRows.values()].find(
        (item) => item.combination === params[0]
      );
      return row
        ? {
            ...row,
            matched_result_numbers: getMatchedResultNumbers(row),
            matched_result_time: state.resultsV2.get(row.matched_result_id)?.slot ?? null,
          }
        : null;
    }
    if (/SELECT COUNT\(\*\) AS count FROM activity_logs/i.test(sql)) {
      let index = 0;
      let rows = [...state.activityRows.values()];
      if (/log_name = \?/i.test(sql)) {
        const value = params[index];
        index += 1;
        rows = rows.filter((row) => row.log_name === value);
      }
      if (/subject_type = \?/i.test(sql)) {
        const value = params[index];
        index += 1;
        rows = rows.filter((row) => row.subject_type === value);
      }
      if (/subject_id = \?/i.test(sql)) {
        const value = params[index];
        rows = rows.filter((row) => row.subject_id === value);
      }
      return { count: rows.length };
    }
    if (/FROM tags WHERE id = \?/i.test(sql)) {
      const row = state.tags.get(params[0]);
      return row ? { ...row } : null;
    }
    return null;
  });

  database.getAllAsync.mockImplementation(async (sql, params = []) => {
    if (/FROM sqlite_master/i.test(sql)) {
      return [...state.schemaObjects]
        .filter((name) => params.includes(name))
        .map((name) => ({ name }));
    }

    if (/FROM activity_logs/i.test(sql)) {
      return [...state.activityRows.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => ({ ...row }));
    }

    if (/PRAGMA foreign_key_check\(result_corrections\)/i.test(sql)) return [];

    if (/SELECT id, drawDate, slot, result, jackpot, totalWinners, winnersStatus, fetchedAt, updatedAt FROM results_v2/i.test(sql)) {
      return [...state.resultsV2.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => Object.fromEntries(
          RESULTS_V2_COLUMNS.map((column) => [column, row[column] ?? null])
        ));
    }

    if (/FROM lotto_results ORDER BY id/i.test(sql)) {
      return [...state.rows.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => Object.fromEntries(
          RESULT_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
        ));
    }

    if (/SELECT id FROM lotto_results ORDER BY id/i.test(sql)) {
      return [...state.rows.values()].map(({ id }) => ({ id }));
    }

    if (/FROM result_corrections/i.test(sql) && /ORDER BY drawId/i.test(sql)) {
      return [...state.corrections.values()]
        .sort((a, b) => String(a.drawId).localeCompare(String(b.drawId)))
        .map((row) => Object.fromEntries(
          CORRECTION_COLUMNS.map((column) => [column, row[column] ?? null])
        ));
    }

    if (/SELECT drawId FROM result_manual_entries/i.test(sql)) {
      return [...state.manualResults]
        .sort()
        .map((drawId) => ({ drawId }));
    }

    if (/SELECT r\.id, r\.drawDate, r\.slot, m\.drawId AS manualEntryId/i.test(sql)) {
      return activeResultRows()
        .filter((row) => params.includes(row.drawDate))
        .map((row) => ({
          id: row.id,
          drawDate: row.drawDate,
          slot: row.slot,
          manualEntryId: row.manualEntryId,
        }));
    }

    if (/FROM results_v2/i.test(sql)) {
      const rows = activeResultRows().filter((row) => rowMatchesFilters(row, sql, params));
      const sorted = rows.sort(
        (a, b) =>
          String((b.drawDate ?? '')).localeCompare(String(a.drawDate ?? ''))
          || String(b.id).localeCompare(String(a.id))
      );

      if (/SELECT DISTINCT substr\(r\.drawDate/i.test(sql)) {
        return [...new Set(sorted.map((row) => row.drawDate.slice(0, 7)))]
          .sort().reverse().map((month) => ({ month }));
      }

      if (/SELECT DISTINCT r\.drawDate AS draw_date/i.test(sql)) {
        return [...new Set(sorted.map((row) => row.drawDate))]
          .slice(0, matchLimit(params, sql))
          .map((draw_date) => ({ draw_date }));
      }

      if (/SELECT r\.drawDate AS draw_date/i.test(sql)) {
        return [...new Set(sorted.map((row) => row.drawDate))]
          .slice(0, matchLimit(params, sql))
          .map((draw_date) => ({ draw_date }));
      }

      if (/AS effectiveResult/i.test(sql)) {
        return sorted.map((row) => ({
          id: row.id,
          effectiveResult: row.correctedResult ?? row.result,
          draw_date: row.drawDate,
        }));
      }

      if (/COUNT\(\*\)/i.test(sql)) return [{ count: sorted.length }];
      if (/r\.\*/i.test(sql) || /SELECT \*/i.test(sql)) {
        return sorted
          .slice(0, matchLimit(params, sql))
          .map((row) => ({ ...row }));
      }

      const selectedColumns = sql.match(/^SELECT\s+(.+?)\s+FROM/i)?.[1]
        ?.split(',')
        .map((column) => column.trim().replace(/^r\./, ''));
      if (selectedColumns?.length) {
        return sorted
          .slice(0, matchLimit(params, sql))
          .map((row) => Object.fromEntries(
            selectedColumns.map((column) => [column, row[column] ?? null])
          ));
      }
    }

    if (/SELECT id, source_id, game_code, game_name, draw_date, slot, numbers, original_combination, corrected_combination, is_manually_corrected, extra_numbers, prize_amount, currency, winners_count, winners_status, server_time, fetched_at, updated_at, record_json FROM lotto_results/i.test(sql)) {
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
      return dates.slice(0, matchLimit(params, sql)).map((draw_date) => ({ draw_date }));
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
      return rows.slice(0, matchLimit(params, sql)).map((row) => Object.fromEntries(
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
      return rows.slice(0, matchLimit(params, sql)).map(({ record_json }) => ({ record_json }));
    }

    if (/SELECT key, value, updated_at FROM collection_metadata/i.test(sql)) {
      return [...state.collectionMetadata]
        .sort(([a], [b]) => String(a).localeCompare(String(b)))
        .map(([key, value]) => ({ key, value, updated_at: null }));
    }

    if (/FROM tags AS tags/i.test(sql)) {
      const type = params[0];
      return [...state.tags.values()]
        .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        .map((tag) => ({
          ...tag,
          usage_count: [...state.taggables.values()].filter(
            (row) => row.tag_id === tag.id && row.taggable_type === type
          ).length,
        }));
    }

    if (/FROM tags WHERE id IN/i.test(sql)) {
      const half = Math.floor(params.length / 2);
      const identifiers = new Set(params.slice(0, half).map((value) => String(value).toLowerCase()));
      return [...state.tags.values()]
        .filter((tag) =>
          identifiers.has(tag.id.toLowerCase()) ||
          identifiers.has(tag.slug.toLowerCase())
        )
        .map(({ id, slug }) => ({ id, slug }));
    }

    if (/FROM tags/i.test(sql)) {
      const tags = [...state.tags.values()];
      if (/WHERE id = \?/i.test(sql)) {
        return tags.filter((tag) => tag.id === params[0]);
      }
      if (/ORDER BY name COLLATE NOCASE/i.test(sql)) {
        tags.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      } else {
        tags.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      }
      if (/SELECT id, name, slug, color, created_at, updated_at, amount/i.test(sql)) {
        return tags.map(({ id, name, slug, color, created_at, updated_at, amount }) => ({
          id,
          name,
          slug,
          color,
          created_at,
          updated_at,
          amount: amount ?? null,
        }));
      }
      return tags.map((tag) => ({ ...tag }));
    }

    if (/FROM taggables\s+JOIN collection_items AS entities/i.test(sql)) {
      const type = params[0];
      const tagPlaceholders = sql.match(/taggables\.tag_id IN \(([^)]*)\)/i)?.[1] ?? '';
      const tagCount = (tagPlaceholders.match(/\?/g) ?? []).length;
      const tagIds = new Set(params.slice(1, tagCount + 1));
      const matching = new Map();
      for (const row of state.taggables.values()) {
        if (row.taggable_type !== type || !tagIds.has(row.tag_id)) continue;
        const entity = state.collectionRows.get(row.taggable_id);
        if (!entity || entity.deleted_at) continue;
        matching.set(row.taggable_id, (matching.get(row.taggable_id) ?? new Set()).add(row.tag_id));
      }
      const requireAll = /HAVING COUNT\(DISTINCT taggables\.tag_id\)/i.test(sql);
      return [...matching]
        .filter(([, values]) => !requireAll || values.size >= tagCount)
        .map(([id]) => ({ id }));
    }

    if (/FROM taggables\s+JOIN tags/i.test(sql)) {
      const type = params[0];
      let links = [...state.taggables.values()].filter((row) => row.taggable_type === type);
      if (/taggable_id = \?/i.test(sql)) {
        links = links.filter((row) => row.taggable_id === params[1]);
      } else if (/taggable_id IN \(/i.test(sql)) {
        const ids = new Set(params.slice(1));
        links = links.filter((row) => ids.has(row.taggable_id));
      }
      return links
        .map((link) => {
          const tag = state.tags.get(link.tag_id);
          return tag ? { ...tag, taggable_id: link.taggable_id } : null;
        })
        .filter(Boolean)
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }

    if (/SELECT \* FROM activity_logs/i.test(sql)) {
      let index = 0;
      let rows = [...state.activityRows.values()];
      if (/log_name = \?/i.test(sql)) {
        const value = params[index];
        index += 1;
        rows = rows.filter((row) => row.log_name === value);
      }
      if (/subject_type = \?/i.test(sql)) {
        const value = params[index];
        index += 1;
        rows = rows.filter((row) => row.subject_type === value);
      }
      if (/subject_id = \?/i.test(sql)) {
        const value = params[index];
        rows = rows.filter((row) => row.subject_id === value);
      }
      rows.sort(
        (a, b) =>
          String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')) ||
          String(b.id).localeCompare(String(a.id))
      );
      const limit = Number(params[params.length - 2]);
      const offset = Number(params[params.length - 1]);
      if (Number.isFinite(offset) && offset > 0) rows = rows.slice(offset);
      if (Number.isFinite(limit) && limit >= 0) rows = rows.slice(0, limit);
      return rows.map((row) => ({ ...row }));
    }

    if (/SELECT id AS id FROM collection_items WHERE id IN/i.test(sql)) {
      const ids = new Set(params);
      return [...state.collectionRows.values()]
        .filter((row) => ids.has(row.id) && (!/deleted_at IS NULL/i.test(sql) || !row.deleted_at))
        .map((row) => ({ id: row.id }));
    }

    if (/FROM collection_items AS entities/i.test(sql)) {
      return [...state.collectionRows.values()]
        .filter((row) => !row.deleted_at)
        .map((row) => ({ id: row.id }));
    }

    if (/FROM collection_items WHERE combination IN/i.test(sql)) {
      return [...state.collectionRows.values()]
        .filter((row) => params.includes(row.combination))
        .map((row) => Object.fromEntries(
          COLLECTION_COLUMNS.map((column) => [column, row[column] === undefined ? null : row[column]])
        ));
    }

    if (/SELECT id FROM collection_items WHERE deleted_at IS NOT NULL/i.test(sql)) {
      return [...state.collectionRows.values()]
        .filter((row) => Boolean(row.deleted_at))
        .map((row) => ({ id: row.id }));
    }

    if (/SELECT id, name, slug, name_key, color, created_at, updated_at, amount FROM tags/i.test(sql)) {
      return [...state.tags.values()]
        .sort((a, b) => String(a.id).localeCompare(String(b.id)))
        .map((row) => ({ ...row }));
    }

    if (/SELECT tag_id, taggable_type, taggable_id, created_at FROM taggables/i.test(sql)) {
      return [...state.taggables.values()].map((row) => ({ ...row }));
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

      if (/ORDER BY id(?:\s|$)/i.test(sql)) {
        rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      } else {
        rows.sort(
          (a, b) =>
            String(b.added_at ?? '').localeCompare(String(a.added_at ?? '')) ||
            String(b.id).localeCompare(String(a.id))
        );
      }
      return rows.map((row) => ({
        id: row.id,
        combination: row.combination,
        coordinates: row.coordinates,
        search_text: row.search_text,
        added_at: row.added_at,
        is_favorite: row.is_favorite,
        created_at: row.created_at,
        updated_at: row.updated_at,
        source_json: row.source_json,
        matched_result_id: row.matched_result_id ?? null,
        matched_draw_date: row.matched_draw_date ?? null,
        matched_game_code: row.matched_game_code ?? null,
        matched_at: row.matched_at ?? null,
        matched_result_numbers: getMatchedResultNumbers(row),
        match_is_read: row.match_is_read ?? 1,
        matched_result_time: state.resultsV2.get(row.matched_result_id)?.slot ?? null,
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
    if (/INSERT INTO activity_logs/i.test(sql)) {
      const columnsMatch = sql.match(/INSERT INTO activity_logs \(([^)]+)\)/i);
      const columns = columnsMatch
        ? columnsMatch[1].split(',').map((column) => column.trim())
        : ['id', 'log_name', 'event', 'description', 'subject_type', 'subject_id', 'properties', 'created_at'];
      for (let start = 0; start < params.length; start += columns.length) {
        const row = {};
        columns.forEach((column, position) => {
          row[column] = params[start + position];
        });
        state.activityRows.set(row.id, row);
      }
      return { changes: Math.floor(params.length / columns.length), lastInsertRowId: 0 };
    }
    if (/DELETE FROM activity_logs\s*$/i.test(sql)) {
      const changes = state.activityRows.size;
      state.activityRows.clear();
      return { changes };
    }
    if (/DELETE FROM activity_logs\s+WHERE subject_type = \? AND subject_id = \?/i.test(sql)) {
      let changes = 0;
      for (const [id, row] of [...state.activityRows]) {
        if (row.subject_type === params[0] && row.subject_id === params[1]) {
          state.activityRows.delete(id);
          changes += 1;
        }
      }
      return { changes };
    }
    if (/DELETE FROM activity_logs\s+WHERE subject_type = \? AND subject_id IN \(/i.test(sql)) {
      const ids = new Set(params.slice(1));
      let changes = 0;
      for (const [id, row] of [...state.activityRows]) {
        if (row.subject_type === params[0] && ids.has(row.subject_id)) {
          state.activityRows.delete(id);
          changes += 1;
        }
      }
      return { changes };
    }
    if (/DELETE FROM activity_logs\s+WHERE subject_type = \?\s*$/i.test(sql)) {
      let changes = 0;
      for (const [id, row] of [...state.activityRows]) {
        if (row.subject_type === params[0]) {
          state.activityRows.delete(id);
          changes += 1;
        }
      }
      return { changes };
    }
    if (/INSERT INTO results_v2/i.test(sql)) {
      const columns = sql.match(/INTO results_v2\s*\(([^)]*)\)/i)?.[1]
        ?.split(',')
        .map((column) => column.trim()) ?? RESULTS_V2_COLUMNS;
      const row = Object.fromEntries(columns.map((column, index) => [column, params[index] ?? null]));
      state.resultsV2.set(row.id, row);
      return { changes: 1 };
    }

    if (/UPDATE results_v2 SET fetchedAt = \? WHERE id = \?/i.test(sql)) {
      const [fetchedAt, id] = params;
      const existing = state.resultsV2.get(id);
      if (!existing) return { changes: 0 };
      state.resultsV2.set(id, { ...existing, fetchedAt });
      return { changes: 1 };
    }

    if (/UPDATE results_v2\s+SET drawDate = \?, slot = \?, result = \?, updatedAt = \?\s+WHERE id = \?/i.test(sql)) {
      const [drawDate, slot, result, updatedAt, id] = params;
      const existing = state.resultsV2.get(id);
      if (!existing) return { changes: 0 };
      state.resultsV2.set(id, { ...existing, drawDate, slot, result, updatedAt });
      return { changes: 1 };
    }

    if (/UPDATE results_v2 SET updatedAt = \? WHERE id = \?/i.test(sql)) {
      const [updatedAt, id] = params;
      const existing = state.resultsV2.get(id);
      if (!existing) return { changes: 0 };
      state.resultsV2.set(id, { ...existing, updatedAt });
      return { changes: 1 };
    }

    if (/UPDATE results_v2\s+SET drawDate = \?, slot = \?, result = \?/i.test(sql)) {
      const [drawDate, slot, result, jackpot, totalWinners, winnersStatus, fetchedAt, updatedAt, id] = params;
      const existing = state.resultsV2.get(id);
      if (!existing) return { changes: 0 };
      state.resultsV2.set(id, {
        ...existing,
        drawDate,
        slot,
        result,
        jackpot,
        totalWinners,
        winnersStatus,
        fetchedAt,
        updatedAt,
      });
      return { changes: 1 };
    }

    if (/INSERT(?: OR IGNORE)? INTO result_corrections/i.test(sql)) {
      const [drawId, originalResult, correctedResult, correctedAt] = params;
      const existing = state.corrections.get(drawId);
      state.corrections.set(drawId, {
        drawId,
        originalResult: existing?.originalResult ?? originalResult,
        correctedResult,
        correctedAt,
      });
      return { changes: 1 };
    }

    if (/INSERT INTO result_manual_entries/i.test(sql)) {
      state.manualResults.add(params[0]);
      return { changes: 1 };
    }

    if (/DELETE FROM result_manual_entries\s*$/i.test(sql)) {
      const count = state.manualResults.size;
      state.manualResults.clear();
      return { changes: count };
    }

    if (/DELETE FROM result_corrections WHERE drawId = \?/i.test(sql)) {
      const changed = state.corrections.delete(params[0]);
      return { changes: changed ? 1 : 0 };
    }

    if (/DELETE FROM results_v2 WHERE id = \?/i.test(sql)) {
      const id = params[0];
      const changed = state.resultsV2.delete(id);
      if (changed) {
        state.manualResults.delete(id);
        state.corrections.delete(id);
      }
      return { changes: changed ? 1 : 0 };
    }

    if (/DELETE FROM results_v2\s*$/i.test(sql)) {
      const count = state.resultsV2.size;
      state.resultsV2.clear();
      state.corrections.clear();
      state.manualResults.clear();
      return { changes: count };
    }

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

    if (/INSERT(?: OR IGNORE)? INTO tags/i.test(sql)) {
      const columns = sql.match(/INTO tags\s*\(([^)]*)\)/i)?.[1]
        ?.split(',')
        .map((column) => column.trim()) ?? TAG_COLUMNS;
      const row = Object.fromEntries(columns.map((column, index) => [column, params[index] ?? null]));
      row.amount ??= null;
      const duplicate = [...state.tags.values()].some((tag) =>
        tag.id === row.id ||
        tag.slug === row.slug ||
        tag.name_key === row.name_key
      );
      if (duplicate) {
        if (/OR IGNORE/i.test(sql)) return { changes: 0 };
        throw new Error('UNIQUE constraint failed: tags.name_key');
      }
      state.tags.set(row.id, row);
      return { changes: 1 };
    }

    if (/UPDATE tags\s+SET name = \?, name_key = \?, slug = \?, color = \?,\s+amount = CASE WHEN \? = 1 THEN \? ELSE amount END, updated_at = \?/i.test(sql)) {
      const [name, nameKey, slug, color, shouldUpdateAmount, amount, updatedAt, id] = params;
      const existing = state.tags.get(id);
      if (!existing) return { changes: 0 };
      const duplicate = [...state.tags.values()].some((tag) =>
        tag.id !== id && (tag.slug === slug || tag.name_key === nameKey)
      );
      if (duplicate) throw new Error('UNIQUE constraint failed: tags.name_key');
      state.tags.set(id, {
        ...existing,
        name,
        name_key: nameKey,
        slug,
        color,
        amount: shouldUpdateAmount ? amount : existing.amount ?? null,
        updated_at: updatedAt,
      });
      return { changes: 1 };
    }

    if (/UPDATE tags\s+SET name = \?, name_key = \?, slug = \?, updated_at = \?/i.test(sql)) {
      const [name, nameKey, slug, updatedAt, id] = params;
      const existing = state.tags.get(id);
      if (!existing) return { changes: 0 };
      const duplicate = [...state.tags.values()].some((tag) =>
        tag.id !== id && (tag.slug === slug || tag.name_key === nameKey)
      );
      if (duplicate) throw new Error('UNIQUE constraint failed: tags.name_key');
      state.tags.set(id, { ...existing, name, name_key: nameKey, slug, updated_at: updatedAt });
      return { changes: 1 };
    }

    if (/UPDATE tags SET color = \?, updated_at = \? WHERE id = \?/i.test(sql)) {
      const [color, updatedAt, id] = params;
      const existing = state.tags.get(id);
      if (!existing) return { changes: 0 };
      state.tags.set(id, { ...existing, color, updated_at: updatedAt });
      return { changes: 1 };
    }

    if (/DELETE FROM tags WHERE id = \?/i.test(sql)) {
      const id = params[0];
      if (!state.tags.has(id)) return { changes: 0 };
      state.tags.delete(id);
      for (const [key, row] of state.taggables) {
        if (row.tag_id === id) state.taggables.delete(key);
      }
      return { changes: 1 };
    }

    if (/DELETE FROM tags\s*$/i.test(sql)) {
      const count = state.tags.size;
      state.tags.clear();
      state.taggables.clear();
      return { changes: count };
    }

    if (/INSERT(?: OR IGNORE)? INTO taggables/i.test(sql)) {
      const columns = sql.match(/INTO taggables\s*\(([^)]*)\)/i)?.[1]
        ?.split(',')
        .map((column) => column.trim()) ?? TAGGABLE_COLUMNS;
      let changes = 0;
      for (let offset = 0; offset < params.length; offset += columns.length) {
        const row = Object.fromEntries(columns.map((column, index) => [column, params[offset + index] ?? null]));
        if (!state.tags.has(row.tag_id)) {
          throw new Error('FOREIGN KEY constraint failed');
        }
        const key = `${row.tag_id}\u0000${row.taggable_type}\u0000${row.taggable_id}`;
        if (state.taggables.has(key)) {
          if (/OR IGNORE/i.test(sql)) continue;
          throw new Error('UNIQUE constraint failed: taggables');
        }
        state.taggables.set(key, row);
        changes += 1;
      }
      return { changes };
    }

    if (/DELETE FROM taggables\s+WHERE tag_id = \? AND taggable_type = \?\s+AND taggable_id IN/i.test(sql)) {
      const [tagId, type, ...ids] = params;
      let changes = 0;
      for (const id of ids) {
        if (state.taggables.delete(`${tagId}\u0000${type}\u0000${id}`)) changes += 1;
      }
      return { changes };
    }

    if (/DELETE FROM taggables\s+WHERE tag_id = \? AND taggable_type = \? AND taggable_id = \?/i.test(sql)) {
      const key = `${params[0]}\u0000${params[1]}\u0000${params[2]}`;
      const changed = state.taggables.delete(key);
      return { changes: changed ? 1 : 0 };
    }

    if (/DELETE FROM taggables\s+WHERE taggable_type = \? AND taggable_id = \?/i.test(sql)) {
      const [type, id] = params;
      let changes = 0;
      for (const [key, row] of state.taggables) {
        if (row.taggable_type === type && row.taggable_id === id) {
          state.taggables.delete(key);
          changes += 1;
        }
      }
      return { changes };
    }

    if (/DELETE FROM taggables\s+WHERE taggable_type = \?/i.test(sql)) {
      const type = params[0];
      let changes = 0;
      for (const [key, row] of state.taggables) {
        if (row.taggable_type === type) {
          state.taggables.delete(key);
          changes += 1;
        }
      }
      return { changes };
    }

    if (/DELETE FROM taggables\s*$/i.test(sql)) {
      const count = state.taggables.size;
      state.taggables.clear();
      return { changes: count };
    }

    if (/INSERT INTO collection_items/i.test(sql)) {
      const row = { deleted_at: null };
      COLLECTION_COLUMNS.forEach((column, index) => {
        row[column] = params[index] ?? null;
      });
      row.match_is_read ??= 1;
      const existing = [...state.collectionRows.values()].find(
        (item) => item.combination === row.combination
      );
      if (existing && /DO NOTHING/i.test(sql)) return { changes: 0 };
      state.collectionRows.set(row.id, row);
      return { changes: 1 };
    }

    if (/UPDATE collection_items/i.test(sql)) {
      const isDigitReplacement =
        /SET combination = \?, coordinates = \?, search_text = \?, updated_at = \?/i.test(sql);
      if (isDigitReplacement) {
        const [digits, coordinates, searchText, updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || existing.deleted_at) return { changes: 0 };
        if ([...state.collectionRows.values()].some((row) => row.id !== id && row.combination === digits)) {
          if (/NOT EXISTS/i.test(sql)) return { changes: 0 };
          throw new Error('UNIQUE constraint failed: collection_items.combination');
        }
        state.collectionRows.set(id, {
          ...existing,
          combination: digits,
          coordinates,
          search_text: searchText,
          updated_at: updatedAt,
          ...(/matched_result_id = NULL/i.test(sql)
            ? {
                matched_result_id: null,
                matched_draw_date: null,
                matched_game_code: null,
                matched_at: null,
                matched_result_numbers: null,
                match_is_read: 1,
              }
            : {}),
        });
        return { changes: 1 };
      }

      const isBulkDigitReplacement =
        /SET combination = \?, search_text = \?, updated_at = \?/i.test(sql);
      if (isBulkDigitReplacement) {
        const [digits, searchText, updatedAt, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing || existing.deleted_at) return { changes: 0 };
        if ([...state.collectionRows.values()].some((row) => row.id !== id && row.combination === digits)) {
          throw new Error('UNIQUE constraint failed: collection_items.combination');
        }
        state.collectionRows.set(id, {
          ...existing,
          combination: digits,
          search_text: searchText,
          updated_at: updatedAt,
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
        const [resultId, drawDate, gameCode, at, resultNumbers, matchIsRead, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing) return { changes: 0 };
        state.collectionRows.set(id, {
          ...existing,
          matched_result_id: resultId ?? null,
          matched_draw_date: drawDate ?? null,
          matched_game_code: gameCode ?? null,
          matched_at: at ?? null,
          matched_result_numbers: resultNumbers ?? null,
          match_is_read: matchIsRead == null ? (existing.match_is_read ?? 1) : matchIsRead,
        });
        return { changes: 1 };
      }

      const isMarkCollectionMatchesRead =
        /SET match_is_read = 1\s+WHERE deleted_at IS NULL AND matched_result_id IS NOT NULL AND match_is_read = 0/i.test(sql);
      if (isMarkCollectionMatchesRead) {
        let changes = 0;
        for (const [id, row] of state.collectionRows) {
          if (row.deleted_at || !row.matched_result_id || Number(row.match_is_read ?? 1) !== 0) continue;
          state.collectionRows.set(id, { ...row, match_is_read: 1 });
          changes += 1;
        }
        return { changes };
      }

      const isSetCollectionMatchReadStatus =
        /SET match_is_read = \? WHERE id = \?/i.test(sql);
      if (isSetCollectionMatchReadStatus) {
        const [matchIsRead, id] = params;
        const existing = state.collectionRows.get(id);
        if (!existing) return { changes: 0 };
        state.collectionRows.set(id, { ...existing, match_is_read: matchIsRead });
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
  state.resultsV2.clear();
  state.corrections.clear();
  state.metadata.clear();
  state.collectionRows.clear();
  state.collectionMetadata.clear();
  state.tags.clear();
  state.taggables.clear();
  state.activityRows.clear();
  state.schemaObjects.clear();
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
