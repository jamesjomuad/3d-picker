const DIGIT_PATTERN = /^[0-9]$/;
const TERM_PATTERN = /^[0-9]+$/;

/** Counts each digit in a combination string. Leading zeros stay significant. */
export function getDigitCounts(value) {
  const counts = new Map();
  for (const digit of String(value ?? '')) {
    if (!DIGIT_PATTERN.test(digit)) continue;
    counts.set(digit, (counts.get(digit) ?? 0) + 1);
  }
  return counts;
}

/**
 * Splits a Results search query into valid comma-separated digit terms.
 * Empty, whitespace-only and non-digit terms are ignored. Duplicate terms are
 * removed so one draw is never counted twice.
 */
export function parseCombinationSearchTerms(query) {
  if (typeof query !== 'string') return [];

  const seen = new Set();
  const terms = [];
  for (const rawTerm of query.split(',')) {
    const term = rawTerm.trim();
    if (!TERM_PATTERN.test(term) || seen.has(term)) continue;
    seen.add(term);
    terms.push({ term, counts: getDigitCounts(term) });
  }
  return terms;
}

/**
 * Multiset containment: every required digit must appear enough times in the
 * candidate. Digit order never matters.
 */
export function combinationMatchesSearchTerm(combination, term) {
  const required = term?.counts instanceof Map ? term.counts : getDigitCounts(term);
  if (required.size === 0) return false;

  const available = getDigitCounts(combination);
  for (const [digit, count] of required) {
    if ((available.get(digit) ?? 0) < count) return false;
  }
  return true;
}

/** True when any valid comma-separated term is contained in the combination. */
export function combinationMatchesSearchQuery(combination, query) {
  const terms = parseCombinationSearchTerms(query);
  return terms.some((term) => combinationMatchesSearchTerm(combination, term));
}
