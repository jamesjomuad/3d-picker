import {
  combinationMatchesSearchQuery,
  combinationMatchesSearchTerm,
  getDigitCounts,
  parseCombinationSearchTerms,
} from '@/utils/results-search';

describe('Results digit search', () => {
  it('matches every permutation without generating permutations', () => {
    const term = parseCombinationSearchTerms('123')[0];
    for (const combination of ['123', '132', '213', '231', '312', '321']) {
      expect(combinationMatchesSearchTerm(combination, term)).toBe(true);
    }
  });

  it('supports partial order-independent containment', () => {
    const term = parseCombinationSearchTerms('12')[0];
    expect(combinationMatchesSearchTerm('12', term)).toBe(true);
    expect(combinationMatchesSearchTerm('112', term)).toBe(true);
    expect(combinationMatchesSearchTerm('312', term)).toBe(true);
    expect(combinationMatchesSearchTerm('321', term)).toBe(true);
    expect(combinationMatchesSearchTerm('345', term)).toBe(false);
  });

  it('requires repeated digits', () => {
    const twoOnes = parseCombinationSearchTerms('11')[0];
    expect(combinationMatchesSearchTerm('112', twoOnes)).toBe(true);
    expect(combinationMatchesSearchTerm('121', twoOnes)).toBe(true);
    expect(combinationMatchesSearchTerm('123', twoOnes)).toBe(false);

    const threeZeros = parseCombinationSearchTerms('000')[0];
    expect(combinationMatchesSearchTerm('100', threeZeros)).toBe(false);
    expect(combinationMatchesSearchTerm('000', threeZeros)).toBe(true);
  });

  it('preserves leading zeros', () => {
    const twoZeros = parseCombinationSearchTerms('00')[0];
    expect(combinationMatchesSearchTerm('100', twoZeros)).toBe(true);
    expect(combinationMatchesSearchTerm('101', twoZeros)).toBe(false);

    expect(combinationMatchesSearchQuery('010', '01')).toBe(true);
    expect(combinationMatchesSearchQuery('100', '01')).toBe(true);
    expect(combinationMatchesSearchQuery('110', '010')).toBe(false);
  });

  it('uses OR across comma-separated terms', () => {
    expect(combinationMatchesSearchQuery('231', '123,456')).toBe(true);
    expect(combinationMatchesSearchQuery('654', '123,456')).toBe(true);
    expect(combinationMatchesSearchQuery('789', '123,456')).toBe(false);

    expect(combinationMatchesSearchQuery('123', '11,22')).toBe(false);
    expect(combinationMatchesSearchQuery('112', '11,22')).toBe(true);
    expect(combinationMatchesSearchQuery('221', '11,22')).toBe(true);
  });

  it('ignores whitespace, empty terms and non-digit terms', () => {
    expect(parseCombinationSearchTerms(' 123 , , 456 , abc, 12-3 ')).toEqual([
      { term: '123', counts: getDigitCounts('123') },
      { term: '456', counts: getDigitCounts('456') },
    ]);
    expect(parseCombinationSearchTerms('   ')).toEqual([]);
    expect(parseCombinationSearchTerms(null)).toEqual([]);
    expect(combinationMatchesSearchQuery('123', ' , , ')).toBe(false);
  });

  it('deduplicates terms and combinations are checked once', () => {
    const terms = parseCombinationSearchTerms('12, 12,12');
    expect(terms).toHaveLength(1);
    expect(combinationMatchesSearchQuery('321', '12, 12,12')).toBe(true);
  });
});
