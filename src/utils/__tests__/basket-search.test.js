/**
 * Tests for Collection search
 */

import { filterBasketEntries } from '@/utils/basket-search';

const makeEntry = (digits, path) => ({ digits, path, addedAt: '2026-11-25T12:00:00.000Z' });

describe('filterBasketEntries', () => {
  const entries = [
    makeEntry('007', [{ row: 0, column: 0 }]),
    makeEntry('070', [{ row: 1, column: 2 }]),
    makeEntry('700', [{ row: 1, column: 3 }]),
    makeEntry('077', [{ row: 1, column: 4 }]),
    makeEntry('123', [{ row: 2, column: 0 }]),
    makeEntry('213', [{ row: 2, column: 1 }]),
    makeEntry('321', [{ row: 2, column: 2 }]),
    makeEntry('1234', [{ row: 2, column: 3 }]),
    makeEntry('112', [{ row: 3, column: 0 }]),
    makeEntry('121', [{ row: 3, column: 1 }]),
    makeEntry('211', [{ row: 3, column: 2 }]),
    makeEntry('122', [{ row: 3, column: 3 }]),
    makeEntry('000', [{ row: 4, column: 0 }]),
    makeEntry('00', [{ row: 4, column: 1 }]),
    makeEntry('0000', [{ row: 4, column: 2 }]),
    makeEntry('638', [
      { row: 4, column: 3 },
      { row: 9, column: 9 },
    ]),
  ];

  it('returns the untouched list for an empty query', () => {
    expect(filterBasketEntries(entries, '')).toBe(entries);
    expect(filterBasketEntries(entries, '   ')).toBe(entries);
    expect(filterBasketEntries(entries, null)).toBe(entries);
  });

  it('matches exact digit multisets regardless of order', () => {
    expect(filterBasketEntries(entries, '123').map((item) => item.digits)).toEqual([
      '123', '213', '321',
    ]);
    expect(filterBasketEntries(entries, '112').map((item) => item.digits)).toEqual([
      '112', '121', '211',
    ]);
    expect(filterBasketEntries(entries, '007').map((item) => item.digits)).toEqual([
      '007', '070', '700',
    ]);
    expect(filterBasketEntries(entries, '000').map((item) => item.digits)).toEqual(['000']);
    expect(filterBasketEntries(entries, '112').map((item) => item.digits)).not.toContain('122');
    expect(filterBasketEntries(entries, '123').map((item) => item.digits)).not.toContain('1234');
  });

  it('trims whitespace, ignores non-digit characters, and preserves leading zeros', () => {
    expect(filterBasketEntries(entries, ' 0-0 7 ').map((item) => item.digits)).toEqual([
      '007', '070', '700',
    ]);
    expect(filterBasketEntries(entries, '0071')).toEqual([]);
  });

  it('returns all entries when sanitization leaves the query empty', () => {
    expect(filterBasketEntries(entries, ' A-B ')).toBe(entries);
  });

  it('never mutates entries or changes their order', () => {
    const before = JSON.stringify(entries);
    expect(filterBasketEntries(entries, '123').map((item) => item.digits)).toEqual([
      '123', '213', '321',
    ]);
    expect(JSON.stringify(entries)).toBe(before);
  });

  it('handles invalid input safely', () => {
    expect(filterBasketEntries(null, '007')).toEqual([]);
    expect(filterBasketEntries(entries, undefined)).toBe(entries);
  });

  it('caches canonical digits for unchanged entries across searches', () => {
    let digitReads = 0;
    const entry = {
      get digits() {
        digitReads += 1;
        return '321';
      },
    };

    expect(filterBasketEntries([entry], '123')).toEqual([entry]);
    expect(filterBasketEntries([entry], '321')).toEqual([entry]);
    expect(digitReads).toBe(1);
  });

  it('searches a large in-memory collection without changing exact-match behavior', () => {
    const largeEntries = Array.from({ length: 5000 }, (_, index) => {
      const digits = String(index % 1000).padStart(3, '0');
      return makeEntry(digits);
    });

    const matches = filterBasketEntries(largeEntries, '321');
    expect(matches).toHaveLength(30);
    expect(matches.every((entry) => [...entry.digits].sort().join('') === '123')).toBe(true);
  });
});
