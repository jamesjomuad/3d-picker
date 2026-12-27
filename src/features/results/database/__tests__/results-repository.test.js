import { __database, __dbState, __resetSqliteMock } from '../../../../../test/expo-sqlite-mock';

import {
  getCollectionSnapshot,
  getAllCollectionEntries,
  resetCollectionMigrationForTests,
  saveCollectionEntries,
} from '@/features/collection/database/collection-repository';
import {
  addManualResult,
  applyResultCorrection,
  deleteManualResult,
  getDrawDates,
  getDrawMonths,
  getMatchingResultIds,
  getRecordCount,
  getResultById,
  getResultsPage,
  getResultsSnapshot,
  getSumFilteredPage,
  getStorageIdentity,
  getSyncMetadata,
  importLegacyCacheIfEmpty,
  persistSyncResult,
  restoreOriginalResult,
  searchResults,
  setDisplayLimit,
  updateManualResult,
  upsertRecords,
} from '../results-repository';
import {
  getResultsDatabase,
  resetResultsDatabaseForTests,
} from '../results-database';
import { RESULTS_METADATA_KEYS } from '../results-schema';

jest.mock('@/services/lottery-storage', () => ({
  loadDrawResults: jest.fn(async () => ({ records: [] })),
}));

const { loadDrawResults } = jest.requireMock('@/services/lottery-storage');

function makeRecord(overrides = {}) {
  return {
    id: 'v2-source-1001',
    sourceId: '1001',
    gameCode: '3d_lotto_2pm',
    gameName: '3D Lotto 2PM',
    drawDate: '2026-11-27',
    drawTime: '14:00:00',
    slot: '2PM',
    result: ['0', '3', '7'],
    lottery: '3DL',
    drawNumber: '2PM',
    jackpot: '150000',
    currency: 'PHP',
    totalWinners: 4,
    winnersStatus: 'final',
    provisional: false,
    lastVerifiedAt: '2026-11-27T06:30:00.000Z',
    lastSuccessfulCaptureAt: '2026-11-27T06:30:00.000Z',
    collectedAt: '2026-11-27T06:30:00.000Z',
    serverTime: '2026-11-27T06:30:00.000Z',
    fetchedAt: '2026-11-27T06:30:00.000Z',
    sources: ['latest'],
    conflict: false,
    conflictSnapshots: [],
    timezone: 'Asia/Manila',
    ...overrides,
  };
}

function resultWrites() {
  return __database.runAsync.mock.calls
    .filter(([sql]) =>
      sql.includes('INSERT INTO results_v2') || sql.includes('UPDATE results_v2'))
    .map(([sql, params]) => ({
      operation: sql.includes('INSERT INTO results_v2') ? 'insert' : 'update',
      drawDate: sql.includes('INSERT INTO results_v2')
        ? params[1]
        : sql.includes('SET drawDate =') ? params[0] : null,
    }));
}

function legacyRecordRow(overrides = {}) {
  return {
    id: 'legacy-id',
    source_id: 'legacy-source',
    game_code: '3d_lotto_2pm',
    game_name: '3D Lotto 2PM',
    draw_date: '2026-11-27',
    slot: '2PM',
    numbers: '007',
    original_combination: '037',
    corrected_combination: '007',
    is_manually_corrected: 1,
    extra_numbers: null,
    prize_amount: '150000',
    currency: 'PHP',
    winners_count: '4',
    winners_status: 'final',
    server_time: '2026-11-27T06:30:00.000Z',
    fetched_at: '2026-11-27T06:30:00.000Z',
    updated_at: '2026-11-27T06:45:00.000Z',
    record_json: JSON.stringify({ result: ['0', '3', '7'], slot: '2PM' }),
    ...overrides,
  };
}

beforeEach(() => {
  __resetSqliteMock();
  resetResultsDatabaseForTests();
  resetCollectionMigrationForTests();
  loadDrawResults.mockReset();
  loadDrawResults.mockResolvedValue({ records: [] });
});

