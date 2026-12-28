import AsyncStorage from '@react-native-async-storage/async-storage';

import { __database, __dbState } from '../../../test/expo-sqlite-mock';
import {
  buildCollectionRow,
  getCollectionSnapshot,
} from '@/features/collection/database/collection-repository';
import {
  getResultsDatabase,
  resetResultsDatabaseForTests,
} from '@/features/results/database/results-database';
import {
  COLLECTION_BASE_TABLE_COLUMNS,
  COLLECTION_METADATA_TABLE_COLUMNS,
  COLLECTION_TABLE_COLUMNS,
} from '@/features/collection/database/collection-schema';
import {
  RESULT_CORRECTIONS_TABLE_COLUMNS,
  RESULT_MANUAL_ENTRIES_TABLE_COLUMNS,
  LEGACY_RESULTS_TABLE_COLUMNS,
  RESULTS_METADATA_TABLE_COLUMNS,
  RESULTS_SCHEMA_VERSION,
  RESULTS_V2_TABLE_COLUMNS,
} from '@/features/results/database/results-schema';
import { BACKUP_DATABASE_VERSION, BACKUP_TABLES, clearLocalDatabase } from '../backup-database';
import {
  LEGACY_TAGS_TABLE_COLUMNS,
  TAGGABLES_TABLE_COLUMNS,
  TAGS_TABLE_COLUMNS,
} from '@/features/tags/database/tags-schema';
import { ACTIVITY_LOG_TABLE_COLUMNS } from '@/services/activity-log/activity-log-schema';
import * as boardStorage from '../board-storage';

import {
  APP_ID,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  createBackup,
  describeBackup,
  mergeBackup,
  parseBackup,
  restoreBackup,
  serializeBackup,
} from '../backup';
import { saveLibrary } from '../board-storage';
import { saveSettings } from '../settings-storage';

