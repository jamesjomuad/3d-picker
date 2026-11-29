import {
  parseCombinationDigits,
  parseCoordinatePath,
  validateManualCombination,
} from '@/utils/manual-combination';

describe('manual combination validation', () => {
  it('keeps exactly three digits as a string, including leading zeros', () => {
    expect(parseCombinationDigits('007')).toBe('007');
    expect(parseCombinationDigits(' 042 ')).toBe('042');
    expect(parseCombinationDigits('123')).toBe('123');

    expect(validateManualCombination({ digits: '007' })).toMatchObject({
      valid: true,
      digits: '007',
      path: [],
    });
  });

  it.each(['', '12', '1234', '12a', 'abc'])('rejects incomplete or non-digit input %p', (digits) => {
    expect(parseCombinationDigits(digits)).toBeNull();
    expect(validateManualCombination({ digits })).toEqual({
      valid: false,
      digits: '',
      path: [],
      digitError: 'Enter exactly three digits (000–999).',
      coordinateError: null,
    });
  });

  it('rejects non-string digit input', () => {
    expect(parseCombinationDigits(123)).toBeNull();
    expect(validateManualCombination({ digits: 123 }).valid).toBe(false);
  });

  it('accepts optional coordinates in the app cell-reference form', () => {
    expect(parseCoordinatePath('A1 → B2 → C3')).toEqual([
      { row: 0, column: 0 },
      { row: 1, column: 1 },
      { row: 2, column: 2 },
    ]);
    expect(parseCoordinatePath('D2, E5; F10')).toEqual([
      { row: 1, column: 3 },
      { row: 4, column: 4 },
      { row: 9, column: 5 },
    ]);
    expect(parseCoordinatePath('')).toEqual([]);
    expect(parseCoordinatePath(undefined)).toEqual([]);
  });

  it('requires one valid cell reference per digit when coordinates are present', () => {
    expect(
      validateManualCombination({ digits: '123', coordinates: 'A1 → B2' }).coordinateError
    ).toBe('Enter one cell for each digit (3 cells).');

    for (const coordinates of ['A0', '1A', 'A1 B', 'nonsense']) {
      expect(parseCoordinatePath(coordinates)).toBeNull();
      expect(validateManualCombination({ digits: '123', coordinates })).toMatchObject({
        valid: false,
        coordinateError: 'Use cell references like A1 → B2 → C3.',
      });
    }
  });

  it('reuses plot rules when an active board is available', () => {
    const grid = [
      [0, 1],
      [2, 3],
    ];

    expect(validateManualCombination({ digits: '123', coordinates: 'A1 → B2 → A2', grid })).toMatchObject({
      valid: true,
      path: [
        { row: 0, column: 0 },
        { row: 1, column: 1 },
        { row: 1, column: 0 },
      ],
    });
    expect(
      validateManualCombination({ digits: '123', coordinates: 'A1 → B2 → C3', grid }).coordinateError
    ).toBe('Some saved cells are outside the active board.');
  });
});
