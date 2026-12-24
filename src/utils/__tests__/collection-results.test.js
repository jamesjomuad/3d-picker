import {
  buildCollectionResultsIndex,
  formatCollectionMatchDate,
  sortCollectionEntries,
} from '@/utils/collection-results';

const results = [
  { id: 'r1', drawDate: '2026-12-20', drawTime: '14:00:00', result: ['2', '4', '7'] },
  { id: 'r2', drawDate: '2026-12-21', drawTime: '14:00:00', result: ['7', '4', '2'] },
  { id: 'r3', drawDate: '2026-12-22', drawTime: '21:00:00', result: ['2', '4', '7'] },
  { id: 'r4', drawDate: '2026-12-22', drawTime: '14:00:00', result: ['2', '5', '9'] },
  { id: 'r5', drawDate: '2026-12-23', drawTime: '14:00:00', result: ['7', '0', '0'] },
  { id: 'bad', drawDate: '2026-12-23', result: ['1', '2'] },
];

describe('buildCollectionResultsIndex', () => {
  it('does not match newly added entries against the currently loaded Results', () => {
    const importedEntries = [
      { digits: '123' },
      { digits: '247' },
    ];
    const loadedResults = [
      { id: 'exact', drawDate: '2026-12-22', result: '247' },
      { id: 'rambol-247', drawDate: '2026-12-21', result: '742' },
    ];

    const { matchesByDigits, summary } = buildCollectionResultsIndex(importedEntries, loadedResults);

    expect(summary).toEqual({
      totalCount: 2,
      matchedCount: 0,
      exactCount: 0,
      rambolCount: 0,
    });
    expect(matchesByDigits.get('247')).toMatchObject({ isMatched: false, matchCount: 0 });
    expect(matchesByDigits.get('123')).toMatchObject({ isMatched: false, matchCount: 0 });
  });

  it('classifies persisted exact and Rambol matches and counts unique combinations', () => {
    const entries = [
      { digits: '247', addedAt: '2026-12-20T10:00:00.000Z', match: {
        resultId: 'exact', drawDate: '2026-12-22', numbers: '247',
      } },
      { digits: '259', addedAt: '2026-12-21T10:00:00.000Z', match: {
        resultId: 'rambol', drawDate: '2026-12-21', numbers: '925',
      } },
      { digits: '007', addedAt: '2026-12-22T10:00:00.000Z', match: {
        resultId: 'zero-rambol', drawDate: '2026-12-20', numbers: '700',
      } },
      { digits: '111', addedAt: '2026-12-19T10:00:00.000Z' },
      { digits: '247', addedAt: '2026-12-23T10:00:00.000Z' },
    ];
    const { matchesByDigits, summary } = buildCollectionResultsIndex(entries, results);

    expect(summary).toEqual({
      totalCount: 4,
      matchedCount: 3,
      exactCount: 1,
      rambolCount: 2,
    });
    expect(matchesByDigits.get('247')).toMatchObject({
      exactCount: 1,
      rambolCount: 0,
      matchCount: 1,
      primaryType: 'exact',
      latestMatch: { record: { id: 'exact' } },
    });
    expect(matchesByDigits.get('259')).toMatchObject({
      exactCount: 0,
      rambolCount: 1,
      primaryType: 'rambol',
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

  it('preserves leading zeroes and ignores unmatched or trashed entries', () => {
    const { matchesByDigits } = buildCollectionResultsIndex(
      [
        { digits: '007', match: { resultId: 'r1', numbers: '700' } },
        { digits: 'bad', match: { resultId: 'invalid', numbers: '12' } },
        { digits: '259', deletedAt: '2026-12-23T10:00:00.000Z', match: {
          resultId: 'trashed', numbers: '259',
        } },
      ],
      [{ id: 'unrelated', drawDate: '2026-12-20', result: '007' }]
    );

    expect(matchesByDigits.get('007')).toMatchObject({
      rambolCount: 1,
      primaryType: 'rambol',
    });
    expect(matchesByDigits.has('259')).toBe(false);
    expect(matchesByDigits.get('bad')).toMatchObject({ isMatched: true, primaryType: null });
  });

  it('uses stored match data rather than recalculating after a loaded Result changes', () => {
    const entry = {
      digits: '247',
      match: { resultId: 'r1', drawDate: '2026-12-20', numbers: '247' },
    };
    const before = buildCollectionResultsIndex([entry], [
      { id: 'r1', drawDate: '2026-12-20', result: '247' },
    ]);
    const after = buildCollectionResultsIndex([entry], [
      { id: 'r1', drawDate: '2026-12-20', result: '259' },
    ]);

    expect(before.summary).toEqual(after.summary);
    expect(after.matchesByDigits.get('247')).toMatchObject({
      isMatched: true,
      primaryType: 'exact',
      latestMatch: { combination: '247' },
    });
  });

});

describe('formatCollectionMatchDate', () => {
  it('formats valid draw dates and preserves unavailable values', () => {
    expect(formatCollectionMatchDate('2026-12-22')).toBe('Dec 22, 2026');
    expect(formatCollectionMatchDate(null)).toBe('Date unavailable');
  });

  describe('sortCollectionEntries', () => {
    const entries = [
      { digits: '111', addedAt: '2026-12-20T10:00:00.000Z' },
      { digits: '222', addedAt: '2026-12-22T10:00:00.000Z' },
      { digits: '333', addedAt: '2026-12-21T10:00:00.000Z' },
    ];
    const latestMatch = (drawDate) => ({ record: { drawDate, drawTime: '14:00', id: drawDate } });
    const matches = new Map([
      ['111', { matchCount: 3, latestMatch: latestMatch('2026-12-23') }],
      ['222', { matchCount: 1, latestMatch: latestMatch('2026-12-20') }],
      ['333', { matchCount: 0, latestMatch: null }],
    ]);

    it('preserves the default order and retains the previous sort choices', () => {
      expect(sortCollectionEntries(entries, matches, 'default')).toBe(entries);
      expect(sortCollectionEntries(entries, matches, 'recentlyAdded').map((entry) => entry.digits))
        .toEqual(['222', '333', '111']);
      expect(sortCollectionEntries(entries, matches, 'recentlyMatched').map((entry) => entry.digits))
        .toEqual(['111', '222', '333']);
      expect(sortCollectionEntries(entries, matches, 'mostFrequentlyMatched').map((entry) => entry.digits))
        .toEqual(['111', '222', '333']);
    });
  });
});