const BOARD = {
  id: 'board-1',
  name: 'Test Board',
  isFavorite: true,
  grid: Array.from({ length: 10 }, () => Array(10).fill(3)),
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

const LIBRARY = {
  version: 1,
  activeBoardId: BOARD.id,
  boards: [BOARD],
};

const ENTRY = {
  id: 'entry-007',
  digits: '007',
  path: [{ row: 0, column: 0 }],
  addedAt: '2026-01-03T00:00:00.000Z',
  isFavorite: true,
};

function resultRow(overrides = {}) {
  return {
    id: 'result-1',
    source_id: 'source-007',
    game_code: '3D',
    game_name: '3D Game',
    draw_date: '2026-01-04',
    slot: 'morning',
    numbers: '007',
    extra_numbers: null,
    prize_amount: '12.50',
    currency: 'USD',
    winners_count: '2',
    winners_status: 'final',
    server_time: '2026-01-04T08:00:00.000Z',
    fetched_at: '2026-01-04T08:05:00.000Z',
    updated_at: '2026-01-04T08:10:00.000Z',
    record_json: JSON.stringify({ id: 'result-1', drawDate: '2026-01-04' }),
    ...overrides,
  };
}

function legacyDatabasePayload({
  results = [],
  resultMetadata = [],
  collection = [],
  collectionMetadata = [],
  tags = [],
  taggables = [],
} = {}) {
  const database = databasePayload({
    resultMetadata,
    collection,
    collectionMetadata,
    tags,
    taggables,
  });
  database.version = 1;
  database.tables.lotto_results = {
    table: 'lotto_results',
    columns: LEGACY_RESULTS_TABLE_COLUMNS,
    rows: rowsFrom(LEGACY_RESULTS_TABLE_COLUMNS, results),
  };
  delete database.tables.results_v2;
  delete database.tables.result_manual_entries;
  delete database.tables.result_corrections;
  return database;
}

function seedResult(row) {
  __dbState.resultsV2.set(row.id, {
    id: row.id,
    drawDate: row.draw_date,
    slot: row.slot,
    result: row.original_combination ?? row.numbers,
    jackpot: row.prize_amount === null ? null : Number(row.prize_amount),
    totalWinners: row.winners_count === null ? null : Number(row.winners_count),
    winnersStatus: row.winners_status,
    fetchedAt: row.fetched_at,
    updatedAt: row.updated_at,
  });
  if (Number(row.is_manually_corrected) === 1) {
    __dbState.corrections.set(row.id, {
      drawId: row.id,
      originalResult: row.original_combination,
      correctedResult: row.corrected_combination,
      correctedAt: row.updated_at,
    });
  }
  return row;
}

function seedCollection(entry) {
  const row = buildCollectionRow(entry, '2026-01-03T00:00:00.000Z');
  __dbState.collectionRows.set(row.id, row);
  return row;
}

function tagRow(overrides = {}) {
  return {
    id: 'tag-doubles',
    name: 'Doubles',
    slug: 'doubles-tag-doubles',
    name_key: 'doubles',
    color: '#D9A441',
    created_at: '2026-01-03T00:00:00.000Z',
    updated_at: '2026-01-03T00:00:00.000Z',
    amount: null,
    ...overrides,
  };
}

function taggableRow(overrides = {}) {
  return {
    tag_id: 'tag-doubles',
    taggable_type: 'collection_item',
    taggable_id: ENTRY.id,
    created_at: '2026-01-03T00:00:00.000Z',
    ...overrides,
  };
}

function rowsFrom(columns, rows) {
  return rows.map((row) => columns.map((column) => (row[column] === undefined ? null : row[column])));
}

function databasePayload({
  results = [],
  resultMetadata = [],
  collection = [],
  collectionMetadata = [],
  tags = [],
  taggables = [],
  manualResultEntries = [],
} = {}) {
  const compactResults = results.map((row) => ({
    id: row.id,
    drawDate: row.draw_date,
    slot: row.slot,
    result: row.original_combination ?? row.numbers,
    jackpot: row.prize_amount === null ? null : Number(row.prize_amount),
    totalWinners: row.winners_count === null ? null : Number(row.winners_count),
    winnersStatus: row.winners_status,
    fetchedAt: row.fetched_at,
    updatedAt: row.updated_at,
  }));
  const corrections = results
    .filter((row) => Number(row.is_manually_corrected) === 1)
    .map((row) => ({
      drawId: row.id,
      originalResult: row.original_combination,
      correctedResult: row.corrected_combination,
      correctedAt: row.updated_at,
    }));

  return {
    version: BACKUP_DATABASE_VERSION,
    schemaVersion: RESULTS_SCHEMA_VERSION,
    tables: {
      results_v2: {
        table: BACKUP_TABLES.results_v2.table,
        columns: RESULTS_V2_TABLE_COLUMNS,
        rows: rowsFrom(RESULTS_V2_TABLE_COLUMNS, compactResults),
      },
      result_manual_entries: {
        table: BACKUP_TABLES.result_manual_entries.table,
        columns: RESULT_MANUAL_ENTRIES_TABLE_COLUMNS,
        rows: rowsFrom(RESULT_MANUAL_ENTRIES_TABLE_COLUMNS, manualResultEntries),
      },
      result_corrections: {
        table: BACKUP_TABLES.result_corrections.table,
        columns: RESULT_CORRECTIONS_TABLE_COLUMNS,
        rows: rowsFrom(RESULT_CORRECTIONS_TABLE_COLUMNS, corrections),
      },
      results_sync_metadata: {
        table: 'results_sync_metadata',
        columns: RESULTS_METADATA_TABLE_COLUMNS,
        rows: rowsFrom(RESULTS_METADATA_TABLE_COLUMNS, resultMetadata),
      },
      collection_items: {
        table: 'collection_items',
        columns: COLLECTION_TABLE_COLUMNS,
        rows: rowsFrom(COLLECTION_TABLE_COLUMNS, collection),
      },
      collection_metadata: {
        table: 'collection_metadata',
        columns: COLLECTION_METADATA_TABLE_COLUMNS,
        rows: rowsFrom(COLLECTION_METADATA_TABLE_COLUMNS, collectionMetadata),
      },
      tags: {
        table: 'tags',
        columns: TAGS_TABLE_COLUMNS,
        rows: rowsFrom(TAGS_TABLE_COLUMNS, tags),
      },
      taggables: {
        table: 'taggables',
        columns: TAGGABLES_TABLE_COLUMNS,
        rows: rowsFrom(TAGGABLES_TABLE_COLUMNS, taggables),
      },
    },
  };
}

function backupDocument({
  library = LIBRARY,
  settings = { version: 1, themeMode: 'dark' },
  database = databasePayload(),
} = {}) {
  return {
    app: APP_ID,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    schemaVersion: RESULTS_SCHEMA_VERSION,
    exportedAt: '2026-01-05T00:00:00.000Z',
    data: { library, settings, database },
  };
}

function parseDocument(document) {
  const result = parseBackup(JSON.stringify(document));
  if (!result.valid) throw new Error(result.error);
  return result.backup;
}

describe('backup service', () => {
  beforeEach(async () => {
    __dbState.rows.clear();
    __dbState.resultsV2.clear();
    __dbState.corrections.clear();
    __dbState.manualResults.clear();
    __dbState.metadata.clear();
    __dbState.collectionRows.clear();
    __dbState.collectionMetadata.clear();
    __dbState.tags.clear();
    __dbState.taggables.clear();
    __dbState.activityRows.clear();
    __dbState.userVersion = 0;
    resetResultsDatabaseForTests();
    await getResultsDatabase();
    await AsyncStorage.clear();
    jest.restoreAllMocks();
  });

  it('clears every SQLite-backed app table', async () => {
    seedResult(resultRow());
    __dbState.collectionRows.set('collection-1', {
      id: 'collection-1',
      combination: '123',
      coordinates: '[]',
      search_text: '123',
      added_at: '2026-01-01T00:00:00.000Z',
      is_favorite: 0,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      source_json: null,
      deleted_at: null,
    });
    __dbState.metadata.set('display_limit', '200');
    __dbState.tags.set('tag-1', { id: 'tag-1' });
    __dbState.activityRows.set('activity-1', {
      id: 'activity-1',
      subject_type: 'collection_item',
    });

    await clearLocalDatabase();

    expect(__dbState.resultsV2.size).toBe(0);
    expect(__dbState.collectionRows.size).toBe(0);
    expect(__dbState.metadata.size).toBe(0);
    expect(__dbState.tags.size).toBe(0);
    expect(__dbState.activityRows.size).toBe(0);
  });

  it('exports every persistence category, preserving IDs and leading zeros', async () => {
    await saveLibrary(LIBRARY);
    await saveSettings({ version: 1, themeMode: 'light' });
    seedResult(resultRow());
    seedResult(resultRow({
      id: 'result-2',
      source_id: 'source-009',
      numbers: '009',
    }));
    __dbState.manualResults.add('result-1');
    __dbState.metadata.set('display_limit', '200');
    const collectionRow = seedCollection(ENTRY);
    __dbState.collectionMetadata.set('collection_legacy_imported', 'true');
    const tag = tagRow({ amount: 100 });
    const assignment = taggableRow();
    __dbState.tags.set(tag.id, tag);
    __dbState.taggables.set(
      `${assignment.tag_id}\u0000${assignment.taggable_type}\u0000${assignment.taggable_id}`,
      assignment
    );
    const activity = {
      id: 'activity-1',
      log_name: 'collection',
      event: 'created',
      description: 'Collection item created',
      subject_type: 'collection_item',
      subject_id: 'entry-1',
      properties: '{"digits":"007"}',
      created_at: '2026-01-05T00:00:00.000Z',
    };
    __dbState.activityRows.set(activity.id, activity);

    const backup = await createBackup();

    expect(backup.app).toBe(APP_ID);
    expect(backup.version).toBe(5);
    expect(backup.data.library).toEqual(LIBRARY);
    expect(backup.data.settings).toEqual({ version: 1, themeMode: 'light' });
    expect(backup.data.database.tables.results_v2.rows).toHaveLength(2);
    expect(backup.data.database.tables.results_v2.rows[0]).toEqual([
      'result-1',
      '2026-01-04',
      'morning',
      '007',
      12.5,
      2,
      'final',
      '2026-01-04T08:05:00.000Z',
      '2026-01-04T08:10:00.000Z',
    ]);
    expect(backup.data.database.tables.results_v2.rows[1][3]).toBe('009');
    expect(backup.data.database.tables.result_manual_entries.rows).toEqual([
      ['result-1'],
    ]);
    expect(backup.data.database.tables.results_sync_metadata.rows).toEqual([
      ['display_limit', '200', null],
    ]);
    expect(backup.data.database.tables.collection_items.rows).toEqual([
      COLLECTION_TABLE_COLUMNS.map((column) => collectionRow[column] ?? null),
    ]);
    expect(backup.data.database.tables.collection_metadata.rows).toEqual([
      ['collection_legacy_imported', 'true', null],
    ]);
    expect(backup.data.database.tables.tags.rows).toEqual([
      TAGS_TABLE_COLUMNS.map((column) => tag[column] ?? null),
    ]);
    expect(backup.data.database.tables.taggables.rows).toEqual([
      TAGGABLES_TABLE_COLUMNS.map((column) => assignment[column] ?? null),
    ]);
    expect(backup.data.database.tables.activity_logs.rows).toEqual([
      ACTIVITY_LOG_TABLE_COLUMNS.map((column) => activity[column] ?? null),
    ]);
  });

  it('round-trips stored Exact and Rambol match records without recalculating them', async () => {
    seedResult(resultRow({
      id: 'exact-result',
      draw_date: '2025-11-12',
      numbers: '247',
    }));
    seedResult(resultRow({
      id: 'rambol-result',
      draw_date: '2025-11-13',
      numbers: '925',
    }));
    seedCollection({
      ...ENTRY,
      id: 'exact-pick',
      digits: '247',
      match: {
        resultId: 'exact-result',
        drawDate: '2025-11-12',
        gameCode: '3D',
        at: '2025-11-13T00:00:00.000Z',
        numbers: '247',
      },
    });
    seedCollection({
      ...ENTRY,
      id: 'rambol-pick',
      digits: '259',
      match: {
        resultId: 'rambol-result',
        drawDate: '2025-11-13',
        gameCode: '3D',
        at: '2025-11-14T00:00:00.000Z',
        numbers: '925',
      },
    });

    const backup = await createBackup();
    const parsed = parseDocument(backup);
    const matchNumberIndex = parsed.data.database.tables.collection_items.columns.indexOf(
      'matched_result_numbers'
    );
    expect(parsed.data.database.tables.collection_items.rows.map((row) => row[matchNumberIndex]))
      .toEqual(['247', '925']);

    await restoreBackup(parsed);
    const { entries } = await getCollectionSnapshot();

    expect(entries.map(({ id, match }) => ({ id, match }))).toEqual(expect.arrayContaining([
      {
        id: 'exact-pick',
        match: expect.objectContaining({
          resultId: 'exact-result',
          drawDate: '2025-11-12',
          numbers: '247',
        }),
      },
      {
        id: 'rambol-pick',
        match: expect.objectContaining({
          resultId: 'rambol-result',
          drawDate: '2025-11-13',
          numbers: '925',
        }),
      },
    ]));
  });

  it('accepts older Collection table layouts without inventing match metadata', async () => {
    const oldDocument = backupDocument({
      database: databasePayload({
        results: [resultRow({ id: 'result-for-pick', numbers: '247' })],
        collection: [buildCollectionRow({ ...ENTRY, id: 'old-pick', digits: '247' })],
      }),
    });
    const collectionTable = oldDocument.data.database.tables.collection_items;
    const oldIndexes = COLLECTION_BASE_TABLE_COLUMNS.map((column) =>
      collectionTable.columns.indexOf(column)
    );
    collectionTable.columns = [...COLLECTION_BASE_TABLE_COLUMNS];
    collectionTable.rows = collectionTable.rows.map((row) => oldIndexes.map((index) => row[index]));
    oldDocument.data.database.schemaVersion = 12;
    oldDocument.schemaVersion = 12;

    const parsed = parseDocument(oldDocument);
    expect(parsed.data.database.tables.collection_items.columns).toEqual(COLLECTION_TABLE_COLUMNS);
    expect(parsed.data.database.tables.collection_items.rows[0].slice(
      COLLECTION_BASE_TABLE_COLUMNS.length
    )).toEqual([null, null, null, null, null, 1]);

    await restoreBackup(parsed);
    const { entries } = await getCollectionSnapshot();
    expect(entries[0].match).toBeUndefined();
  });

  it('exports empty database tables without inventing records', async () => {
    await saveLibrary(LIBRARY);

    const backup = await createBackup();

    for (const table of Object.values(backup.data.database.tables)) {
      expect(table.rows).toEqual([]);
    }
    expect(backup.data.settings).toEqual({ version: 1, themeMode: 'system' });
  });

  it('exports large result sets in one snapshot', async () => {
    await saveLibrary(LIBRARY);
    for (let index = 0; index < 200; index += 1) {
      seedResult(resultRow({
        id: `result-${index}`,
        source_id: `source-${index}`,
      }));
    }

    const backup = await createBackup();

    expect(backup.data.database.tables.results_v2.rows).toHaveLength(200);
  });

  it('parses a backup it created and describes its counts', async () => {
    await saveLibrary(LIBRARY);
    await saveSettings({ version: 1, themeMode: 'dark' });
    seedResult(resultRow());
    seedCollection(ENTRY);

    const backup = await createBackup();
    const result = parseBackup(serializeBackup(backup));
    const info = describeBackup(result.backup);

    expect(result.valid).toBe(true);
    expect(result.backup.app).toBe(APP_ID);
    expect(info.counts).toEqual({
      boards: 1,
      collection: 1,
      results: 1,
      settings: 1,
    });
    expect(info.favorites).toEqual({ boards: 1, collection: 1 });
    expect(info.warnings).toEqual([]);
  });

  it('migrates a v1 backup in memory without losing leading zeros', () => {
    const legacy = {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        library: LIBRARY,
        basket: { version: 1, entries: [ENTRY] },
      },
    };

    const result = parseBackup(JSON.stringify(legacy));

    expect(result.valid).toBe(true);
    expect(result.backup.sourceVersion).toBe(1);
    expect(result.backup.data.settings).toBeNull();
    expect(result.backup.data.database.tables.lotto_results).toBeUndefined();
    expect(result.backup.data.database.tables.results_sync_metadata).toBeUndefined();
    expect(result.backup.data.database.tables.collection_items.rows[0][1]).toBe('007');
    expect(result.backup.warnings).toContain(
      'Older backup: Results and settings were not included and stay unchanged.'
    );
  });

  it('converts an older v2 legacy Results table without tag tables', () => {
    const legacy = backupDocument({
      database: legacyDatabasePayload({
        results: [resultRow({
          original_combination: '007',
          corrected_combination: '009',
          is_manually_corrected: 1,
        })],
      }),
    });
    legacy.version = 2;
    legacy.schemaVersion = 8;
    legacy.data.database.schemaVersion = 8;
    delete legacy.data.database.tables.result_manual_entries;
    delete legacy.data.database.tables.tags;
    delete legacy.data.database.tables.taggables;

    const parsed = parseBackup(JSON.stringify(legacy));

    expect(parsed.valid).toBe(true);
    expect(parsed.backup.data.database.tables.tags.rows).toEqual([]);
    expect(parsed.backup.data.database.tables.taggables.rows).toEqual([]);
    expect(parsed.backup.data.database.tables.result_manual_entries.rows).toEqual([]);
    expect(parsed.backup.data.database.tables.results_v2.rows[0][3]).toBe('007');
    expect(parsed.backup.data.database.tables.result_corrections.rows).toEqual([
      ['result-1', '007', '009', '2026-01-04T08:10:00.000Z'],
    ]);
  });

  it('imports version 4 tag rows without Amount as null', () => {
    const legacy = backupDocument({
      database: databasePayload({ tags: [tagRow()] }),
    });
    legacy.version = 4;
    legacy.schemaVersion = 13;
    legacy.data.database.version = 4;
    legacy.data.database.schemaVersion = 13;
    legacy.data.database.tables.tags = {
      table: 'tags',
      columns: LEGACY_TAGS_TABLE_COLUMNS,
      rows: [
        LEGACY_TAGS_TABLE_COLUMNS.map((column) => tagRow()[column] ?? null),
      ],
    };

    const parsed = parseBackup(JSON.stringify(legacy));

    expect(parsed.valid).toBe(true);
    expect(parsed.backup.data.database.tables.tags.columns).toEqual(TAGS_TABLE_COLUMNS);
    expect(parsed.backup.data.database.tables.tags.rows[0][TAGS_TABLE_COLUMNS.indexOf('amount')])
      .toBeNull();
  });

  it('normalizes imported Amount values to numbers', () => {
    const legacyAmount = tagRow({ amount: '50.50' });
    const parsed = parseBackup(JSON.stringify(backupDocument({
      database: databasePayload({ tags: [legacyAmount] }),
    })));

    expect(parsed.valid).toBe(true);
    const amountIndex = TAGS_TABLE_COLUMNS.indexOf('amount');
    expect(parsed.backup.data.database.tables.tags.rows[0][amountIndex]).toBe(50.5);
  });

  it('rejects invalid and incompatible files', () => {
    expect(parseBackup('{')).toEqual({
      valid: false,
      error: 'The selected file is not valid JSON.',
    });
    expect(parseBackup(JSON.stringify({ hello: 'world' })).error).toBe(
      'The selected file is not a 3D Picker backup.'
    );
    expect(parseBackup(JSON.stringify({
      ...backupDocument(),
      version: 6,
    })).error).toBe('Unsupported backup version: 6.');
    expect(parseBackup(JSON.stringify({
      ...backupDocument(),
      app: 'other-app',
    })).error).toBe('The selected file is not a 3D Picker backup.');
    expect(parseBackup(JSON.stringify({
      ...backupDocument(),
      data: { ...backupDocument().data, settings: { version: 1, themeMode: 'solar' } },
    })).error).toBe('The backup settings are invalid.');

    const wrongColumns = backupDocument();
    wrongColumns.data.database.tables.collection_items.columns = ['id'];
    expect(parseBackup(JSON.stringify(wrongColumns)).error).toBe(
      'Backup table collection_items has incompatible columns.'
    );
  });

  it('restores a validated backup and replaces prior SQLite rows', async () => {
    __database.prepareAsync.mockClear();
    await saveLibrary({ version: 1, activeBoardId: 'old-board', boards: [] });
    await saveSettings({ version: 1, themeMode: 'system' });
    seedResult(resultRow({ id: 'old-result', source_id: 'old-source', numbers: '999' }));
    __dbState.metadata.set('display_limit', '50');
    __dbState.collectionRows.set('old-pick', {
      id: 'old-pick',
      combination: '999',
      is_favorite: 0,
    });

    const importedTag = tagRow({ amount: 50.5 });
    const incoming = parseDocument(backupDocument({
      database: databasePayload({
        results: [resultRow({ numbers: '007' })],
        manualResultEntries: [{ drawId: 'result-1' }],
        resultMetadata: [{ key: 'display_limit', value: '200' }],
        collection: [buildCollectionRow(ENTRY)],
        collectionMetadata: [{ key: 'collection_legacy_imported', value: 'true' }],
        tags: [importedTag],
        taggables: [taggableRow()],
      }),
    }));
    await restoreBackup(incoming);

    expect(await boardStorage.loadLibrary()).toEqual(LIBRARY);
    expect(__dbState.resultsV2.has('old-result')).toBe(false);
    expect([...__dbState.resultsV2.values()][0].result).toBe('007');
    expect(__dbState.manualResults.has('result-1')).toBe(true);
    expect(__dbState.metadata.get('display_limit')).toBe('200');
    expect([...__dbState.collectionRows.values()][0].combination).toBe('007');
    expect(__dbState.collectionMetadata.get('collection_legacy_imported')).toBe('true');
    expect(__dbState.tags.get('tag-doubles')).toEqual(importedTag);
    expect(__dbState.taggables.get('tag-doubles\u0000collection_item\u0000entry-007')).toEqual(
      taggableRow()
    );
    expect(await AsyncStorage.getItem('***')).toBe(
      JSON.stringify({ version: 1, themeMode: 'dark', backgroundSync: true })
    );

    const statements = await Promise.all(
      __database.prepareAsync.mock.results.map((result) => result.value)
    );
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) {
      expect(statement.finalizeAsync).toHaveBeenCalledTimes(1);
    }
  });

  it('restores a v1 backup without clearing local results or settings', async () => {
    await saveLibrary({ version: 1, activeBoardId: 'old-board', boards: [] });
    await saveSettings({ version: 1, themeMode: 'light' });
    seedResult(resultRow({ id: 'old-result', source_id: 'old-source', numbers: '999' }));
    __dbState.metadata.set('history_cursors', 'cursor-1');
    __dbState.collectionRows.set('old-pick', {
      id: 'old-pick',
      combination: '999',
      is_favorite: 0,
    });

    const legacy = {
      format: BACKUP_FORMAT,
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      data: {
        library: LIBRARY,
        basket: { version: 1, entries: [ENTRY] },
      },
    };
    await restoreBackup(parseDocument(legacy));

    expect(await boardStorage.loadLibrary()).toEqual(LIBRARY);
    expect([...__dbState.resultsV2.values()][0].result).toBe('999');
    expect(__dbState.metadata.get('history_cursors')).toBe('cursor-1');
    expect(await AsyncStorage.getItem('***')).toBe(
      JSON.stringify({ version: 1, themeMode: 'light', backgroundSync: true })
    );
    expect([...__dbState.collectionRows.values()][0].combination).toBe('007');
  });

  it('rolls back a failed restore before returning an error', async () => {
    await saveLibrary(LIBRARY);
    seedResult(resultRow({ id: 'original', source_id: 'original-source', numbers: '111' }));
    const incoming = parseDocument(backupDocument({
      database: databasePayload({
        results: [resultRow({ id: 'incoming', source_id: 'incoming-source', numbers: '222' })],
      }),
    }));
    jest.spyOn(boardStorage, 'saveLibrary').mockRejectedValueOnce(new Error('write failed'));

    await expect(restoreBackup(incoming)).rejects.toThrow('write failed');

    expect([...__dbState.resultsV2.keys()]).toEqual(['original']);
    expect(await boardStorage.loadLibrary()).toEqual(LIBRARY);
  });

  it('merges missing records, skips identical records and keeps local conflicts', async () => {
    await saveLibrary(LIBRARY);
    await saveSettings({ version: 1, themeMode: 'light' });
    const localResult = resultRow({
      id: 'result-1',
      source_id: 'source-007',
      numbers: '111',
    });
    seedResult(localResult);
    const localPick = seedCollection({
      ...ENTRY,
      id: 'local-pick',
      digits: '111',
    });

    const incomingResult = resultRow({
      id: 'result-2',
      source_id: 'source-222',
      numbers: '222',
    });
    const incomingPick = {
      ...buildCollectionRow({ ...ENTRY, id: 'incoming-pick', digits: '007' }),
      id: 'incoming-pick',
      combination: '222',
    };
    const conflictingPick = {
      ...buildCollectionRow({ ...ENTRY, id: 'conflicting-pick', digits: '111' }),
      id: 'conflicting-pick',
      combination: '111',
    };
    const incoming = parseDocument(backupDocument({
      database: databasePayload({
        results: [
          resultRow({ id: 'result-1', source_id: 'source-007', numbers: '111' }),
          incomingResult,
        ],
        collection: [incomingPick, conflictingPick],
      }),
    }));

    const summary = await mergeBackup(incoming);

    expect(summary.total).toEqual({
      added: 2,
      skipped: 1,
      conflicts: 1,
      updated: 0,
      errors: 0,
    });
    expect(summary.library.conflicts).toBe(0);
    expect(__dbState.resultsV2.get('result-1').result).toBe('111');
    expect(__dbState.resultsV2.has('result-2')).toBe(true);
    expect(__dbState.collectionRows.get(localPick.id).combination).toBe('111');
    expect([...__dbState.collectionRows.values()].some(
      (row) => row.combination === '222'
    )).toBe(true);
    expect(await AsyncStorage.getItem('***')).toBe(
      JSON.stringify({ version: 1, themeMode: 'light', backgroundSync: true })
    );
  });

  it('merges tags before their assignments and keeps existing assignments', async () => {
    await saveLibrary(LIBRARY);
    seedCollection(ENTRY);
    const existingTag = tagRow();
    const existingAssignment = taggableRow();
    __dbState.tags.set(existingTag.id, existingTag);
    __dbState.taggables.set(
      `${existingAssignment.tag_id}\u0000${existingAssignment.taggable_type}\u0000${existingAssignment.taggable_id}`,
      existingAssignment
    );
    const addedTag = tagRow({
      id: 'tag-lucky',
      name: 'Lucky',
      slug: 'lucky-tag-lucky',
      name_key: 'lucky',
      color: '#79A88A',
    });
    const addedAssignment = taggableRow({ tag_id: addedTag.id });
    const incoming = parseDocument(backupDocument({
      database: databasePayload({
        tags: [existingTag, addedTag],
        taggables: [existingAssignment, addedAssignment],
      }),
    }));

    const summary = await mergeBackup(incoming);

    expect(summary.tables.tags).toMatchObject({ added: 1, skipped: 1, conflicts: 0 });
    expect(summary.tables.taggables).toMatchObject({ added: 1, skipped: 1, conflicts: 0 });
    expect(__dbState.tags.has(addedTag.id)).toBe(true);
    expect(__dbState.taggables.size).toBe(2);
    expect(__dbState.collectionRows.has(ENTRY.id)).toBe(true);
  });

  it('rolls back a failed merge before returning an error', async () => {
    await saveLibrary(LIBRARY);
    seedResult(resultRow({ id: 'original', source_id: 'original-source' }));
    const incoming = parseDocument(backupDocument({
      database: databasePayload({
        results: [resultRow({ id: 'incoming', source_id: 'incoming-source' })],
      }),
    }));
    jest.spyOn(boardStorage, 'saveLibrary').mockRejectedValueOnce(new Error('write failed'));

    await expect(mergeBackup(incoming)).rejects.toThrow('write failed');

    expect([...__dbState.resultsV2.keys()]).toEqual(['original']);
    expect(await boardStorage.loadLibrary()).toEqual(LIBRARY);
  });

  it('produces a backup that restores into an equivalent device state', async () => {
    await saveLibrary(LIBRARY);
    await saveSettings({ version: 1, themeMode: 'dark' });
    seedResult(resultRow());
    seedCollection(ENTRY);
    __dbState.metadata.set('history_cursors', 'cursor-1');
    const tag = tagRow();
    const assignment = taggableRow();
    __dbState.tags.set(tag.id, tag);
    __dbState.taggables.set(
      `${assignment.tag_id}\u0000${assignment.taggable_type}\u0000${assignment.taggable_id}`,
      assignment
    );

    const snapshot = createBackup();
    await restoreBackup(parseDocument(await snapshot));
    const restored = await createBackup();

    expect(restored.data.library).toEqual(LIBRARY);
    expect(restored.data.settings).toEqual({ version: 1, themeMode: 'dark' });
    expect(restored.data.database).toEqual((await snapshot).data.database);
  });
});
