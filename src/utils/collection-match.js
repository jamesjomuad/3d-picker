/**
 * Collection ↔ Results combination matching.
 *
 * Multiset equality on digits: same digits, same frequencies, order ignored,
 * leading zeros preserved. Combinations are strings, never numbers.
 */

import { getDigitCounts } from '@/utils/results-search';

/** Stable multiset key for exact/Rambol matching and Collection search. */
export function canonicalCombinationKey(value) {
  if (typeof value !== 'string' || value.length === 0 || !/^[0-9]+$/.test(value)) {
    return null;
  }
  return [...value].sort().join('');
}

/**
 * True when both combinations hold exactly the same digits with identical
 * frequencies (`123` matches `321`, `112` does not match `122`).
 */
export function combinationsMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length === 0 || b.length === 0) return false;
  if (!/^[0-9]+$/.test(a) || !/^[0-9]+$/.test(b)) return false;

  const countsA = getDigitCounts(a);
  const countsB = getDigitCounts(b);
  if (countsA.size !== countsB.size) return false;

  for (const [digit, count] of countsA) {
    if (countsB.get(digit) !== count) return false;
  }
  return true;
}

/** Classifies valid three-digit matches without losing leading zeros. */
export function classifyCombinationMatch(a, b) {
  if (
    typeof a !== 'string' ||
    typeof b !== 'string' ||
    !/^\d{3}$/.test(a) ||
    !/^\d{3}$/.test(b)
  ) {
    return null;
  }

  if (a === b) return 'exact';
  return combinationsMatch(a, b) ? 'rambol' : null;
}

/** Newest draw first; stable tiebreak on result id. */
function compareMatchRecency(left, right) {
  const drawDateLeft = left?.drawDate ?? '';
  const drawDateRight = right?.drawDate ?? '';
  if (drawDateLeft !== drawDateRight) {
    return drawDateRight.localeCompare(drawDateLeft);
  }
  const idLeft = left?.id ?? '';
  const idRight = right?.id ?? '';
  return idRight.localeCompare(idLeft);
}

/**
 * The most recent matching candidate, or null. Candidates are result-shaped
 * records: `{ id, drawDate, numbers }`.
 */
export function pickLatestMatch(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  return [...candidates].sort(compareMatchRecency)[0] ?? null;
}

/**
 * True when `candidate` should replace `current` as the stored match
 * (candidate is a newer draw, or same draw with a greater result id).
 */
export function isAtLeastAsNew(current, candidate) {
  if (!candidate) return false;
  if (!current) return true;
  return compareMatchRecency(candidate, current) <= 0;
}
