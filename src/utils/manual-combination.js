/**
 * Validation for combinations entered by hand in Collection.
 *
 * Digits stay strings, so `007` and `042` keep their leading zeros. Optional
 * coordinates use the same spreadsheet references the rest of the app shows
 * ("A1 → B2") and become the same zero-based `{ row, column }` cells the
 * repository and plot flow already store.
 */

import { validatePlotRequest } from '@/utils/plot-combination';

const REFERENCE_PATTERN = /([A-Za-z]+)([1-9]\d*)/g;
const SEPARATOR_PATTERN = /^[\s,;→>|-]*$/;
const LETTER_A_CODE = 65;
const ALPHABET_LENGTH = 26;

function invalid(digitError = null, coordinateError = null) {
  return {
    valid: false,
    digits: '',
    path: [],
    digitError,
    coordinateError,
  };
}

export function parseCombinationDigits(input) {
  if (typeof input !== 'string') return null;
  const digits = input.trim();
  return /^\d{3}$/.test(digits) ? digits : null;
}

function columnFromLetters(letters) {
  let value = 0;
  for (const letter of letters.toUpperCase()) {
    const letterValue = letter.charCodeAt(0) - LETTER_A_CODE + 1;
    if (letterValue < 1 || letterValue > ALPHABET_LENGTH) return -1;
    value = value * ALPHABET_LENGTH + letterValue;
    if (value > 1_000_000) return -1;
  }
  return value - 1;
}

/** Parse "A1 → B2 → C3" into the app's zero-based cell path. */
export function parseCoordinatePath(input) {
  if (typeof input !== 'string' || input.trim() === '') return [];

  const text = input.trim();
  const references = [...text.matchAll(REFERENCE_PATTERN)];
  const separators = text.replace(REFERENCE_PATTERN, '');
  if (references.length === 0 || !SEPARATOR_PATTERN.test(separators)) return null;

  const path = [];
  for (const [, letters, rowText] of references) {
    const column = columnFromLetters(letters);
    if (column < 0) return null;
    path.push({ row: Number(rowText) - 1, column });
  }
  return path;
}

/**
 * Validate one manual entry before it reaches SQLite.
 * `grid` is optional: when present, coordinates are also checked against the
 * active board, reusing the same rules as plotting a saved pick.
 */
export function validateManualCombination({ digits, coordinates, grid } = {}) {
  const parsedDigits = parseCombinationDigits(digits);
  if (parsedDigits === null) {
    return invalid('Enter exactly three digits (000–999).', null);
  }

  const path = parseCoordinatePath(coordinates);
  if (path === null) {
    return invalid(null, 'Use cell references like A1 → B2 → C3.');
  }
  if (path.length > 0 && path.length !== parsedDigits.length) {
    return invalid(null, 'Enter one cell for each digit (3 cells).');
  }

  if (path.length > 0 && Array.isArray(grid) && grid.length > 0) {
    const plot = validatePlotRequest({ digits: parsedDigits, path }, grid);
    if (!plot.valid) return invalid(null, plot.error);
  }

  return {
    valid: true,
    digits: parsedDigits,
    path,
    digitError: null,
    coordinateError: null,
  };
}