describe('results database initialization', () => {
  it('creates tables, indexes and a schema version once', async () => {
    const db = await getResultsDatabase();
    expect(db).toBe(__database);

    const sql = __database.execAsync.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS lotto_results');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS results_sync_metadata');
    expect(sql).toContain('idx_results_draw_date');
    expect(sql).toContain('idx_results_game_code');
    expect(sql).toContain('idx_results_slot');
    expect(sql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS idx_results_source_id');
    expect(__dbState.userVersion).toBe(14);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS results_v2');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS result_corrections');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS result_manual_entries');
    expect(sql).toContain('idx_results_v2_date');
    expect(sql).toContain('ALTER TABLE lotto_results ADD COLUMN original_combination TEXT');
    expect(sql).toContain('ALTER TABLE lotto_results ADD COLUMN corrected_combination TEXT');
    expect(sql).toContain('ALTER TABLE lotto_results ADD COLUMN is_manually_corrected INTEGER NOT NULL DEFAULT 0');
    expect(sql).toContain('UPDATE lotto_results SET original_combination = numbers WHERE original_combination IS NULL');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS collection_items');
    expect(sql).toContain('idx_collection_favorite_added_at');
    expect(sql).toContain('ALTER TABLE collection_items ADD COLUMN source_json TEXT');
    expect(sql).toContain('ALTER TABLE collection_items ADD COLUMN matched_result_id TEXT');
    expect(sql).toContain('DROP TABLE IF EXISTS lotto_results');
    expect(__dbState.schemaObjects.has('lotto_results')).toBe(false);
    expect(__dbState.rows.size).toBe(0);

    await getResultsDatabase();
    expect(__dbState.openedNames).toHaveLength(1);
  });

  it('does not downgrade a newer schema', async () => {
    __dbState.userVersion = 99;
    await getResultsDatabase();

    const sql = __database.execAsync.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).not.toContain('CREATE TABLE IF NOT EXISTS lotto_results');
    expect(sql).not.toContain('CREATE TABLE IF NOT EXISTS results_v2');
    expect(__dbState.userVersion).toBe(99);
  });

  it('repairs a version 9 database from legacy rows before dropping the old table', async () => {
    __dbState.userVersion = 9;
    __dbState.schemaObjects.add('lotto_results');
    const source = legacyRecordRow();
    __dbState.rows.set(source.id, source);

    await getResultsDatabase();

    expect(__dbState.resultsV2.get(source.id)).toMatchObject({
      id: source.id,
      result: '037',
    });
    expect(__dbState.corrections.get(source.id)).toMatchObject({
      drawId: source.id,
      correctedResult: '007',
    });
    expect(__dbState.rows.has(source.id)).toBe(false);
    expect(__dbState.schemaObjects.has('lotto_results')).toBe(false);
    expect(__dbState.userVersion).toBe(14);
  });

  it('keeps the legacy table when any record is not present in the v2 table', async () => {
    __dbState.userVersion = 9;
    __dbState.schemaObjects.add('lotto_results');
    const source = legacyRecordRow({ draw_date: 'invalid-date' });
    __dbState.rows.set(source.id, source);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await getResultsDatabase();

    expect(__dbState.rows.get(source.id)).toEqual(source);
    expect(__dbState.schemaObjects.has('lotto_results')).toBe(true);
    expect(__dbState.userVersion).toBe(9);
    expect(warning).toHaveBeenCalledWith(
      expect.stringContaining('legacy record(s) are missing from results_v2')
    );
    warning.mockRestore();
  });

  it('rolls back legacy-table removal if the schema migration fails', async () => {
    __dbState.userVersion = 9;
    __dbState.schemaObjects.add('lotto_results');
    __dbState.schemaObjects.add('results_v2');
    __dbState.schemaObjects.add('result_corrections');
    __dbState.schemaObjects.add('idx_results_v2_date');
    __dbState.schemaObjects.add('idx_results_v2_slot');
    const source = legacyRecordRow();
    __dbState.rows.set(source.id, source);
    __dbState.resultsV2.set(source.id, {
      id: source.id,
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '037',
      jackpot: 150000,
      totalWinners: 4,
      winnersStatus: 'final',
      fetchedAt: source.fetched_at,
      updatedAt: source.updated_at,
    });

    const originalExecAsync = __database.execAsync.getMockImplementation();
    __database.execAsync.mockImplementation(async (sql) => {
      if (/DROP TABLE IF EXISTS lotto_results/i.test(sql)) {
        throw new Error('schema migration failed');
      }
      return originalExecAsync(sql);
    });

    await expect(getResultsDatabase()).rejects.toThrow('schema migration failed');
    expect(__dbState.rows.get(source.id)).toEqual(source);
    expect(__dbState.schemaObjects.has('lotto_results')).toBe(true);
    expect(__dbState.userVersion).toBe(9);
  });

  it('repairs tag tables when an existing database already has schema version 7', async () => {
    __dbState.userVersion = 7;

    await getResultsDatabase();

    const sql = __database.execAsync.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS tags');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS taggables');
    expect(__dbState.userVersion).toBe(14);
  });

  it('adds an empty Amount value to existing tags during schema migration', async () => {
    __dbState.userVersion = 13;
    __dbState.tags.set('legacy-tag', {
      id: 'legacy-tag',
      name: 'Legacy',
      slug: 'legacy',
      name_key: 'legacy',
      color: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    });

    await getResultsDatabase();

    expect(__dbState.tags.get('legacy-tag').amount).toBeNull();
    expect(__dbState.userVersion).toBe(14);
    expect(__database.execAsync.mock.calls.map(([statement]) => statement).join('\n'))
      .toContain('ALTER TABLE tags ADD COLUMN amount REAL');
  });

  it('copies valid legacy rows and recoverable corrections without changing legacy data', async () => {
    __dbState.userVersion = 8;
    __dbState.schemaObjects.add('lotto_results');
    const source = legacyRecordRow({
      slot: null,
      record_json: JSON.stringify({ result: ['0', '3', '7'] }),
    });
    const pending = legacyRecordRow({
      id: 'legacy-pending',
      source_id: 'legacy-pending',
      numbers: '',
      original_combination: '',
      corrected_combination: null,
      is_manually_corrected: 0,
      record_json: JSON.stringify({ result: [] }),
    });
    __dbState.rows.set(source.id, source);
    __dbState.rows.set(pending.id, pending);
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await getResultsDatabase();

    expect(__dbState.resultsV2.get(source.id)).toEqual({
      id: source.id,
      drawDate: '2026-11-27',
      slot: '3d_lotto_2pm',
      result: '037',
      jackpot: 150000,
      totalWinners: 4,
      winnersStatus: 'final',
      fetchedAt: '2026-11-27T06:30:00.000Z',
      updatedAt: '2026-11-27T06:45:00.000Z',
    });
    expect(__dbState.corrections.get(source.id)).toEqual({
      drawId: source.id,
      originalResult: '037',
      correctedResult: '007',
      correctedAt: '2026-11-27T06:45:00.000Z',
    });
    await expect(getResultById(source.id)).resolves.toMatchObject({
      slot: '3d_lotto_2pm',
      gameCode: '3d_lotto_2pm',
    });
    expect(__dbState.rows.get(source.id)).toEqual(source);
    expect(__dbState.rows.get(pending.id)).toEqual(pending);
    expect(__dbState.resultsV2.has(pending.id)).toBe(false);
    expect(__dbState.userVersion).toBe(9);
    expect(warning).toHaveBeenCalled();
  });

  it('rolls back copied rows and leaves the version unchanged when migration is interrupted', async () => {
    __dbState.userVersion = 8;
    __dbState.schemaObjects.add('lotto_results');
    const source = legacyRecordRow();
    __dbState.rows.set(source.id, source);
    const runImplementation = __database.runAsync.getMockImplementation();
    __database.runAsync.mockImplementationOnce(async (sql, params) => {
      if (sql.includes('INSERT INTO results_v2')) throw new Error('simulated interruption');
      return runImplementation(sql, params);
    });

    await expect(getResultsDatabase()).rejects.toThrow('simulated interruption');

    expect(__dbState.resultsV2.size).toBe(0);
    expect(__dbState.corrections.size).toBe(0);
    expect(__dbState.rows.get(source.id)).toEqual(source);
    expect(__dbState.userVersion).toBe(8);

    await getResultsDatabase();
    expect(__dbState.resultsV2.size).toBe(1);
    expect(__dbState.schemaObjects.has('lotto_results')).toBe(false);
    expect(__dbState.rows.size).toBe(0);
    expect(__dbState.userVersion).toBe(14);
  });
});

