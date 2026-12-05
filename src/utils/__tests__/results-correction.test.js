/**
 * Tests for manual draw-result correction validation
 */

import { validateResultCorrection } from '@/utils/results-correction';

describe('validateResultCorrection', () => {
  it('accepts three digits and preserves leading zeros', () => {
    expect(validateResultCorrection('007', '123')).toEqual({
      valid: true,
      digits: '007',
      error: null,
    });
    expect(validateResultCorrection('000', '123')).toEqual({
      valid: true,
      digits: '000',
      error: null,
    });
  });

  it('rejects letters, symbols and invalid lengths', () => {
    for (const input of ['12', '1234', '12a', '1 3', '-12', '', 'abc']) {
      const result = validateResultCorrection(input, '123');
      expect(result.valid).toBe(false);
      expect(result.error).toBe('Enter exactly three digits (000–999).');
    }
  });

  it('rejects an unchanged combination', () => {
    expect(validateResultCorrection('123', '123')).toEqual({
      valid: false,
      digits: '123',
      error: 'Enter a different combination.',
    });
  });

  it('trims surrounding whitespace before validating', () => {
    expect(validateResultCorrection('  042  ', '123')).toEqual({
      valid: true,
      digits: '042',
      error: null,
    });
  });
});
