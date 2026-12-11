import { getResultsDatabase } from '../results-database';
import {
  getDrawDates, getResultsPage, getResultsSnapshot, getSearchFilteredPage, getSumFilteredPage,
} from '../results-repository';
import { parseSumFilter, SUM_TARGETS } from '@/utils/results-sum-filter';

jest.mock('../results-database', () => ({ getResultsDatabase: jest.fn() }));

const DatabaseSync = process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
let sqlite;
let fetchedBatches;

function filter(target, text) {
  return { target, ...parseSumFilter(text, target) };
}

function insert(id, date, session, digits) {
  const record = {
    id, drawDate: date, gameCode: `3d_lotto_${session}`, result: digits.split(''),
  };
  sqlite.prepare('INSERT INTO lotto_results VALUES (?, ?, ?, ?)').run(
    id, date, digits, JSON.stringify(record)
  );
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  fetchedBatches = [];
  sqlite.exec(`CREATE TABLE lotto_results (
    id TEXT PRIMARY KEY, draw_date TEXT, numbers TEXT, record_json TEXT
  ); CREATE INDEX idx_date ON lotto_results(draw_date DESC, id DESC);
  CREATE TABLE results_sync_metadata (key TEXT PRIMARY KEY, value TEXT);
  INSERT INTO results_sync_metadata VALUES ('legacy_imported', '1');`);
  getResultsDatabase.mockResolvedValue({
    getAllAsync: async (sql, params = []) => {
      const rows = sqlite.prepare(sql).all(...params);
      fetchedBatches.push({ sql, count: rows.length, paramCount: params.length });
      return rows;
    },
    getFirstAsync: async (sql, params = []) => sqlite.prepare(sql).get(...params),
  });
});

afterEach(() => sqlite.close());

const describeSqlite = DatabaseSync ? describe : describe.skip;

describeSqlite('search snapshot date loading', () => {
  it('loads complete matching dates in bounded batches without per-date queries', async () => {
    sqlite.exec('BEGIN');
    for (let index = 0; index < 401; index += 1) {
      const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
      insert(`match-${index}`, date, '2pm', '007');
      insert(`other-${index}`, date, '5pm', '123');
    }
    sqlite.exec('COMMIT');

    const snapshot = await getResultsSnapshot({ searchQuery: '007', limit: 1, searchLimit: 401 });
    const dateQueries = fetchedBatches.filter(({ sql }) =>
      /SELECT \* FROM lotto_results WHERE draw_date/i.test(sql)
    );

    expect(snapshot.matchingIds).toHaveLength(401);
    expect(snapshot.records).toHaveLength(802);
    expect(snapshot.records.filter((record) => record.result.join('') === '007')).toHaveLength(401);
    const recordsByDate = new Map();
    for (const record of snapshot.records) {
      recordsByDate.set(record.drawDate, (recordsByDate.get(record.drawDate) ?? 0) + 1);
    }
    expect(recordsByDate.size).toBe(401);
    expect([...recordsByDate.values()].every((count) => count === 2)).toBe(true);
    expect([...recordsByDate.keys()]).toEqual([...recordsByDate.keys()].sort().reverse());
    expect(dateQueries).toHaveLength(2);
    expect(dateQueries.every(({ paramCount }) => paramCount <= 400)).toBe(true);
  });

  it('pages matching dates without splitting groups or losing filtered matches', async () => {
    sqlite.exec('BEGIN');
    for (let index = 0; index < 121; index += 1) {
      const date = new Date(Date.UTC(2025, 0, index + 1)).toISOString().slice(0, 10);
      insert(`match-${index}`, date, '2pm', '007');
      insert(`other-${index}`, date, '5pm', '123');
    }
    sqlite.exec('COMMIT');

    const first = await getResultsSnapshot({ searchQuery: '007', limit: 1 });
    expect(first.matchingIds).toHaveLength(50);
    expect(first.records).toHaveLength(100);
    expect(first.searchHasMore).toBe(true);

    const second = await getSearchFilteredPage({ searchQuery: '007', before: first.searchCursor });
    const third = await getSearchFilteredPage({ searchQuery: '007', before: second.cursor });
    expect(second.records).toHaveLength(100);
    expect(third.records).toHaveLength(42);
    expect(third.hasMore).toBe(false);
    expect(third.cursor).toBeNull();
    expect(new Set([...first.matchingIds, ...second.matchingIds, ...third.matchingIds]).size).toBe(121);
    expect([...first.records, ...second.records, ...third.records]
      .filter((record) => record.result.join('') === '007')).toHaveLength(121);

    const filtered = await getSearchFilteredPage({
      month: ['2025-01', '2025-03'], days: [1], searchQuery: '007,123', limit: 1,
    });
    expect(filtered.records.map((record) => record.drawDate))
      .toEqual(['2025-03-01', '2025-03-01']);
    expect(filtered.matchingIds).toHaveLength(2);
    expect(filtered.hasMore).toBe(true);
    const filteredNext = await getSearchFilteredPage({
      month: ['2025-01', '2025-03'], days: [1], searchQuery: '007,123',
      limit: 1, before: filtered.cursor,
    });
    expect(filteredNext.records.map((record) => record.drawDate))
      .toEqual(['2025-01-01', '2025-01-01']);
    expect(filteredNext.matchingIds).toHaveLength(2);
    expect(filteredNext.hasMore).toBe(false);
  });
});

