import {
  buildCollectionResultsIndex,
  formatCollectionMatchDate,
  sortCollectionEntries,
} from '@/utils/collection-results';

const collection = [
  { digits: '247', addedAt: '2026-12-20T10:00:00.000Z' },
  { digits: '259', addedAt: '2026-12-21T10:00:00.000Z' },
  { digits: '007', addedAt: '2026-12-22T10:00:00.000Z' },
  { digits: '111', addedAt: '2026-12-19T10:00:00.000Z' },
  { digits: '247', addedAt: '2026-12-23T10:00:00.000Z' },
];

const results = [
  { id: 'r1', drawDate: '2026-12-20', drawTime: '14:00:00', result: ['2', '4', '7'] },
  { id: 'r2', drawDate: '2026-12-21', drawTime: '14:00:00', result: ['7', '4', '2'] },
  { id: 'r3', drawDate: '2026-12-22', drawTime: '21:00:00', result: ['2', '4', '7'] },
  { id: 'r4', drawDate: '2026-12-22', drawTime: '14:00:00', result: ['2', '5', '9'] },
  { id: 'r5', drawDate: '2026-12-23', drawTime: '14:00:00', result: ['7', '0', '0'] },
  { id: 'bad', drawDate: '2026-12-23', result: ['1', '2'] },
];

describe('buildCollectionResultsIndex', () => {
  it('matches imported entries against loaded string Results, not imported match metadata', () => {
    const importedEntries = [
      { digits: '247', match: { numbers: '111' } },
      { digits: '007', match: { numbers: '007' } },
      { digits: '259', match: { numbers: '259' } },
      { digits: '123' },
    ];
    const loadedResults = [
      { id: 'exact', drawDate: '2026-12-22', result: '247' },
      { id: 'rambol-247', drawDate: '2026-12-21', result: '742' },
      { id: 'rambol-007', drawDate: '2026-12-20', result: '700' },
    ];

    const { matchesByDigits, summary } = buildCollectionResultsIndex(importedEntries, loadedResults);

    expect(summary).toEqual({
      totalCount: 4,
      matchedCount: 2,
      exactCount: 1,
      rambolCount: 2,
    });
    expect(matchesByDigits.get('247')).toMatchObject({
      primaryType: 'exact',
      exactCount: 1,
      rambolCount: 1,
    });
    expect(matchesByDigits.get('007')).toMatchObject({
      primaryType: 'rambol',
      exactCount: 0,
      rambolCount: 1,
    });
    expect(matchesByDigits.get('259')).toMatchObject({ isMatched: false, matchCount: 0 });
    expect(matchesByDigits.get('123')).toMatchObject({ isMatched: false, matchCount: 0 });
  });

  it('counts unique combinations and independently counts Exact and Rambol matches', () => {
    const { matchesByDigits, summary } = buildCollectionResultsIndex(collection, results);

    expect(summary).toEqual({
      totalCount: 4,
      matchedCount: 3,
      exactCount: 2,
      rambolCount: 2,
    });
    expect(matchesByDigits.get('247')).toMatchObject({
      exactCount: 2,
      rambolCount: 1,
      matchCount: 3,
      primaryType: 'exact',
      latestMatch: { record: { id: 'r3' } },
    });
    expect(matchesByDigits.get('259')).toMatchObject({
      exactCount: 1,
      rambolCount: 0,
      primaryType: 'exact',
    });
    expect(matchesByDigits.get('007')).toMatchObject({
      exactCount: 0,
      rambolCount: 1,
      isMatched: true,
    });
    expect(matchesByDigits.get('111')).toMatchObject({
      rambolCount: 0,
      isMatched: false,
    });
  });

  it('preserves leading zeroes and does not classify invalid result combinations', () => {
    const { matchesByDigits } = buildCollectionResultsIndex(
      [{ digits: '007' }],
      [{ id: 'r1', drawDate: '2026-12-20', result: ['7', '0', '0'] }]
    );

    expect(matchesByDigits.get('007')).toMatchObject({
      rambolCount: 1,
      primaryType: 'rambol',
    });
  });

  it('excludes trashed entries and recomputes when a result is corrected', () => {
    const entries = [
      { digits: '247' },
      { digits: '259', deletedAt: '2026-12-23T10:00:00.000Z' },
    ];
    const initial = buildCollectionResultsIndex(entries, [
      { id: 'r1', drawDate: '2026-12-20', result: ['2', '4', '7'] },
    ]);
    const corrected = buildCollectionResultsIndex(entries, [
      { id: 'r1', drawDate: '2026-12-20', result: ['2', '5', '9'] },
    ]);

    expect(initial.summary).toEqual({
      totalCount: 1,
      matchedCount: 1,
      exactCount: 1,
      rambolCount: 0,
    });
    expect(corrected.summary).toEqual({
      totalCount: 1,
      matchedCount: 0,
      exactCount: 0,
      rambolCount: 0,
    });
  });

  it('sorts by recency or frequency without mutating input order', () => {
    const entries = [
      { digits: '247', addedAt: '2026-12-20T10:00:00.000Z' },
      { digits: '259', addedAt: '2026-12-22T10:00:00.000Z' },
      { digits: '007', addedAt: '2026-12-23T10:00:00.000Z' },
    ];
    const { matchesByDigits } = buildCollectionResultsIndex(entries, results);

    expect(sortCollectionEntries(entries, matchesByDigits, 'recentlyMatched').map((entry) => entry.digits))
      .toEqual(['007', '247', '259']);
    expect(sortCollectionEntries(entries, matchesByDigits, 'mostFrequentlyMatched').map((entry) => entry.digits))
      .toEqual(['247', '007', '259']);
    expect(entries.map((entry) => entry.digits)).toEqual(['247', '259', '007']);
  });
});

describe('formatCollectionMatchDate', () => {
  it('formats valid draw dates and preserves unavailable values', () => {
    expect(formatCollectionMatchDate('2026-12-22')).toBe('Dec 22, 2026');
    expect(formatCollectionMatchDate(null)).toBe('Date unavailable');
  });
});
