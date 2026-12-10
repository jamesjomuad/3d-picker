import { matchesSum, parseSumFilter, SUM_TARGETS } from '../results-sum-filter';

describe('Results sum filter input', () => {
  it('accepts exact values, deduplicated lists, ranges and empty input', () => {
    expect(parseSumFilter('15')).toEqual({ valid: true, values: [15], label: '15' });
    expect(parseSumFilter('15, 06,15,12')).toEqual({
      valid: true, values: [6, 12, 15], label: '6,12,15',
    });
    expect(parseSumFilter('10–12').values).toEqual([10, 11, 12]);
    expect(parseSumFilter('').values).toEqual([]);
    expect(matchesSum(0, { values: [0] })).toBe(true);
    expect(matchesSum(null, { values: [0] })).toBe(false);
  });

  it.each(['-1', '1,-2', '1,', '1.5', '12-10', '28', '1-999', 'abc'])(
    'rejects invalid draw sum %s',
    (input) => expect(parseSumFilter(input).valid).toBe(false)
  );

  it('enforces the daily total maximum', () => {
    expect(parseSumFilter('81', SUM_TARGETS.DAILY).valid).toBe(true);
    expect(parseSumFilter('82', SUM_TARGETS.DAILY).valid).toBe(false);
  });
});
