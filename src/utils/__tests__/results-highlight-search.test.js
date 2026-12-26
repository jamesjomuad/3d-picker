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

    expect(search.validTerms).toEqual(['123', '12', '000']);
    expect(search.invalidTerms).toEqual(['1a3']);
    expect(classifySearchResult('321', search)).toBe('rambol');
    expect(classifySearchResult('000', search)).toBe('exact');
    expect(parseResultsHighlightSearch('12').validTerms).toEqual(['12']);
  });

  it('matches one- and two-digit Contains terms with required digit frequencies', () => {
    const cases = [
      ['2', '247', true],
      ['2', '120', true],
      ['27', '728', true],
      ['27', '172', true],
      ['27', '772', true],
      ['27', '222', false],
      ['22', '222', true],
      ['22', '225', true],
      ['22', '822', true],
      ['22', '123', false],
      ['222', '222', 'exact'],
      ['05', '050', true],
      ['05', '502', true],
      ['05', '905', true],
      ['05', '512', false],
      ['05', '055', true],
      ['05', '500', true],
      ['05', '000', false],
    ];

    for (const [term, result, expected] of cases) {
      const match = classifySearchResult(result, parseResultsHighlightSearch(term));
      expect(match).toBe(expected === true ? 'contains' : expected === 'exact' ? 'exact' : null);
    }
    expect(classifySearchResult('266', parseResultsHighlightSearch('626'))).toBe('rambol');
  });

  it('matches positional wildcards at their exact digit positions', () => {
    const cases = [
      ['6--', '612', true],
      ['6--', '645', true],
      ['6--', '698', true],
      ['6--', '162', false],
      ['-6-', '162', true],
      ['-6-', '465', true],
      ['-6-', '968', true],
      ['--6', '126', true],
      ['--6', '456', true],
      ['6-2', '602', true],
      ['6-2', '612', true],
      ['-62', '062', true],
      ['-62', '962', true],
      ['62-', '620', true],
      ['62-', '629', true],
      ['--0', '120', true],
      ['--0', '450', true],
      ['--0', '990', true],
      ['--0', '099', false],
      ['---', '007', true],
    ];

    for (const [term, result, expected] of cases) {
      const match = classifySearchResult(result, parseResultsHighlightSearch(term));
      expect(match === 'contains').toBe(expected);
    }
    expect(classifySearchResult('626', parseResultsHighlightSearch('626'))).toBe('exact');
  });

  it('OR-matches mixed Contains and positional terms and preserves leading zeros', () => {
    const cases = [
      ['27,05', '247', true],
      ['27,05', '502', true],
      ['22,77', '222', true],
      ['22,77', '712', false],
      ['6--,--2', '612', true],
      ['6--,--2', '172', true],
      ['-6-,--0', '162', true],
      ['-6-,--0', '450', true],
      ['27,6--', '247', true],
      ['05,-2-', '050', true],
      ['05,-2-', '120', true],
      ['22,7-7', '727', true],
      [' 05, , -2- ', '050', true],
      ['05, , -2-', '120', true],
    ];

    for (const [query, result, expected] of cases) {
      expect(classifySearchResult(result, parseResultsHighlightSearch(query)) !== null)
        .toBe(expected);
    }
  });

  it('rejects incomplete and invalid terms without turning them into matches', () => {
    for (const query of ['6-', '12--', '1a2', '12-3', '1234', '---x']) {
      const search = parseResultsHighlightSearch(query);
      expect(search.validTerms).toEqual([]);
      expect(search.invalidTerms).toEqual([query]);
      expect(classifyLoadedResults([{ id: 'candidate', result: '612' }], search).size).toBe(0);
    }

    const mixed = parseResultsHighlightSearch('6-, 6--');
    expect(mixed.validTerms).toEqual(['6--']);
    expect(mixed.invalidTerms).toEqual(['6-']);
    expect(classifySearchResult('612', mixed)).toBe('contains');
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
