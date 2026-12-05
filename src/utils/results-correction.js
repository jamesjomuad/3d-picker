/**
 * Validation for a manual draw-result correction.
 *
 * The corrected value replaces only the displayed combination. Digits stay
 * strings so `007` keeps its leading zero, and an unchanged value is rejected
 * before it reaches SQLite.
 */

import { parseCombinationDigits } from '@/utils/manual-combination';

export function validateResultCorrection(input, currentCombination) {
  const digits = parseCombinationDigits(input);
  if (digits === null) {
    return {
      valid: false,
      digits: null,
      error: 'Enter exactly three digits (000–999).',
    };
  }

  if (digits === currentCombination) {
    return {
      valid: false,
      digits,
      error: 'Enter a different combination.',
    };
  }

  return { valid: true, digits, error: null };
}
