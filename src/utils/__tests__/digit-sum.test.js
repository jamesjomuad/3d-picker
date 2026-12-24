import { getDigitSum } from '../digit-sum';

describe('getDigitSum', () => {
  it('calculates sum for string combinations', () => {
    expect(getDigitSum('123')).toBe(6);
    expect(getDigitSum('247')).toBe(13);
    expect(getDigitSum('158')).toBe(14);
    expect(getDigitSum('009')).toBe(9);
    expect(getDigitSum('555')).toBe(15);
    expect(getDigitSum('007')).toBe(7);
    expect(getDigitSum('000')).toBe(0);
    expect(getDigitSum('999')).toBe(27);
    expect(getDigitSum('456')).toBe(15);
  });

  it('calculates sum for array combinations', () => {
    expect(getDigitSum([1, 2, 3])).toBe(6);
    expect(getDigitSum(['0', '0', '7'])).toBe(7);
    expect(getDigitSum([0, 0, 0])).toBe(0);
    expect(getDigitSum([9, 9, 9])).toBe(27);
  });

  it('preserves leading zeros in calculation', () => {
    expect(getDigitSum('007')).toBe(7);
    expect(getDigitSum('001')).toBe(1);
    expect(getDigitSum('010')).toBe(1);
  });

  it('returns null for invalid input', () => {
    expect(getDigitSum(null)).toBe(null);
    expect(getDigitSum(undefined)).toBe(null);
    expect(getDigitSum('')).toBe(null);
    expect(getDigitSum('12')).toBe(null); // too short
    expect(getDigitSum('1234')).toBe(null); // too long
    expect(getDigitSum('12a')).toBe(null); // non-digit
    expect(getDigitSum('12-')).toBe(null); // special char
  });

  it('returns null for invalid array input', () => {
    expect(getDigitSum([])).toBe(null);
    expect(getDigitSum([1, 2])).toBe(null); // too short
    expect(getDigitSum([1, 2, 3, 4])).toBe(null); // too long
    expect(getDigitSum([1, 2, 'a'])).toBe(null); // non-digit
  });
});