describeSqlite('sum-filtered SQLite pages', () => {
  beforeEach(() => {
    insert('a', '2026-12-09', '2pm', '123');
    insert('b', '2026-12-09', '5pm', '456');
    insert('c', '2026-12-09', '9pm', '789');
    insert('d', '2026-12-08', '2pm', '007');
    insert('e', '2026-12-08', '5pm', '000');
    insert('f', '2026-12-07', '2pm', '');
    insert('g', '2026-11-09', '2pm', '456');
  });

  it.each(['15', '6,15,21', '14-16'])(
    'highlights individual sums %s without dropping nonmatching dates',
    async (text) => {
      const page = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DRAW, text) });
      expect(page.dates).toEqual(['2026-12-09', '2026-12-08', '2026-12-07', '2026-11-09']);
      expect(page.matchingIds).toContain('b');
      expect(page.matchingIds).not.toContain('f');
      expect(page.records.filter((record) => record.drawDate === '2026-12-09')).toHaveLength(3);
    }
  );

  it.each(['45', '18,45', '44-46'])('filters daily totals %s', async (text) => {
    const page = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, text) });
    expect(page.dates).toEqual(['2026-12-09']);
    expect(page.records).toHaveLength(3);
  });

  it('handles leading zeros, partial and unavailable draws', async () => {
    insert('zero', '2026-12-06', '9pm', '000');
    const seven = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, '7') });
    expect(seven.dates).toEqual(['2026-12-08']);
    const zeroTotal = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, '0') });
    expect(zeroTotal.dates).toEqual(['2026-12-06']);
    const zero = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DRAW, '0') });
    expect(zero.matchingIds).toContain('e');
    expect(zero.matchingIds).not.toContain('f');
  });

  it('uses the parsed result when legacy numbers are unavailable', async () => {
    sqlite.prepare('UPDATE lotto_results SET numbers = ? WHERE id = ?').run('', 'd');
    const page = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, '7') });
    expect(page.dates).toEqual(['2026-12-08']);
  });

  it('combines search, month and day with the daily total and effective corrected numbers', async () => {
    sqlite.prepare('UPDATE lotto_results SET numbers = ? WHERE id = ?').run('000', 'b');
    const page = await getSumFilteredPage({
      month: '2026-12', days: [9], searchQuery: '123',
      sumFilter: filter(SUM_TARGETS.DAILY, '30'),
    });
    expect(page.dates).toEqual(['2026-12-09']);
    expect(page.matchingIds).toEqual(['a']);
    expect(page.records.find((record) => record.id === 'b').result).toEqual(['0', '0', '0']);
  });

  it('ANDs search and individual sums for highlighting without hiding the date', async () => {
    const page = await getSumFilteredPage({
      month: '2026-12', days: [9], searchQuery: '123',
      sumFilter: filter(SUM_TARGETS.DRAW, '15'),
    });
    expect(page.dates).toEqual(['2026-12-09']);
    expect(page.matchingIds).toEqual([]);
    expect(page.records).toHaveLength(3);
  });

  it('combines multiple nonconsecutive months with day, search, sum and date filters', async () => {
    insert('older', '2025-02-09', '2pm', '456');
    const months = ['2026-12', '2025-02', '2026-12'];
    const records = await getResultsPage({ month: months, days: [9], query: '456' });
    expect(records.map((record) => record.id)).toEqual(['b', 'older']);
    expect(await getDrawDates({ month: months, days: [9] }))
      .toEqual(['2026-12-09', '2025-02-09']);
    const first = await getSumFilteredPage({
      month: months, days: [9], searchQuery: '456',
      sumFilter: filter(SUM_TARGETS.DRAW, '15'), limit: 1,
    });
    const second = await getSumFilteredPage({
      month: months, days: [9], searchQuery: '456',
      sumFilter: filter(SUM_TARGETS.DRAW, '15'), limit: 1, before: first.cursor,
    });
    expect(first.dates).toEqual(['2026-12-09']);
    expect(second.dates).toEqual(['2025-02-09']);
    expect(first.matchingIds).toEqual(['b']);
    expect(second.matchingIds).toEqual(['older']);
    expect(await getDrawDates({ date: '2026-11-09', month: months }))
      .toEqual(['2026-11-09']);
    await expect(getResultsPage({ month: ['2026-12', 'invalid'] }))
      .rejects.toThrow('Invalid month in Results filter.');
  });

  it('reveals all selected-month rows across saved-history pages', async () => {
    for (let index = 0; index < 260; index += 1) {
      const month = index < 130 ? '2026-12' : '2025-02';
      const day = String((index % 27) + 1).padStart(2, '0');
      insert(`page-${index}`, `${month}-${day}`, '2pm', '123');
    }
    const month = ['2026-12', '2025-02'];
    const first = await getResultsPage({ month, limit: 200 });
    const expanded = await getResultsPage({ month, limit: 400 });
    expect(first).toHaveLength(200);
    expect(expanded).toHaveLength(266);
    expect(new Set(expanded.map((record) => record.id)).size).toBe(266);
    expect(expanded.some((record) => record.drawDate.startsWith('2026-11'))).toBe(false);
  });

  it('returns bounded, complete pages across a large database', async () => {
    const insertMany = sqlite.prepare('INSERT INTO lotto_results VALUES (?, ?, ?, ?)');
    sqlite.exec('BEGIN');
    for (let index = 0; index < 20000; index += 1) {
      const date = new Date(Date.UTC(1960, 0, index + 1)).toISOString().slice(0, 10);
      const id = `bulk-${index}`;
      const record = { id, drawDate: date, gameCode: '3d_lotto_2pm', result: ['0', '0', '7'] };
      insertMany.run(id, date, '007', JSON.stringify(record));
    }
    sqlite.exec('COMMIT');
    const sumFilter = filter(SUM_TARGETS.DAILY, '7');
    const first = await getSumFilteredPage({ sumFilter, limit: 50 });
    const second = await getSumFilteredPage({ sumFilter, before: first.cursor, limit: 50 });
    expect(first.dates).toHaveLength(50);
    expect(second.dates).toHaveLength(50);
    expect(first.hasMore).toBe(true);
    expect(new Set([...first.dates, ...second.dates]).size).toBe(100);
    expect(first.records).toHaveLength(51);
    expect(Math.max(...fetchedBatches
      .filter((batch) => batch.sql.includes('draw_date IN'))
      .map((batch) => batch.paramCount))).toBeLessThanOrEqual(40);
    expect(Math.max(...fetchedBatches.map((batch) => batch.count))).toBeLessThanOrEqual(120);
  });

  it('uses the first displayed record per session when candidate bounds are widened by duplicates', async () => {
    insert('z', '2026-12-09', '2pm', '000');
    const page = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, '45') });
    expect(page.dates).toEqual([]);
    const actual = await getSumFilteredPage({ sumFilter: filter(SUM_TARGETS.DAILY, '39') });
    expect(actual.dates).toEqual(['2026-12-09']);
  });
});
