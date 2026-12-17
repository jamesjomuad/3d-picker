import {
  classifyLoadedResults,
  classifySearchResult,
  getCombinationFrequencyKey,
  parseResultsHighlightSearch,
} from '@/utils/results-highlight-search';

describe('Results highlight search', () => {
  it('distinguishes exact order from every Rambol permutation', () => {
    const search = parseResultsHighlightSearch('123');

    expect(classifySearchResult('123', search)).toBe('exact');
    for (const combination of ['132', '213', '231', '312', '321']) {
      expect(classifySearchResult(combination, search)).toBe('rambol');
    }
    expect(classifySearchResult('124', search)).toBeNull();
  });

  it('compares repeated digits and preserves leading zeros', () => {
    const cases = [
      ['112', '121', 'rambol'],
      ['112', '112', 'exact'],
      ['111', '111', 'exact'],
      ['707', '077', 'rambol'],
      ['707', '707', 'exact'],
      ['007', '070', 'rambol'],
      ['007', '007', 'exact'],
      ['000', '000', 'exact'],
    ];

    for (const [query, result, expected] of cases) {
      expect(classifySearchResult(result, parseResultsHighlightSearch(query))).toBe(expected);
    }
    expect(getCombinationFrequencyKey('007')).not.toBe(getCombinationFrequencyKey('000'));
  });

  it('trims, ignores empty entries, and deduplicates comma-separated terms', () => {
    const search = parseResultsHighlightSearch(' 123 , , 456, 123, 456 ');

    expect(search.validTerms).toEqual(['123', '456']);
    expect(search.invalidTerms).toEqual([]);
    expect(classifySearchResult('654', search)).toBe('rambol');
  });

  it('reports partial and malformed terms while retaining valid terms', () => {
    const search = parseResultsHighlightSearch('123, 12, 12, 1a3, 000');

    expect(search.validTerms).toEqual(['123', '000']);
    expect(search.invalidTerms).toEqual(['12', '1a3']);
    expect(classifySearchResult('321', search)).toBe('rambol');
    expect(classifySearchResult('000', search)).toBe('exact');
    expect(parseResultsHighlightSearch('12').validTerms).toEqual([]);
  });

  it('gives Exact priority when a result matches multiple terms', () => {
    const search = parseResultsHighlightSearch('321, 123');

    expect(classifySearchResult('123', search)).toBe('exact');
  });

  it('classifies only the supplied loaded records, including large datasets', () => {
    const records = Array.from({ length: 10_000 }, (_, index) => ({
      id: `${index}`,
      result: index % 2 === 0 ? ['3', '2', '1'] : ['9', '9', '9'],
    }));
    const classifications = classifyLoadedResults(
      records,
      parseResultsHighlightSearch('123')
    );

    expect(classifications.size).toBe(5_000);
    expect(classifications.get('0')).toBe('rambol');
    expect(classifications.has('1')).toBe(false);
  });
});
