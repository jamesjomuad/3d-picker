/**
 * Tests for the Selection Basket display/share formatting
 */

import {
  buildBasketCopyText,
  buildBasketShareText,
  buildSelectedBasketShareText,
  formatAddedAt,
  formatAddedTime,
  formatShareDate,
} from '@/utils/basket-format';

const SHARE_DATE = new Date(2026, 11, 5); // local Dec 5, 2026

describe('formatShareDate', () => {
  it('formats a local date as month name, day and year', () => {
    expect(formatShareDate(SHARE_DATE)).toBe('Dec 5, 2026');
    expect(formatShareDate(new Date(2026, 0, 1))).toBe('Jan 1, 2026');
  });
});

describe('formatAddedAt', () => {
  it('formats an ISO timestamp in local time', () => {
    // Built from local parts so the expectation holds in any time zone.
    const stamp = new Date(2026, 10, 23, 20, 35).toISOString();
    expect(formatAddedAt(stamp)).toBe('Nov 23, 2026 · 8:35 PM');
  });

  it('accepts an epoch number', () => {
    expect(formatAddedAt(new Date(2026, 10, 23, 20, 5).getTime())).toBe(
      'Nov 23, 2026 · 8:05 PM'
    );
  });

  it('renders midnight and noon as 12 AM / 12 PM', () => {
    expect(formatAddedAt(new Date(2026, 0, 1, 0, 0).toISOString())).toBe('Jan 1, 2026 · 12:00 AM');
    expect(formatAddedAt(new Date(2026, 6, 4, 12, 0).toISOString())).toBe('Jul 4, 2026 · 12:00 PM');
  });

  it('pads single-digit minutes but not the day', () => {
    expect(formatAddedAt(new Date(2026, 8, 9, 9, 7).toISOString())).toBe('Sep 9, 2026 · 9:07 AM');
  });

  it('returns an empty string for missing or unparseable values', () => {
    expect(formatAddedAt(null)).toBe('');
    expect(formatAddedAt(undefined)).toBe('');
    expect(formatAddedAt('')).toBe('');
    expect(formatAddedAt('not a date')).toBe('');
    expect(formatAddedAt({})).toBe('');
  });
});

describe('formatAddedTime', () => {
  it('returns the local time only', () => {
    expect(formatAddedTime(new Date(2026, 10, 23, 20, 35).toISOString())).toBe('8:35 PM');
    expect(formatAddedTime(new Date(2026, 6, 4, 0, 5).getTime())).toBe('12:05 AM');
  });

  it('returns an empty string for unusable timestamps', () => {
    expect(formatAddedTime(null)).toBe('');
    expect(formatAddedTime('not a date')).toBe('');
  });
});

describe('buildBasketShareText', () => {
  it('prefixes the header, then one combination per line', () => {
    const text = buildBasketShareText(
      [
        { digits: '123', addedAt: new Date(2026, 10, 23, 20, 35).toISOString() },
        { digits: '456' },
        { digits: '789' },
      ]
    );

    expect(text).toBe(['3D Picker collections', '123', '456', '789'].join('\n'));
  });

  it('keeps display order and leading zeros', () => {
    const text = buildBasketShareText(
      [{ digits: '007' }, { digits: '070' }, { digits: '700' }]
    );

    expect(text.split('\n')).toEqual([
      '3D Picker collections',
      '007',
      '070',
      '700',
    ]);
  });

  it('adds no numbering, coordinates, pick timestamps or metadata', () => {
    const text = buildBasketShareText(
      [
        {
          digits: '074',
          path: [
            { row: 1, column: 1 },
            { row: 2, column: 3 },
            { row: 3, column: 5 },
          ],
          addedAt: new Date(2026, 10, 23, 20, 35).toISOString(),
          favorite: true,
          game: '3D',
          drawDate: '2026-11-24',
        },
      ]
    );

    expect(text).toBe(['3D Picker collections', '074'].join('\n'));
    expect(text).not.toContain('Coordinates');
    expect(text).not.toContain('Added');
    expect(text).not.toContain('Total');
    expect(text).not.toContain('1.');
  });

  it('returns the header for an empty list', () => {
    expect(buildBasketShareText([])).toBe(
      '3D Picker collections'
    );
  });

  it('does not modify the supplied records', () => {
    const entries = [{ digits: '007', favorite: false, addedAt: '2026-11-24T10:00:00.000Z' }];
    const snapshot = JSON.parse(JSON.stringify(entries));

    buildBasketShareText(entries);

    expect(entries).toEqual(snapshot);
  });
});