describe('manual Results repository operations', () => {
  it.each(['2PM', '5PM', '9PM'])('adds a final manual %s result with leading zeros', async (slot) => {
    const record = await addManualResult({
      drawDate: '2026-11-27',
      slot,
      result: '007',
    });

    expect(record).toMatchObject({
      drawDate: '2026-11-27',
      slot,
      result: ['0', '0', '7'],
      jackpot: null,
      totalWinners: null,
      winnersStatus: 'final',
      fetchedAt: null,
      isManuallyEntered: true,
      isManuallyCorrected: false,
    });
    expect(record.id).toMatch(/^v2-manual-/);
    expect(record.updatedAt).toEqual(expect.any(String));
    expect(__dbState.manualResults.has(record.id)).toBe(true);
    await expect(getResultById(record.id)).resolves.toMatchObject({
      result: ['0', '0', '7'],
      isManuallyEntered: true,
    });
  });

  it('rejects invalid input and a duplicate draw in the SQLite transaction', async () => {
    await expect(addManualResult({
      drawDate: '2026-02-30',
      slot: '2PM',
      result: '123',
    })).rejects.toMatchObject({ code: 'INVALID_MANUAL_RESULT' });

    const existing = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });
    await expect(addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '321',
    })).rejects.toMatchObject({
      code: 'DRAW_EXISTS',
      record: expect.objectContaining({ id: existing.id }),
    });
    expect(await getRecordCount()).toBe(1);
  });

  it('keeps a manual draw unchanged when a matching API draw arrives', async () => {
    const manual = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });

    const stats = await persistSyncResult({
      records: [makeRecord({
        sourceId: 'api-arrived-later',
        id: 'v2-source-api-arrived-later',
        result: ['9', '8', '7'],
      })],
      metadata: {},
    });

    expect(stats).toMatchObject({ inserted: 0, updated: 0, unchanged: 1 });
    expect(await getRecordCount()).toBe(1);
    await expect(getResultById(manual.id)).resolves.toMatchObject({
      result: ['0', '0', '7'],
      fetchedAt: null,
      isManuallyEntered: true,
    });
  });

  it('edits manual records, rejects schedule collisions, and leaves API records alone', async () => {
    const first = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });
    await addManualResult({
      drawDate: '2026-11-27',
      slot: '5PM',
      result: '123',
    });
    await upsertRecords([makeRecord({
      sourceId: 'unrelated-api-draw',
      id: 'v2-source-unrelated-api-draw',
      drawDate: '2026-11-26',
      slot: '9PM',
      gameCode: '3d_lotto_9pm',
      result: ['4', '5', '6'],
    })]);

    await expect(updateManualResult({
      id: first.id,
      drawDate: '2026-11-27',
      slot: '5PM',
      result: '456',
    })).rejects.toMatchObject({ code: 'DRAW_EXISTS' });

    const updated = await updateManualResult({
      id: first.id,
      drawDate: '2026-11-28',
      slot: '9PM',
      result: '042',
    });
    expect(updated).toMatchObject({
      id: first.id,
      drawDate: '2026-11-28',
      slot: '9PM',
      result: ['0', '4', '2'],
      fetchedAt: null,
      isManuallyEntered: true,
    });
    expect(updated.updatedAt).not.toBe(first.updatedAt);
    expect(__dbState.corrections.has(first.id)).toBe(false);
    expect(await getResultById('v2-source-unrelated-api-draw')).toMatchObject({
      result: ['4', '5', '6'],
    });
  });

  it('includes manual results in search and individual-sum filtering', async () => {
    const manual = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });

    expect(await searchResults('007')).toEqual([
      expect.objectContaining({ id: manual.id, result: ['0', '0', '7'] }),
    ]);
    const sumPage = await getSumFilteredPage({
      sumFilter: { target: 'draw', values: [7] },
    });
    expect(sumPage.matchingIds).toContain(manual.id);
  });

  it('reconciles Collection matches when manual results are added and deleted', async () => {
    await saveCollectionEntries([{ digits: '007', path: [{ row: 1, column: 2 }] }]);
    const manual = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });

    let [entry] = await getAllCollectionEntries();
    expect(entry.match).toMatchObject({
      resultId: manual.id,
      drawDate: '2026-11-27',
    });

    await deleteManualResult(manual.id);

    [entry] = await getAllCollectionEntries();
    expect(entry.match).toBeUndefined();
    expect(__dbState.manualResults.has(manual.id)).toBe(false);
  });

  it('preserves the manual marker after reopening the shared database connection', async () => {
    const manual = await addManualResult({
      drawDate: '2026-11-27',
      slot: '2PM',
      result: '007',
    });
    resetResultsDatabaseForTests();

    await expect(getResultById(manual.id)).resolves.toMatchObject({
      result: ['0', '0', '7'],
      isManuallyEntered: true,
    });
  });
});

