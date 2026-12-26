import { getDigitCounts } from '@/utils/results-search';

const COMBINATION_PATTERN = /^[0-9]{3}$/;
const DIGIT_TERM_PATTERN = /^[0-9]{1,2}$/;
const POSITIONAL_TERM_PATTERN = /^[0-9-]{3}$/;

export function getCombinationFrequencyKey(combination) {
  if (typeof combination !== 'string' || !COMBINATION_PATTERN.test(combination)) {
    return null;
  }

  const counts = Array(10).fill(0);
  for (const digit of combination) {
    counts[digit.charCodeAt(0) - 48] += 1;
  }
  return counts.join('');
}

export function parseResultsHighlightSearch(query) {
  const validTerms = [];
  const invalidTerms = [];
  const containsTerms = [];
  const positionalTerms = [];
  const exactTerms = new Set();
  const seenTerms = new Set();

  if (typeof query === 'string') {
    for (const rawTerm of query.split(',')) {
      const term = rawTerm.trim();
      if (!term || seenTerms.has(term)) continue;
      seenTerms.add(term);

      if (COMBINATION_PATTERN.test(term)) {
        validTerms.push(term);
        exactTerms.add(term);
      } else if (DIGIT_TERM_PATTERN.test(term)) {
        validTerms.push(term);
        containsTerms.push({ term, counts: getDigitCounts(term) });
      } else if (POSITIONAL_TERM_PATTERN.test(term) && term.includes('-')) {
        validTerms.push(term);
        positionalTerms.push(term);
      } else {
        invalidTerms.push(term);
      }
    }
  }

  return {
    validTerms,
    invalidTerms,
    exactTerms,
    frequencyKeys: new Set([...exactTerms].map(getCombinationFrequencyKey)),
    containsTerms,
    positionalTerms,
  };
}

function matchesPositionalTerm(combination, term) {
  return [...term].every((digit, index) =>
    digit === '-' || digit === combination[index]
  );
}

export function classifySearchResult(result, search) {
  const combination = Array.isArray(result)
    ? result.map((digit) => String(digit)).join('')
    : typeof result === 'string' ? result : '';
  if (!COMBINATION_PATTERN.test(combination)) return null;

  if (search?.exactTerms?.has(combination)) return 'exact';
  if (search?.frequencyKeys?.has(getCombinationFrequencyKey(combination))) return 'rambol';

  const digitCounts = search?.containsTerms?.length ? getDigitCounts(combination) : null;
  const matchesContains = search?.containsTerms?.some(({ counts }) =>
    [...counts].every(([digit, count]) => (digitCounts.get(digit) ?? 0) >= count)
  );
  if (matchesContains) return 'contains';

  return search?.positionalTerms?.some((term) =>
    matchesPositionalTerm(combination, term)
  ) ? 'contains' : null;
}

export function classifyLoadedResults(records, search) {
  const classifications = new Map();
  if (!search?.validTerms?.length) return classifications;

  for (const record of records) {
    const match = classifySearchResult(record.result, search);
    if (match) classifications.set(record.id, match);
  }
  return classifications;
}
