import { calculateDailyTotal } from '../results-history';
import { getDigitSum } from '../digit-sum';

describe('calculateDailyTotal', () => {
  it('calculates sum of all three draws', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [1, 2, 3] },
        '5pm': { result: [4, 5, 6] },
        '9pm': { result: [7, 8, 9] },
      },
    };
    // 123 → 6, 456 → 15, 789 → 24
    // Total: 6 + 15 + 24 = 45
    expect(calculateDailyTotal(group, getDigitSum)).toBe(45);
  });

  it('calculates with leading zeros', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [0, 0, 7] },
        '5pm': { result: [1, 1, 1] },
        '9pm': { result: [2, 2, 2] },
      },
    };
    // 007 → 7, 111 → 3, 222 → 6
    // Total: 7 + 3 + 6 = 16
    expect(calculateDailyTotal(group, getDigitSum)).toBe(16);
  });

  it('calculates with only two draws available', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [1, 2, 3] },
        '5pm': null,
        '9pm': { result: [7, 8, 9] },
      },
    };
    // 123 → 6, 789 → 24
    // Total: 6 + 24 = 30
    expect(calculateDailyTotal(group, getDigitSum)).toBe(30);
  });

  it('calculates with only one draw available', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [1, 2, 3] },
        '5pm': null,
        '9pm': null,
      },
    };
    // 123 → 6
    // Total: 6
    expect(calculateDailyTotal(group, getDigitSum)).toBe(6);
  });

  it('returns null when no draws are available', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': null,
        '5pm': null,
        '9pm': null,
      },
    };
    expect(calculateDailyTotal(group, getDigitSum)).toBe(null);
  });

  it('excludes records without published numbers', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [1, 2, 3] },
        '5pm': { result: null }, // Not published
        '9pm': { result: [7, 8, 9] },
      },
    };
    // 123 → 6, 789 → 24
    // Total: 6 + 24 = 30
    expect(calculateDailyTotal(group, getDigitSum)).toBe(30);
  });

  it('handles all zeros', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [0, 0, 0] },
        '5pm': { result: [0, 0, 0] },
        '9pm': { result: [0, 0, 0] },
      },
    };
    // 000 → 0, 000 → 0, 000 → 0
    // Total: 0 + 0 + 0 = 0
    expect(calculateDailyTotal(group, getDigitSum)).toBe(0);
  });

  it('handles all nines', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [9, 9, 9] },
        '5pm': { result: [9, 9, 9] },
        '9pm': { result: [9, 9, 9] },
      },
    };
    // 999 → 27, 999 → 27, 999 → 27
    // Total: 27 + 27 + 27 = 81
    expect(calculateDailyTotal(group, getDigitSum)).toBe(81);
  });

  it('returns null for invalid group', () => {
    expect(calculateDailyTotal(null, getDigitSum)).toBe(null);
    expect(calculateDailyTotal({}, getDigitSum)).toBe(null);
    expect(calculateDailyTotal({ sessions: null }, getDigitSum)).toBe(null);
  });

  it('returns null for invalid digitSumFn', () => {
    const group = {
      date: '2026-12-09',
      sessions: {
        '2pm': { result: [1, 2, 3] },
        '5pm': { result: [4, 5, 6] },
        '9pm': { result: [7, 8, 9] },
      },
    };
    expect(calculateDailyTotal(group, null)).toBe(null);
    expect(calculateDailyTotal(group, 'not-a-function')).toBe(null);
  });
});
