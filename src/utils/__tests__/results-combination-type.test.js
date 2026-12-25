import {
  hasDoubles,
  hasTriples,
  hasZeros,
  isEskalera,
  matchesCombinationTypes,
  COMBINATION_TYPES,
} from '@/utils/results-combination-type';

describe('Results combination type filters', () => {
  it('detects zeros and preserves leading zeros', () => {
    expect(hasZeros(['0', '1', '2'])).toBe(true);
    expect(hasZeros('105')).toBe(true);
    expect(hasZeros('123')).toBe(false);
  });

  it('detects doubles and triples', () => {
    expect(hasDoubles(['1', '1', '2'])).toBe(true);
    expect(hasDoubles('505')).toBe(true);
    expect(hasDoubles('777')).toBe(true);
    expect(hasDoubles('135')).toBe(false);
    expect(hasTriples('777')).toBe(true);
    expect(hasTriples(['0', '0', '0'])).toBe(true);
    expect(hasTriples('112')).toBe(false);
    expect(hasTriples('07')).toBe(false);
  });

  it('detects eskalera permutations including wraparound', () => {
    expect(isEskalera('123')).toBe(true);
    expect(isEskalera('321')).toBe(true);
    expect(isEskalera('564')).toBe(true);
    expect(isEskalera('890')).toBe(true);
    expect(isEskalera('098')).toBe(true);
    expect(isEskalera('901')).toBe(true);
    expect(isEskalera('135')).toBe(false);
    expect(isEskalera('124')).toBe(false);
    expect(isEskalera('112')).toBe(false);
  });

  it('uses OR logic across selected combination types', () => {
    const types = [COMBINATION_TYPES.ZEROS, COMBINATION_TYPES.DOUBLES];
    expect(matchesCombinationTypes('112', types)).toBe(true);
    expect(matchesCombinationTypes('450', types)).toBe(true);
    expect(matchesCombinationTypes('135', types)).toBe(false);
  });

  it('matches triples alone and keeps their overlap with doubles', () => {
    expect(matchesCombinationTypes('000', [COMBINATION_TYPES.TRIPLES])).toBe(true);
    expect(matchesCombinationTypes('777', [COMBINATION_TYPES.TRIPLES])).toBe(true);
    expect(matchesCombinationTypes('112', [COMBINATION_TYPES.TRIPLES])).toBe(false);
    expect(matchesCombinationTypes('112', [
      COMBINATION_TYPES.TRIPLES,
      COMBINATION_TYPES.DOUBLES,
    ])).toBe(true);
  });
});
