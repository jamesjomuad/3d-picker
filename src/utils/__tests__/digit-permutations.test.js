import { getDigitPermutations } from '@/utils/digit-permutations';

describe('getDigitPermutations', () => {
  it.each([
    ['123', ['123', '132', '213', '231', '312', '321']],
    ['112', ['112', '121', '211']],
    ['111', ['111']],
    ['707', ['077', '707', '770']],
    ['007', ['007', '070', '700']],
    ['012', ['012', '021', '102', '120', '201', '210']],
    ['000', ['000']],
  ])('generates unique permutations for %s', (digits, expected) => {
    expect(getDigitPermutations(digits)).toEqual(expected);
  });

  it.each([123, '12', '1234', '0x7', null])('rejects invalid input %p', (digits) => {
    expect(() => getDigitPermutations(digits)).toThrow('Expected exactly three digits.');
  });
});
