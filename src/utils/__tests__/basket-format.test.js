/**
 * Tests for the Selection Basket display/share formatting
 */

import {
  buildBasketShareText,
  buildSelectedBasketShareText,
  formatAddedAt,
  formatAddedTime,
} from '@/utils/basket-format';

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
  const first = new Date(2026, 10, 23, 20, 35).toISOString();
  const second = new Date(2026, 10, 24, 9, 7).toISOString();

  it('builds compact numbered lines with Added in parentheses', () => {
    const text = buildBasketShareText([
      {
        digits: '074',
        path: [
          { row: 1, column: 1 },
          { row: 2, column: 3 },
          { row: 3, column: 5 },
        ],
        addedAt: first,
      },
      {
        digits: '638',
        path: [
          { row: 0, column: 0 },
          { row: 0, column: 2 },
          { row: 2, column: 2 },
        ],
        addedAt: second,
      },
    ]);

    expect(text).toBe(
      [
        '3D Picker – Selection Basket',
        '',
        'Total Picks: 2',
        '',
        '1. 074 (Added: Nov 23, 2026 8:35PM)',
        '2. 638 (Added: Nov 24, 2026 9:07AM)',
        '',
        'Generated using 3D Picker.',
      ].join('\n')
    );
  });

  it('omits the Added line for legacy entries without a timestamp', () => {
    const text = buildBasketShareText([{ digits: '952', path: [{ row: 9, column: 9 }] }]);

    expect(text).toContain('1. 952');
    expect(text).not.toContain('Added');
    expect(text).not.toContain('J10');
  });
});

describe('buildSelectedBasketShareText', () => {
  it('shares one leading-zero combination with its coordinates', () => {
    const text = buildSelectedBasketShareText([
      {
        digits: '007',
        path: [
          { row: 0, column: 0 },
          { row: 1, column: 1 },
          { row: 2, column: 2 },
        ],
      },
    ]);

    expect(text).toBe(
      ['3D Picker', 'Selected Combinations: 1', '', '1. 007', '   Coordinates: A1, B2, C3'].join(
        '\n'
      )
    );
  });

  it('shares only supplied entries in display order and omits missing coordinates', () => {
    const text = buildSelectedBasketShareText([
      {
        digits: '123',
        path: [
          { row: 0, column: 0 },
          { row: 1, column: 1 },
          { row: 2, column: 2 },
        ],
      },
      { digits: '074', path: [] },
    ]);

    expect(text).toContain('Selected Combinations: 2');
    expect(text).toContain('1. 123');
    expect(text).toContain('Coordinates: A1, B2, C3');
    expect(text).toContain('2. 074');
    expect(text).not.toContain('2. 074\n   Coordinates');
  });
});