describe('results repository', () => {
  it('keeps leading zeros and queries by date and session in descending order', async () => {
    await upsertRecords([
      makeRecord(),
      makeRecord({
        sourceId: '1002',
        id: 'v2-source-1002',
        drawDate: '2026-11-28',
        gameCode: '3d_lotto_9pm',
        slot: '9PM',
        drawTime: '21:00:00',
        result: ['0', '0', '5'],
      }),
    ]);

    const all = await getResultsPage();
    expect(all.map((record) => record.drawDate)).toEqual(['2026-11-28', '2026-11-27']);
    expect(all[1].result).toEqual(['0', '3', '7']);

    const filtered = await getResultsPage({ date: '2026-11-27' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0].gameCode).toBe('3d_lotto_2pm');
    expect(await getDrawDates()).toEqual(['2026-11-28', '2026-11-27']);
    expect(await searchResults('005')).toHaveLength(1);
    expect(await getRecordCount()).toBe(2);
  });

  it('filters cached results by month and search query', async () => {
    await upsertRecords([
      makeRecord(),
      makeRecord({
        sourceId: '1002',
        id: 'v2-source-1002',
        drawDate: '2026-12-01',
        gameCode: '3d_lotto_9pm',
        result: ['0', '0', '5'],
      }),
      makeRecord({
        sourceId: '1003',
        id: 'v2-source-1003',
        drawDate: '2026-10-31',
        result: ['0', '3', '7'],
      }),
    ]);

    expect((await getResultsPage({ month: '2026-11' })).map((item) => item.drawDate))
      .toEqual(['2026-11-27']);
    expect(await getDrawDates({ month: '2026-11' })).toEqual(['2026-11-27']);
    expect(await getRecordCount({ month: '2026-11' })).toBe(1);

    const combined = await getResultsPage({ month: '2026-11', query: '037' });
    expect(combined.map((item) => item.drawDate)).toEqual(['2026-11-27']);
    expect(await getResultsPage({ month: '2026-11', query: '005' })).toEqual([]);

    const searched = await getResultsPage({ query: '005' });
    expect(searched.map((item) => item.drawDate)).toEqual(['2026-12-01']);

    const exactWins = await getResultsPage({ date: '2026-10-31', month: '2026-11' });
    expect(exactWins.map((item) => item.drawDate)).toEqual(['2026-10-31']);
    expect(await getDrawMonths()).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(
      __database.getAllAsync.mock.calls.some(([, params]) =>
        Array.isArray(params) && params.includes(Number.MAX_SAFE_INTEGER)
      )
    ).toBe(false);
  });

  describe('digit-frequency search', () => {
    beforeEach(async () => {
      await upsertRecords([
        makeRecord({
          sourceId: '1101',
          id: 'v2-source-1101',
          result: ['1', '2', '3'],
        }),
        makeRecord({
          sourceId: '1102',
          id: 'v2-source-1102',
          drawDate: '2026-10-31',
          result: ['3', '2', '1'],
        }),
        makeRecord({
          sourceId: '1103',
          id: 'v2-source-1103',
          drawDate: '2026-10-30',
          result: ['0', '0', '1'],
        }),
        makeRecord({
          sourceId: '1104',
          id: 'v2-source-1104',
          drawDate: '2026-10-29',
          result: ['1', '0', '1'],
        }),
        makeRecord({
          sourceId: '1105',
          id: 'v2-source-1105',
          drawDate: '2026-10-28',
          result: ['4', '5', '6'],
        }),
      ]);
    });

    it('searches all SQLite rows with order-independent digits', async () => {
      expect(await getMatchingResultIds('123')).toEqual([
        'v2-source-1101',
        'v2-source-1102',
      ]);
      expect((await searchResults('123')).map((record) => record.id)).toEqual([
        'v2-source-1101',
        'v2-source-1102',
      ]);
    });

    it('handles repeated digits, leading zeros and OR terms', async () => {
      expect(await getMatchingResultIds('00')).toEqual(['v2-source-1103']);
      expect(await getMatchingResultIds('000')).toEqual([]);
      expect(await getMatchingResultIds('123, 456')).toEqual([
        'v2-source-1101',
        'v2-source-1102',
        'v2-source-1105',
      ]);
      expect(await getMatchingResultIds('11, 11')).toEqual(['v2-source-1104']);
    });

    it('combines search with the month filter', async () => {
      expect(await getMatchingResultIds('123', { month: '2026-10' })).toEqual([
        'v2-source-1102',
      ]);
      expect(await getMatchingResultIds('456', { month: '2026-11' })).toEqual([]);
    });

    it('narrows SQLite reads and uses parameterized digit counts', async () => {
      await getMatchingResultIds('123');

      const searchCall = __database.getAllAsync.mock.calls
        .find(([sql]) => sql.includes('/* digit-match */'));
      expect(searchCall).toBeDefined();
      expect(searchCall[0]).toContain('COALESCE(c.correctedResult, r.result)');
      expect(searchCall[0]).toContain(
        'length(COALESCE(c.correctedResult, r.result))'
      );
      expect(searchCall[0]).not.toContain('LIKE');
      expect(searchCall[1]).toEqual(expect.arrayContaining(['1', 1, '2', 1, '3', 1]));
    });

    it('keeps nonmatching rows in the snapshot while marking matches', async () => {
      const snapshot = await getResultsSnapshot({ searchQuery: '000', limit: 10 });
      expect(snapshot.records).toHaveLength(5);
      expect(snapshot.matchingIds).toEqual([]);

      const matching = await getResultsSnapshot({ searchQuery: '123', limit: 10 });
      expect(matching.records).toHaveLength(5);
      expect(matching.matchingIds).toEqual([
        'v2-source-1101',
        'v2-source-1102',
      ]);
    });

    it('loads matches outside the visible page', async () => {
      const snapshot = await getResultsSnapshot({ searchQuery: '123', limit: 1 });

      expect(snapshot.records.map(({ id }) => id)).toEqual([
        'v2-source-1101',
        'v2-source-1102',
      ]);
      expect(snapshot.matchingIds).toEqual([
        'v2-source-1101',
        'v2-source-1102',
      ]);
    });
  });

  describe('day-of-month filter', () => {
    beforeEach(async () => {
      await upsertRecords([
        makeRecord({
          sourceId: 'day-0101',
          id: 'v2-source-day-0101',
          drawDate: '2025-01-01',
          result: ['1', '2', '3'],
        }),
        makeRecord({
          sourceId: 'day-0228',
          id: 'v2-source-day-0228',
          drawDate: '2026-02-28',
          result: ['4', '5', '6'],
        }),
        makeRecord({
          sourceId: 'day-0229',
          id: 'v2-source-day-0229',
          drawDate: '2024-02-29',
          result: ['4', '5', '6'],
        }),
        makeRecord({
          sourceId: 'day-0201',
          id: 'v2-source-day-0201',
          drawDate: '2026-02-01',
          result: ['4', '5', '6'],
        }),
        makeRecord({
          sourceId: 'day-1101',
          id: 'v2-source-day-1101',
          drawDate: '2026-11-01',
          result: ['7', '8', '9'],
        }),
        makeRecord({
          sourceId: 'day-1115',
          id: 'v2-source-day-1115',
          drawDate: '2026-11-15',
          result: ['1', '2', '3'],
        }),
        makeRecord({
          sourceId: 'day-1230',
          id: 'v2-source-day-1230',
          drawDate: '2026-12-30',
          result: ['1', '2', '3'],
        }),
      ]);
    });

    it('returns all rows with no selected days', async () => {
      expect(await getResultsPage({ limit: 10 })).toHaveLength(7);
      expect(await getRecordCount()).toBe(7);
    });

    it('finds the same calendar day across months and years', async () => {
      expect((await getResultsPage({ days: [1], limit: 10 })).map(({ id }) => id)).toEqual([
        'v2-source-day-1101',
        'v2-source-day-0201',
        'v2-source-day-0101',
      ]);
      expect(await getRecordCount({ days: [1] })).toBe(3);
    });

    it('finds day 15 and day 30', async () => {
      expect((await getResultsPage({ days: [15], limit: 10 })).map(({ id }) => id))
        .toEqual(['v2-source-day-1115']);
      expect((await getResultsPage({ days: [30], limit: 10 })).map(({ id }) => id))
        .toEqual(['v2-source-day-1230']);
    });

    it('ORs selected days and ignores invalid values', async () => {
      expect((await getResultsPage({ days: ['1', 1, 15, 30, 0, 32], limit: 10 }))
        .map(({ id }) => id)).toEqual([
        'v2-source-day-1230',
        'v2-source-day-1115',
        'v2-source-day-1101',
        'v2-source-day-0201',
        'v2-source-day-0101',
      ]);
    });

    it('ANDs day selection with the month filter', async () => {
      const page = await getResultsPage({ month: '2026-11', days: [1, 15], limit: 10 });

      expect(page.map(({ id }) => id)).toEqual([
        'v2-source-day-1115',
        'v2-source-day-1101',
      ]);
      expect(await getRecordCount({ month: '2026-11', days: [1, 15] })).toBe(2);
      expect(await getDrawDates({ month: '2026-11', days: [1, 15], limit: 10 }))
        .toEqual(['2026-11-15', '2026-11-01']);
    });

    it('ANDs search with month and day filters', async () => {
      const snapshot = await getResultsSnapshot({
        searchQuery: '123',
        month: '2026-11',
        days: [1, 15],
        limit: 10,
      });

      expect(snapshot.records.map(({ id }) => id)).toEqual([
        'v2-source-day-1115',
        'v2-source-day-1101',
      ]);
      expect(snapshot.matchingIds).toEqual(['v2-source-day-1115']);
      expect(await getMatchingResultIds('123', { month: '2026-11', days: [1, 15] }))
        .toEqual(['v2-source-day-1115']);
    });

    it('uses stored ISO draw dates without timezone conversion', async () => {
      const leap = await getResultsPage({ days: [29], limit: 10 });
      expect(leap.map(({ drawDate, id }) => ({ drawDate, id }))).toEqual([
        { drawDate: '2024-02-29', id: 'v2-source-day-0229' },
      ]);
      expect(leap[0].slot).toBe('2PM');

      const followingDay = await getResultsPage({ days: [28], limit: 10 });
      expect(followingDay.map(({ drawDate }) => drawDate)).toEqual(['2026-02-28']);
    });

    it('uses parameterized day values in SQLite', async () => {
      await getResultsPage({ days: [1, 15], limit: 10 });

      const dayCall = __database.getAllAsync.mock.calls
        .find(([sql]) => sql.includes('/* day-filter */'));
      expect(dayCall).toBeDefined();
      expect(dayCall[0]).toContain('substr(r.drawDate, 9, 2) IN (?, ?)');
      expect(dayCall[1]).toEqual(expect.arrayContaining(['01', '15']));
    });
  });

  it('uses sourceId as stable identity and preserves history missing from latest', async () => {
    await upsertRecords([
      makeRecord({ sources: ['history'] }),
      makeRecord({
        sourceId: 'older',
        id: 'v2-source-older',
        drawDate: '2026-11-20',
        sources: ['history'],
      }),
    ]);

    await upsertRecords([
      makeRecord({
        sources: ['latest'],
        winnersStatus: 'final',
        jackpot: '200000',
      }),
    ]);

    const page = await getResultsPage();
    expect(page).toHaveLength(2);
    const refreshed = page.find((record) => record.sourceId === '1001');
    expect(refreshed.jackpot).toBe('200000');
    expect(page.some((record) => record.sourceId === 'older')).toBe(true);
  });

  it('updates updatedAt only when persisted draw data changes', async () => {
    await upsertRecords([
      makeRecord({
        updatedAt: '2026-11-27T06:00:00.000Z',
        fetchedAt: '2026-11-27T06:00:00.000Z',
      }),
    ]);

    await upsertRecords([
      makeRecord({
        updatedAt: '2026-11-27T07:00:00.000Z',
        fetchedAt: '2026-11-27T07:00:00.000Z',
      }),
    ]);
    expect(await getResultById('v2-source-1001')).toMatchObject({
      updatedAt: '2026-11-27T06:00:00.000Z',
      fetchedAt: '2026-11-27T07:00:00.000Z',
    });

    await upsertRecords([
      makeRecord({
        jackpot: '200000',
        updatedAt: '2026-11-27T08:00:00.000Z',
        fetchedAt: '2026-11-27T08:00:00.000Z',
      }),
    ]);
    expect(await getResultById('v2-source-1001')).toMatchObject({
      jackpot: '200000',
      updatedAt: '2026-11-27T08:00:00.000Z',
    });
  });

  it('inserts only missing historical draws without overwriting existing originals or corrections', async () => {
    await upsertRecords([makeRecord()]);
    await applyResultCorrection({
      id: 'v2-source-1001',
      correctedDigits: '999',
    });

    const stats = await persistSyncResult({
      onlyInsertMissing: true,
      records: [
        makeRecord({
          result: ['1', '2', '3'],
          jackpot: '200000',
          fetchedAt: '2026-12-01T00:00:00.000Z',
        }),
        makeRecord({
          sourceId: 'historical',
          id: 'v2-source-historical',
          drawDate: '2026-11-26',
          result: ['0', '0', '5'],
        }),
      ],
      metadata: {
        [RESULTS_METADATA_KEYS.HISTORY_SOURCE]: 'lottobalita',
      },
    });

    expect(stats).toMatchObject({ inserted: 1, unchanged: 1 });
    expect(await getRecordCount()).toBe(2);
    expect(await getResultById('v2-source-1001')).toMatchObject({
      result: ['9', '9', '9'],
      originalResult: ['0', '3', '7'],
      jackpot: '150000',
    });
    expect(await getSyncMetadata()).toMatchObject({
      [RESULTS_METADATA_KEYS.HISTORY_SOURCE]: 'lottobalita',
    });
  });

  it('derives a stable composite identity without winning digits', async () => {
    const pending = makeRecord({
      sourceId: undefined,
      id: 'v2-3d_lotto_5pm-2026-11-27-17-00-00',
      gameCode: '3d_lotto_5pm',
      drawDate: '2026-11-27',
      drawTime: '17:00:00',
      slot: '5PM',
      result: [],
      winnersStatus: 'pending',
    });
    const final = {
      ...pending,
      result: ['1', '2', '3'],
      winnersStatus: 'final',
    };

    expect(getStorageIdentity(pending)).toBe(getStorageIdentity(final));
    await upsertRecords([pending, final]);

    const page = await getResultsPage();
    expect(page).toHaveLength(1);
    expect(page[0].result).toEqual(['1', '2', '3']);
    expect(page[0].winnersStatus).toBe('final');
  });

  it('stores the latest synchronized result without relying on legacy conflict metadata', async () => {
    await upsertRecords([makeRecord({ sources: ['first'] })]);
    await upsertRecords([
      makeRecord({
        result: ['9', '8', '7'],
        sources: ['second'],
      }),
    ]);

    const [record] = await getResultsPage();
    expect(record.result).toEqual(['9', '8', '7']);
  });

  it('updates the existing source-id draw when the webhook identifies it by date and slot', async () => {
    await upsertRecords([makeRecord({ result: ['1', '2', '3'] })]);
    await applyResultCorrection({
      id: 'v2-source-1001',
      correctedDigits: '007',
    });

    await upsertRecords([{
      id: 'v2-composite-3d_lotto_2pm|2026-11-27|2pm|14:00:00',
      gameCode: '3d_lotto_2pm',
      drawDate: '2026-11-27',
      drawTime: '14:00:00',
      slot: '2PM',
      result: ['4', '5', '6'],
      fetchedAt: '2026-11-27T07:30:00.000Z',
    }]);

    const records = await getResultsPage();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      id: 'v2-source-1001',
      sourceId: '1001',
      result: ['0', '0', '7'],
      originalResult: ['1', '2', '3'],
      correctedResult: ['0', '0', '7'],
    });
    expect(__dbState.resultsV2.get('v2-source-1001').result).toBe('456');
  });

  it('rolls back a failed batch without deleting cached records', async () => {
    await upsertRecords([makeRecord()]);

    __database.runAsync.mockImplementationOnce(async () => {
      throw new Error('disk full');
    });

    await expect(
      persistSyncResult({
        records: [makeRecord({ sourceId: '2002', id: 'v2-source-2002' })],
        metadata: { [RESULTS_METADATA_KEYS.GAME_CODES]: ['3d_lotto_2pm'] },
      })
    ).rejects.toThrow('disk full');

    const page = await getResultsPage();
    expect(page).toHaveLength(1);
    expect(page[0].sourceId).toBe('1001');
    const metadata = await getSyncMetadata();
    expect(metadata[RESULTS_METADATA_KEYS.GAME_CODES]).toBeUndefined();
  });

  it('runs Results and Collection writes concurrently without nested transactions', async () => {
    await getResultsDatabase();
    __database.withTransactionAsync.mockClear();
    __database.withExclusiveTransactionAsync.mockClear();

    await Promise.all([
      upsertRecords([makeRecord()]),
      saveCollectionEntries([{ digits: '037', path: [{ row: 4, column: 3 }] }]),
    ]);

    expect(__database.withTransactionAsync).not.toHaveBeenCalled();
    expect(__database.withExclusiveTransactionAsync).toHaveBeenCalledTimes(2);
    expect(await getRecordCount()).toBe(1);
    expect((await getCollectionSnapshot()).entries).toHaveLength(1);
  });

  it('reads a bounded snapshot with parsed sync metadata', async () => {
    __database.withExclusiveTransactionAsync.mockImplementationOnce(async (callback) => {
      await callback(__database);
    });
    const stats = await persistSyncResult({
      records: [makeRecord()],
      metadata: {
        [RESULTS_METADATA_KEYS.GAME_CODES]: ['3d_lotto_2pm'],
        [RESULTS_METADATA_KEYS.HISTORY_CURSORS]: { '3d_lotto_2pm': 'cursor-1' },
        [RESULTS_METADATA_KEYS.HAS_MORE]: true,
        [RESULTS_METADATA_KEYS.LAST_SYNC_AT]: '2026-11-27T07:00:00.000Z',
      },
    });

    expect(stats).toEqual({ inserted: 1, updated: 0, skipped: 0, unchanged: 0 });
    const snapshot = await getResultsSnapshot({ limit: 10 });
    expect(snapshot.records).toHaveLength(1);
    expect(snapshot.drawDates).toEqual(['2026-11-27']);
    expect(snapshot.drawMonths).toEqual(['2026-11']);
    expect(snapshot.totalCount).toBe(1);
    expect(snapshot.gameCodes).toEqual(['3d_lotto_2pm']);
    expect(snapshot.historyCursors).toEqual({ '3d_lotto_2pm': 'cursor-1' });
    expect(snapshot.hasMore).toBe(true);
    expect(snapshot.lastSyncAt).toBe('2026-11-27T07:00:00.000Z');
  });

  it('uses the persisted display limit for snapshots', async () => {
    await persistSyncResult({
      records: [
        makeRecord(),
        makeRecord({
          sourceId: '1002',
          id: 'v2-source-1002',
          drawDate: '2026-11-26',
        }),
      ],
      metadata: {
        [RESULTS_METADATA_KEYS.DISPLAY_LIMIT]: 400,
      },
    });

    const snapshot = await getResultsSnapshot();
    expect(snapshot.displayLimit).toBe(400);
    expect(snapshot.records).toHaveLength(2);
    expect(snapshot.records.map((record) => record.drawDate)).toEqual([
      '2026-11-27',
      '2026-11-26',
    ]);
    expect(snapshot.drawMonths).toEqual(['2026-11']);

    const bounded = await getResultsSnapshot({ limit: 1 });
    expect(bounded.records).toHaveLength(1);
    expect(bounded.displayLimit).toBe(400);
    expect(bounded.drawMonths).toEqual(['2026-11']);
  });

  it('applies the month filter and returns search matches separately', async () => {
    await upsertRecords([
      makeRecord(),
      makeRecord({
        sourceId: '1002',
        id: 'v2-source-1002',
        drawDate: '2026-12-01',
        result: ['0', '0', '5'],
      }),
      makeRecord({
        sourceId: '1003',
        id: 'v2-source-1003',
        drawDate: '2026-12-02',
        result: ['7', '8', '9'],
      }),
    ]);

    const snapshot = await getResultsSnapshot({
      month: '2026-12',
      searchQuery: '005',
      limit: 10,
    });
    expect(snapshot.records.map((record) => record.drawDate)).toEqual([
      '2026-12-02',
      '2026-12-01',
    ]);
    expect(snapshot.drawDates).toEqual(['2026-12-02', '2026-12-01']);
    expect(snapshot.totalCount).toBe(2);
    expect(snapshot.matchingIds).toEqual(['v2-source-1002']);
    expect(snapshot.drawMonths).toEqual(['2026-12', '2026-11']);
  });

  it('persists a rounded display limit for cached paging', async () => {
    await upsertRecords([makeRecord()]);

    await expect(setDisplayLimit(650)).resolves.toBe(600);
    expect(await getSyncMetadata()).toMatchObject({
      [RESULTS_METADATA_KEYS.DISPLAY_LIMIT]: '600',
    });
    expect((await getResultsSnapshot()).displayLimit).toBe(600);
  });

  it('imports the legacy AsyncStorage cache once when SQLite is empty', async () => {
    loadDrawResults.mockResolvedValueOnce({
      records: [makeRecord({ sourceId: 'legacy', id: 'v2-source-legacy' })],
      gameCodes: ['3d_lotto_2pm'],
      historyCursors: { '3d_lotto_2pm': 'legacy-cursor' },
      hasMore: true,
      lastSyncAt: '2026-11-26T07:00:00.000Z',
    });

    await expect(importLegacyCacheIfEmpty()).resolves.toBe(true);
    expect(await getRecordCount()).toBe(1);
    await expect(importLegacyCacheIfEmpty()).resolves.toBe(false);

    const snapshot = await getResultsSnapshot();
    expect(snapshot.gameCodes).toEqual(['3d_lotto_2pm']);
    expect(snapshot.historyCursors).toEqual({ '3d_lotto_2pm': 'legacy-cursor' });
    expect(loadDrawResults).toHaveBeenCalledTimes(1);
  });

  it('skips legacy-cache import during the Results refresh that follows a backup restore', async () => {
    await saveCollectionEntries([{ digits: '037', path: [] }]);
    loadDrawResults.mockResolvedValueOnce({ records: [makeRecord()] });

    await getResultsSnapshot({ skipLegacyImport: true });

    expect(loadDrawResults).not.toHaveBeenCalled();
    expect(await getRecordCount()).toBe(0);
    expect((await getCollectionSnapshot()).entries[0].match).toBeUndefined();
  });

  it('guards permitted dates and skips unchanged cached rows', async () => {
    const yesterday = '2026-11-28';
    const capture = '2026-11-28T13:00:00.000Z';
    const older = makeRecord({
      sourceId: 'older',
      id: 'v2-source-older',
      drawDate: '2026-11-20',
      sources: ['history'],
    });
    const unchanged = makeRecord({
      sourceId: '1002',
      id: 'v2-source-1002',
      drawDate: yesterday,
      gameCode: '3d_lotto_9pm',
      gameName: '3D Lotto 9PM',
      drawTime: '21:00:00',
      slot: '9PM',
      drawNumber: '9PM',
      result: ['0', '0', '5'],
      sources: ['history'],
      collectedAt: capture,
      fetchedAt: capture,
      lastSuccessfulCaptureAt: capture,
      lastVerifiedAt: capture,
      serverTime: capture,
    });
    const changed = {
      ...unchanged,
      sourceId: '1003',
      id: 'v2-source-1003',
      result: ['1', '2', '3'],
    };

    await upsertRecords([older, unchanged, changed]);
    __database.runAsync.mockClear();

    const freshCapture = '2026-11-29T00:30:00.000Z';
    __database.withExclusiveTransactionAsync.mockImplementationOnce(async (callback) => {
      await callback(__database);
    });
    const stats = await upsertRecords([
      {
        ...unchanged,
        collectedAt: freshCapture,
        fetchedAt: freshCapture,
        lastSuccessfulCaptureAt: freshCapture,
      },
      {
        ...changed,
        result: ['4', '5', '6'],
        jackpot: '200000',
        winnersStatus: 'pending',
        collectedAt: freshCapture,
        fetchedAt: freshCapture,
        lastSuccessfulCaptureAt: freshCapture,
      },
      makeRecord({
        sourceId: 'outside',
        id: 'v2-source-outside',
        drawDate: '2026-11-01',
        sources: ['history'],
      }),
      makeRecord({
        sourceId: '1005',
        id: 'v2-source-1005',
        drawDate: yesterday,
        gameCode: '3d_lotto_9pm',
        gameName: '3D Lotto 9PM',
        drawTime: '21:00:00',
        slot: '9PM',
        drawNumber: '9PM',
        result: ['7', '8', '9'],
        sources: ['history'],
      }),
    ], { allowedDrawDate: yesterday, skipUnchanged: true });

    expect(stats).toEqual({ inserted: 1, updated: 1, skipped: 1, unchanged: 1 });
    expect(resultWrites()).toEqual([
      { operation: 'update', drawDate: null },
      { operation: 'update', drawDate: yesterday },
      { operation: 'insert', drawDate: yesterday },
    ]);

    const page = await getResultsPage();
    expect(page).toHaveLength(4);
    expect(page.find((item) => item.sourceId === '1002')).toMatchObject({
      result: ['0', '0', '5'],
      jackpot: '150000',
    });
    expect(page.find((item) => item.sourceId === '1003')).toMatchObject({
      result: ['4', '5', '6'],
      jackpot: '200000',
    });
    expect(page.find((item) => item.sourceId === '1005').result).toEqual(['7', '8', '9']);
    expect(page.find((item) => item.sourceId === 'older').jackpot).toBe('150000');
    expect(page.some((item) => item.sourceId === 'outside')).toBe(false);
  });

  it('preserves duplicate rows and leading zeros for the permitted date', async () => {
    const yesterday = '2026-11-28';
    const duplicate = (sourceId, result) => makeRecord({
      sourceId,
      id: `v2-source-${sourceId}`,
      drawDate: yesterday,
      gameCode: '3d_lotto_9pm',
      gameName: '3D Lotto 9PM',
      drawTime: '21:00:00',
      slot: '9PM',
      drawNumber: '9PM',
      result,
      sources: ['history'],
    });

    await upsertRecords([
      duplicate('d1', ['0', '0', '5']),
      duplicate('d2', ['1', '0', '5']),
    ]);
    __database.runAsync.mockClear();

    const stats = await upsertRecords([
      duplicate('d1', ['0', '0', '5']),
      duplicate('d2', ['1', '0', '5']),
    ], { allowedDrawDate: yesterday, skipUnchanged: true });

    expect(stats).toEqual({ inserted: 0, updated: 0, skipped: 0, unchanged: 2 });
    expect(resultWrites()).toEqual([
      { operation: 'update', drawDate: null },
      { operation: 'update', drawDate: null },
    ]);

    const rows = await getResultsPage({ date: yesterday });
    expect(rows.map((item) => item.result)).toEqual([['1', '0', '5'], ['0', '0', '5']]);
  });

  describe('manual correction', () => {
    it('stores the correction separately and displays it immediately', async () => {
      await upsertRecords([makeRecord()]);

      const before = await getResultById('v2-source-1001');
      expect(before.result).toEqual(['0', '3', '7']);
      expect(before.originalResult).toEqual(['0', '3', '7']);
      expect(before.isManuallyCorrected).toBe(false);

      __database.withExclusiveTransactionAsync.mockImplementationOnce(async (callback) => {
        await callback(__database);
      });
      const updated = await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '007',
      });
      expect(updated.result).toEqual(['0', '0', '7']);
      expect(updated.originalResult).toEqual(['0', '3', '7']);
      expect(updated.correctedResult).toEqual(['0', '0', '7']);
      expect(updated.isManuallyCorrected).toBe(true);

      const [row] = await getResultsPage();
      expect(row.id).toBe('v2-source-1001');
      expect(row.result).toEqual(['0', '0', '7']);
      expect(row.jackpot).toBe('150000');
      expect(row.drawDate).toBe('2026-11-27');
      expect(await getRecordCount()).toBe(1);
    });

    it('searches the corrected value instead of the API value', async () => {
      await upsertRecords([makeRecord()]);
      await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '007',
      });

      expect(await getMatchingResultIds('007')).toEqual(['v2-source-1001']);
      expect(await getMatchingResultIds('037')).toEqual([]);
      expect((await searchResults('007')).map((record) => record.id))
        .toEqual(['v2-source-1001']);
    });

    it('keeps a correction while an API update replaces the original', async () => {
      await upsertRecords([makeRecord()]);
      await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '999',
      });

      await upsertRecords([
        makeRecord({
          result: ['1', '2', '3'],
          jackpot: '200000',
          winnersStatus: 'final',
        }),
      ]);

      const [row] = await getResultsPage();
      expect(row.id).toBe('v2-source-1001');
      expect(row.result).toEqual(['9', '9', '9']);
      expect(row.correctedResult).toEqual(['9', '9', '9']);
      expect(row.originalResult).toEqual(['0', '3', '7']);
      expect(row.isManuallyCorrected).toBe(true);
      expect(row.jackpot).toBe('200000');
      expect(await getRecordCount()).toBe(1);
    });

    it('restores the latest API combination and clears the flag', async () => {
      await upsertRecords([makeRecord()]);
      await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '999',
      });
      await upsertRecords([makeRecord({ result: ['1', '2', '3'] })]);

      __database.withExclusiveTransactionAsync.mockImplementationOnce(async (callback) => {
        await callback(__database);
      });
      const restored = await restoreOriginalResult('v2-source-1001');
      expect(restored.result).toEqual(['1', '2', '3']);
      expect(restored.originalResult).toEqual(['1', '2', '3']);
      expect(restored.correctedResult).toBeNull();
      expect(restored.isManuallyCorrected).toBe(false);

      const [row] = await getResultsPage();
      expect(row.id).toBe('v2-source-1001');
      expect(row.result).toEqual(['1', '2', '3']);
      expect(row.isManuallyCorrected).toBe(false);
      expect(await getRecordCount()).toBe(1);
    });

    it('skips an unchanged sync without losing the correction', async () => {
      await upsertRecords([makeRecord()]);
      await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '999',
      });

      const stats = await upsertRecords(
        [makeRecord()],
        { skipUnchanged: true }
      );
      expect(stats).toEqual({ inserted: 0, updated: 0, skipped: 0, unchanged: 1 });
      expect(__database.runAsync.mock.calls.some(([sql]) =>
        sql === 'UPDATE results_v2 SET fetchedAt = ? WHERE id = ?'
      )).toBe(true);

      const [row] = await getResultsPage();
      expect(row.result).toEqual(['9', '9', '9']);
      expect(row.originalResult).toEqual(['0', '3', '7']);
      expect(row.isManuallyCorrected).toBe(true);
    });

    it('reconciles an existing Collection match when the value is corrected', async () => {
      await saveCollectionEntries([{ digits: '037', path: [{ row: 4, column: 3 }] }]);
      await upsertRecords([makeRecord()]);

      let [entry] = await getAllCollectionEntries();
      expect(entry.match?.resultId).toBe('v2-source-1001');

      await applyResultCorrection({
        id: 'v2-source-1001',
        correctedDigits: '999',
      });

      [entry] = await getAllCollectionEntries();
      expect(entry.match).toBeUndefined();
    });
  });
});