describe('buildBasketCopyText', () => {
  it('copies one combination per line with no heading or metadata', () => {
    const text = buildBasketCopyText([
      {
        digits: '123',
        path: [{ row: 0, column: 1 }],
        addedAt: '2026-11-24T10:00:00.000Z',
        favorite: true,
      },
      { digits: '456' },
      { digits: '789' },
    ]);

    expect(text).toBe(['123 = 0', '456 = 0', '789 = 0', '', 'Grand Total: 0'].join('\n'));
    expect(text).not.toContain('3D Picker');
    expect(text).not.toContain('Coordinates');
    expect(text).not.toContain('2026');
  });

  it('preserves leading zeros and supplied order', () => {
    const text = buildBasketCopyText([
      { digits: '007' },
      { digits: '070' },
      { digits: '700' },
    ]);

    expect(text).toBe(['007 = 0', '070 = 0', '700 = 0', '', 'Grand Total: 0'].join('\n'));
  });

  it("adds only each entry's assigned tags and skips duplicates", () => {
    const text = buildBasketCopyText(
      [
        { id: 'one', digits: '247' },
        { id: 'two', digits: '158' },
        { id: 'three', digits: '259' },
      ],
      {
        one: [
          { id: 'morning', name: 'Morning' },
          { id: 'favorite', name: 'Favorite' },
          { id: 'favorite-copy', name: 'Favorite' },
        ],
        two: [{ id: 'evening', name: 'Evening' }],
      }
    );

    expect(text).toBe([
      '247 (Morning, Favorite) = 0',
      '158 (Evening) = 0',
      '259 = 0',
      '',
      'Grand Total: 0',
    ].join('\n'));
  });

  it('includes assigned numeric amounts and a total for a single combination', () => {
    const text = buildBasketCopyText(
      [{ id: 'one', digits: '247' }],
      {
        one: [
          {
            id: 'morning',
            name: 'Morning',
            amount: 100,
          },
          {
            id: 'evening',
            name: 'Evening',
            amount: 50.5,
          },
        ],
      }
    );

    expect(text).toBe('247 (Morning: 100, Evening: 50.5) = 150.5');
  });

  it('calculates per-combination and grand totals for bulk copies', () => {
    const text = buildBasketCopyText(
      [
        { id: 'one', digits: '247' },
        { id: 'two', digits: '158' },
        { id: 'three', digits: '259' },
      ],
      {
        one: [
          {
            id: 'morning',
            name: 'Morning',
            amount: 100,
          },
          {
            id: 'evening',
            name: 'Evening',
            amount: 50,
          },
        ],
        two: [{
          id: 'morning',
          name: 'Morning',
          amount: 100,
        }],
        three: [{
          id: 'evening',
          name: 'Evening',
          amount: 50,
        }],
      }
    );

    expect(text).toBe([
      '247 (Morning: 100, Evening: 50) = 150',
      '158 (Morning: 100) = 100',
      '259 (Evening: 50) = 50',
      '',
      'Grand Total: 300',
    ].join('\n'));
  });

  it('keeps amount-less tags visible and counts a repeated tag only once', () => {
    const text = buildBasketCopyText(
      [{ id: 'one', digits: '007' }],
      {
        one: [
          {
            id: 'morning',
            name: 'Morning',
            amount: 100,
          },
          {
            id: 'morning',
            name: 'Morning',
            amount: 100,
          },
          { id: 'daily', name: 'Daily' },
        ],
      }
    );

    expect(text).toBe('007 (Morning: 100, Daily) = 100');
  });

  it('sums decimal amounts without floating-point artifacts', () => {
    const text = buildBasketCopyText(
      [{ id: 'one', digits: '123' }, { id: 'two', digits: '456' }],
      {
        one: [{ name: 'One', amount: 0.1 }],
        two: [{ name: 'Two', amount: 0.2 }],
      }
    );

    expect(text).toBe('123 (One: 0.1) = 0.1\n456 (Two: 0.2) = 0.2\n\nGrand Total: 0.3');
  });

  it('returns an empty string for an empty list', () => {
    expect(buildBasketCopyText([])).toBe('');
  });
});

describe('buildSelectedBasketShareText', () => {
  it('uses the same simplified format with only the supplied entries', () => {
    const text = buildSelectedBasketShareText(
      [{ digits: '123' }, { digits: '074' }]
    );

    expect(text).toBe(['3D Picker collections', '123', '074'].join('\n'));
  });

  it('keeps leading zeros and omits coordinates even when present', () => {
    const text = buildSelectedBasketShareText(
      [
        {
          digits: '007',
          path: [
            { row: 0, column: 0 },
            { row: 1, column: 1 },
            { row: 2, column: 2 },
          ],
        },
      ]
    );

    expect(text).toBe(['3D Picker collections', '007'].join('\n'));
    expect(text).not.toContain('Coordinates');
  });

  it('matches the Share Collection format exactly', () => {
    const entries = [{ digits: '123' }, { digits: '074' }];

    expect(buildSelectedBasketShareText(entries)).toBe(
      buildBasketShareText(entries)
    );
  });
});
