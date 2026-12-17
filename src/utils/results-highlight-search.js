const COMBINATION_PATTERN = /^[0-9]{3}$/;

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
  const seenTerms = new Set();

  if (typeof query === 'string') {
    for (const rawTerm of query.split(',')) {
      const term = rawTerm.trim();
      if (!term || seenTerms.has(term)) continue;
      seenTerms.add(term);

      if (COMBINATION_PATTERN.test(term)) {
        validTerms.push(term);
      } else {
        invalidTerms.push(term);
      }
    }
  }

  return {
    validTerms,
    invalidTerms,
    exactTerms: new Set(validTerms),
    frequencyKeys: new Set(validTerms.map(getCombinationFrequencyKey)),
  };
}

export function classifySearchResult(result, search) {
  const combination = Array.isArray(result)
    ? result.map((digit) => String(digit)).join('')
    : typeof result === 'string' ? result : '';
  if (!COMBINATION_PATTERN.test(combination)) return null;

  if (search?.exactTerms?.has(combination)) return 'exact';
  return search?.frequencyKeys?.has(getCombinationFrequencyKey(combination))
    ? 'rambol'
    : null;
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
